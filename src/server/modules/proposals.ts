import { z } from "zod";
import { and, asc, desc, eq, isNull, sql, inArray } from "drizzle-orm";
import type { Tx } from "../db/client";
import { activities, companies, contacts, opportunities, pipelineStages, proposalItems, proposals, services, users } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { addDaysISO, parseBRLToCents, todayISO } from "@/lib/format";
import { needsApproval, requestApproval } from "./approvals";
import { computeTotals } from "@/lib/proposal-totals";
import { moveOpportunity } from "./crm";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = z.preprocess(emptyToNull, z.string().trim().max(5000).nullish());
const cents = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : typeof v === "number" ? v : parseBRLToCents(String(v))), z.number().int().nullish());

export const proposalItemInput = z.object({
  serviceId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  section: z.preprocess(emptyToNull, z.string().trim().max(120).nullish()),
  unit: z.preprocess(emptyToNull, z.string().trim().max(30).nullish()),
  description: z.string().trim().min(2, "Descreva o item").max(500),
  quantity: z.coerce.number().positive("Quantidade deve ser maior que zero").max(1_000_000).default(1),
  unitPriceCents: cents.refine((v) => v !== null && v !== undefined && v >= 0, "Informe o valor unitário"),
  unitCostCents: cents.refine((v) => v === null || v === undefined || v >= 0, "Custo inválido"),
  discountCents: cents.transform((v) => v ?? 0),
});

export const proposalInput = z.object({
  companyId: z.string().uuid("Selecione o cliente"),
  opportunityId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  contactId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  title: z.string().trim().min(3, "Informe o título").max(200),
  introduction: optText,
  validUntil: z.preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish()),
  validityDays: z.preprocess(emptyToNull, z.coerce.number().int().min(1).max(365).nullish()),
  deliveryTerms: optText,
  paymentTerms: optText,
  notes: optText,
  discountCents: cents.transform((v) => v ?? 0),
  items: z.array(proposalItemInput).min(1, "Inclua pelo menos um item"),
});
export type ProposalInput = z.input<typeof proposalInput>;

export { computeTotals };

async function loadProposal(tx: Tx, id: string) {
  const [p] = await tx.select().from(proposals).where(and(eq(proposals.id, id), isNull(proposals.deletedAt)));
  if (!p) throw new NotFoundError("Proposta não encontrada");
  return p;
}

async function validateRefs(tx: Tx, input: z.infer<typeof proposalInput>) {
  const [company] = await tx.select().from(companies).where(and(eq(companies.id, input.companyId), isNull(companies.deletedAt)));
  if (!company) throw new NotFoundError("Cliente não encontrado");
  if (input.opportunityId) {
    const [o] = await tx.select({ companyId: opportunities.companyId }).from(opportunities).where(eq(opportunities.id, input.opportunityId));
    if (!o || o.companyId !== input.companyId) throw new ValidationError("A oportunidade não pertence a este cliente");
  }
  if (input.contactId) {
    const [c] = await tx.select({ companyId: contacts.companyId }).from(contacts).where(eq(contacts.id, input.contactId));
    if (!c || c.companyId !== input.companyId) throw new ValidationError("O contato não pertence a este cliente");
  }
  const serviceIds = input.items.map((i) => i.serviceId).filter(Boolean) as string[];
  if (serviceIds.length) {
    const found = await tx.select({ id: services.id }).from(services).where(inArray(services.id, serviceIds));
    if (found.length !== new Set(serviceIds).size) throw new ValidationError("Um ou mais serviços do catálogo não existem");
  }
  return company;
}

export async function createProposal(tx: Tx, actor: Actor, raw: ProposalInput, via: "manual" | "jarvis" = "manual") {
  assertCan(actor, "proposals.edit");
  const input = proposalInput.parse(raw);
  const company = await validateRefs(tx, input);
  const hasCosts = input.items.some((i) => i.unitCostCents !== null && i.unitCostCents !== undefined);
  if (hasCosts && !can(actor, "proposals.view_costs")) throw new ValidationError("Você não tem permissão para registrar custos");
  const validUntil = input.validUntil ?? addDaysISO(todayISO(), input.validityDays ?? 15);
  const [row] = await tx.insert(proposals).values({
    companyId: input.companyId, opportunityId: input.opportunityId ?? null, contactId: input.contactId ?? null, title: input.title,
    introduction: input.introduction ?? null, validUntil, deliveryTerms: input.deliveryTerms ?? null, paymentTerms: input.paymentTerms ?? null,
    notes: input.notes ?? null, discountCents: input.discountCents, createdBy: actor.userId, createdVia: via,
  }).returning();
  await tx.insert(proposalItems).values(input.items.map((i, idx) => ({
    proposalId: row.id, serviceId: i.serviceId ?? null, section: i.section ?? null, unit: i.unit ?? null, description: i.description, quantity: String(i.quantity),
    unitPriceCents: i.unitPriceCents!, unitCostCents: i.unitCostCents ?? null, discountCents: i.discountCents, position: idx,
  })));
  await tx.insert(activities).values({ companyId: company.id, opportunityId: row.opportunityId, type: "proposal", subject: `Proposta #${row.number} criada: ${row.title}`, userId: actor.userId, createdVia: via });
  await audit(tx, actor, "proposal.create", { entityType: "proposal", entityId: row.id, after: { ...row, items: input.items } });
  return row;
}

export async function updateProposal(tx: Tx, actor: Actor, id: string, raw: ProposalInput) {
  assertCan(actor, "proposals.edit");
  const before = await loadProposal(tx, id);
  if (before.status !== "draft") throw new ConflictError("Somente propostas em rascunho podem ser editadas. Crie uma nova versão.");
  const input = proposalInput.parse(raw);
  if (input.companyId !== before.companyId) throw new ValidationError("Não é possível trocar o cliente de uma proposta");
  await validateRefs(tx, input);
  const oldItems = await tx.select().from(proposalItems).where(eq(proposalItems.proposalId, id));
  // Quem não vê custos não pode apagá-los sem querer: mantém o custo do item equivalente.
  const keepCosts = !can(actor, "proposals.view_costs");
  const [row] = await tx.update(proposals).set({
    title: input.title, introduction: input.introduction ?? null, contactId: input.contactId ?? null, opportunityId: input.opportunityId ?? null,
    validUntil: input.validUntil ?? before.validUntil, deliveryTerms: input.deliveryTerms ?? null, paymentTerms: input.paymentTerms ?? null,
    notes: input.notes ?? null, discountCents: input.discountCents, updatedAt: new Date(),
  }).where(eq(proposals.id, id)).returning();
  await tx.delete(proposalItems).where(eq(proposalItems.proposalId, id));
  await tx.insert(proposalItems).values(input.items.map((i, idx) => ({
    proposalId: id, serviceId: i.serviceId ?? null, section: i.section ?? null, unit: i.unit ?? null, description: i.description, quantity: String(i.quantity), unitPriceCents: i.unitPriceCents!,
    unitCostCents: keepCosts ? (oldItems[idx]?.unitCostCents ?? null) : (i.unitCostCents ?? null), discountCents: i.discountCents, position: idx,
  })));
  await audit(tx, actor, "proposal.update", { entityType: "proposal", entityId: id, before: { ...before, items: oldItems }, after: { ...row, items: input.items } });
  return row;
}

export async function getProposal(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "proposals.view");
  const p = await loadProposal(tx, id);
  const items = await tx.select({ item: proposalItems, serviceName: services.name, serviceCode: services.code }).from(proposalItems)
    .leftJoin(services, eq(services.id, proposalItems.serviceId)).where(eq(proposalItems.proposalId, id)).orderBy(asc(proposalItems.position));
  const [company] = await tx.select().from(companies).where(eq(companies.id, p.companyId));
  const [contact] = p.contactId ? await tx.select().from(contacts).where(eq(contacts.id, p.contactId)) : [];
  const [creator] = p.createdBy ? await tx.select({ name: users.name }).from(users).where(eq(users.id, p.createdBy)) : [];
  const [approver] = p.approvedBy ? await tx.select({ name: users.name }).from(users).where(eq(users.id, p.approvedBy)) : [];
  const totals = computeTotals(items.map((i) => i.item), p.discountCents);
  const showCosts = can(actor, "proposals.view_costs");
  return {
    proposal: p, company, contact: contact ?? null, createdByName: creator?.name ?? null, approvedByName: approver?.name ?? null,
    items: items.map((i) => ({ ...i.item, unitCostCents: showCosts ? i.item.unitCostCents : null, serviceName: i.serviceName, serviceCode: i.serviceCode })),
    totals: showCosts ? totals : { ...totals, costCents: null, marginCents: null, marginPct: null, lines: totals.lines.map((l) => ({ ...l, cost: null })) },
    canSeeCosts: showCosts,
  };
}

export async function listProposals(tx: Tx, actor: Actor, opts: { status?: string; statuses?: string[]; companyId?: string; opportunityId?: string; limit?: number } = {}) {
  assertCan(actor, "proposals.view");
  const conds = [isNull(proposals.deletedAt)];
  if (opts.status) conds.push(eq(proposals.status, opts.status as "draft"));
  if (opts.statuses?.length) conds.push(inArray(proposals.status, opts.statuses as "draft"[]));
  if (opts.companyId) conds.push(eq(proposals.companyId, opts.companyId));
  if (opts.opportunityId) conds.push(eq(proposals.opportunityId, opts.opportunityId));
  return tx.select({
    id: proposals.id, number: proposals.number, opportunityId: proposals.opportunityId, title: proposals.title, status: proposals.status, companyId: proposals.companyId, companyName: companies.name,
    validUntil: proposals.validUntil, sentAt: proposals.sentAt, createdAt: proposals.createdAt, updatedAt: proposals.updatedAt,
    totalCents: sql<number>`(coalesce((select sum(round(i.quantity * i.unit_price_cents) - i.discount_cents) from ${proposalItems} i where i.proposal_id = "proposals"."id"),0) - "proposals"."discount_cents")::bigint`,
  }).from(proposals).innerJoin(companies, eq(companies.id, proposals.companyId)).where(and(...conds)).orderBy(desc(proposals.updatedAt)).limit(opts.limit ?? 200);
}

/** Envia a proposta para aprovação interna (ou aprova direto se a política dispensar). */
export async function submitProposalForApproval(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "proposals.edit");
  const p = await loadProposal(tx, id);
  if (p.status !== "draft") throw new ConflictError("Somente rascunhos podem ser enviados para aprovação");
  const { proposal, company, totals } = await getProposal(tx, { ...actor, permissions: new Set([...actor.permissions, "proposals.view", "proposals.view_costs"]) }, id);
  const required = await needsApproval(tx, "proposal.approve", totals.totalCents);
  if (!required) {
    const [row] = await tx.update(proposals).set({ status: "approved", approvedBy: actor.userId, approvedAt: new Date(), updatedAt: new Date() }).where(eq(proposals.id, id)).returning();
    await audit(tx, actor, "proposal.auto_approved", { entityType: "proposal", entityId: id, metadata: { reason: "política dispensa aprovação" } });
    return { proposal: row, approval: null };
  }
  const approval = await requestApproval(tx, actor, {
    actionType: "proposal.approve", entityType: "proposal", entityId: id,
    title: `Aprovar proposta #${proposal.number} — ${company.name}`,
    summary: `${proposal.title}. Total ${(totals.totalCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` +
      (totals.marginPct !== null ? ` · margem estimada ${totals.marginPct.toFixed(1)}%` : " · custos incompletos"),
    payload: { proposalId: id, totalCents: totals.totalCents, marginPct: totals.marginPct },
    consequences: "Após aprovada, a proposta pode ser enviada ao cliente.",
    costCents: totals.totalCents,
    recipients: null,
    idempotencyKey: `proposal.approve:${id}:${p.updatedAt.getTime()}`,
  });
  const [row] = await tx.update(proposals).set({ status: "pending_approval", updatedAt: new Date() }).where(eq(proposals.id, id)).returning();
  await audit(tx, actor, "proposal.submitted", { entityType: "proposal", entityId: id, metadata: { approvalId: approval.id } });
  return { proposal: row, approval };
}

/** Executado pela central de aprovações. */
export async function applyProposalApprovalDecision(tx: Tx, actor: Actor, proposalId: string, approved: boolean, note?: string | null) {
  assertCan(actor, "proposals.approve");
  const p = await loadProposal(tx, proposalId);
  if (p.status !== "pending_approval") throw new ConflictError("A proposta não está aguardando aprovação");
  const [row] = await tx.update(proposals).set(approved
    ? { status: "approved", approvedBy: actor.userId, approvedAt: new Date(), updatedAt: new Date() }
    : { status: "draft", notes: p.notes, updatedAt: new Date() }).where(eq(proposals.id, proposalId)).returning();
  await tx.insert(activities).values({ companyId: p.companyId, opportunityId: p.opportunityId, type: "proposal", userId: actor.userId,
    subject: approved ? `Proposta #${p.number} aprovada internamente` : `Proposta #${p.number} devolvida para ajustes`, body: note ?? null });
  await audit(tx, actor, approved ? "proposal.approved" : "proposal.returned", { entityType: "proposal", entityId: proposalId, metadata: { note } });
  return row;
}

/** Registra que a proposta foi enviada ao cliente (envio por e-mail é uma ação separada com aprovação). */
export async function markProposalSent(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "proposals.send");
  const p = await loadProposal(tx, id);
  if (p.status !== "approved") throw new ConflictError("A proposta precisa estar aprovada internamente antes do envio");
  const [row] = await tx.update(proposals).set({ status: "sent", sentAt: new Date(), updatedAt: new Date() }).where(eq(proposals.id, id)).returning();
  await tx.insert(activities).values({ companyId: p.companyId, opportunityId: p.opportunityId, type: "proposal", userId: actor.userId, subject: `Proposta #${p.number} enviada ao cliente` });
  if (p.opportunityId) await advanceOpportunityIfBehind(tx, actor, p.opportunityId, "proposta_enviada");
  await audit(tx, actor, "proposal.sent", { entityType: "proposal", entityId: id });
  return row;
}

export async function registerClientDecision(tx: Tx, actor: Actor, id: string, decision: "accepted" | "rejected", reason?: string | null) {
  assertCan(actor, "proposals.send");
  const p = await loadProposal(tx, id);
  if (p.status !== "sent") throw new ConflictError("Só é possível registrar a decisão de propostas enviadas");
  if (decision === "rejected" && !reason?.trim()) throw new ValidationError("Informe o motivo da recusa");
  const [row] = await tx.update(proposals).set({ status: decision, decidedAt: new Date(), rejectionReason: decision === "rejected" ? reason!.trim() : null, updatedAt: new Date() })
    .where(eq(proposals.id, id)).returning();
  await tx.insert(activities).values({ companyId: p.companyId, opportunityId: p.opportunityId, type: "proposal", userId: actor.userId,
    subject: decision === "accepted" ? `Cliente aceitou a proposta #${p.number}` : `Cliente recusou a proposta #${p.number}`, body: reason ?? null });
  if (p.opportunityId) {
    if (decision === "accepted") await moveOpportunity(tx, { ...actor, permissions: new Set([...actor.permissions, "crm.edit", "crm.view_all"]) }, p.opportunityId, "fechado");
  } else if (decision === "accepted") {
    await tx.update(companies).set({ status: "client", updatedAt: new Date() }).where(and(eq(companies.id, p.companyId), eq(companies.status, "lead")));
  }
  await audit(tx, actor, `proposal.${decision}`, { entityType: "proposal", entityId: id, metadata: { reason } });
  return row;
}

export async function cancelProposal(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "proposals.edit");
  const p = await loadProposal(tx, id);
  if (["accepted", "cancelled"].includes(p.status)) throw new ConflictError("Esta proposta não pode ser cancelada");
  const [row] = await tx.update(proposals).set({ status: "cancelled", updatedAt: new Date() }).where(eq(proposals.id, id)).returning();
  await audit(tx, actor, "proposal.cancelled", { entityType: "proposal", entityId: id, before: p });
  return row;
}

/** Duplica uma proposta como novo rascunho (nova versão). */
export async function duplicateProposal(tx: Tx, actor: Actor, id: string) {
  const full = await getProposal(tx, { ...actor, permissions: new Set([...actor.permissions, "proposals.view_costs"]) }, id);
  return createProposal(tx, { ...actor, permissions: new Set([...actor.permissions, "proposals.view_costs"]) }, {
    companyId: full.proposal.companyId, opportunityId: full.proposal.opportunityId, contactId: full.proposal.contactId,
    title: `${full.proposal.title} (nova versão)`, introduction: full.proposal.introduction, deliveryTerms: full.proposal.deliveryTerms,
    paymentTerms: full.proposal.paymentTerms, notes: full.proposal.notes, discountCents: full.proposal.discountCents,
    items: full.items.map((i) => ({ serviceId: i.serviceId, section: i.section, unit: i.unit, description: i.description, quantity: Number(i.quantity), unitPriceCents: i.unitPriceCents, unitCostCents: i.unitCostCents, discountCents: i.discountCents })),
  });
}

async function advanceOpportunityIfBehind(tx: Tx, actor: Actor, oppId: string, targetKey: string) {
  const [row] = await tx.select({ pos: pipelineStages.position, kind: pipelineStages.kind }).from(opportunities)
    .innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId)).where(eq(opportunities.id, oppId));
  const [target] = await tx.select().from(pipelineStages).where(eq(pipelineStages.key, targetKey));
  if (row && target && row.kind === "open" && row.pos < target.position) {
    await moveOpportunity(tx, { ...actor, permissions: new Set([...actor.permissions, "crm.edit", "crm.view_all"]) }, oppId, targetKey);
  }
}

// ---------------------------------------------------------------------------
// Catálogo de serviços
// ---------------------------------------------------------------------------
export const serviceInput = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/, "Use letras, números, - ou _"),
  name: z.string().trim().min(2).max(200),
  businessLine: z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"]),
  unit: z.string().trim().min(1).max(40).default("unidade"),
  description: optText,
  defaultPriceCents: cents,
  defaultCostCents: cents,
  isActive: z.coerce.boolean().default(true),
});

export async function listServices(tx: Tx, actor: Actor, opts: { includeInactive?: boolean } = {}) {
  assertCan(actor, "proposals.view");
  const rows = await tx.select().from(services).where(opts.includeInactive ? undefined : eq(services.isActive, true)).orderBy(asc(services.businessLine), asc(services.name));
  const showCosts = can(actor, "proposals.view_costs");
  return rows.map((r) => ({ ...r, defaultCostCents: showCosts ? r.defaultCostCents : null }));
}

export async function upsertService(tx: Tx, actor: Actor, raw: z.input<typeof serviceInput>, id?: string) {
  assertCan(actor, "services.manage");
  const input = serviceInput.parse(raw);
  if (id) {
    const [before] = await tx.select().from(services).where(eq(services.id, id));
    if (!before) throw new NotFoundError("Serviço não encontrado");
    const [row] = await tx.update(services).set({ ...input, updatedAt: new Date() }).where(eq(services.id, id)).returning();
    await audit(tx, actor, "service.update", { entityType: "service", entityId: id, before, after: row });
    return row;
  }
  const [dup] = await tx.select({ id: services.id }).from(services).where(eq(services.code, input.code));
  if (dup) throw new ConflictError("Já existe um serviço com este código");
  const [row] = await tx.insert(services).values(input).returning();
  await audit(tx, actor, "service.create", { entityType: "service", entityId: row.id, after: row });
  return row;
}
