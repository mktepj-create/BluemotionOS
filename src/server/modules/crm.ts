import { z } from "zod";
import { and, asc, desc, eq, isNull, lt, or, sql, ilike } from "drizzle-orm";
import type { Tx } from "../db/client";
import { activities, companies, contacts, opportunities, pipelineStages, users } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { parseBRLToCents } from "@/lib/format";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = z.preprocess(emptyToNull, z.string().trim().max(2000).nullish());
const optDate = z.preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").nullish());
const moneyField = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : typeof v === "number" ? v : parseBRLToCents(String(v))), z.number().int().nonnegative().nullish());

export const DEFAULT_STAGES = [
  { key: "lead", name: "Lead identificado", kind: "open", p: 5 },
  { key: "primeiro_contato", name: "Primeiro contato", kind: "open", p: 10 },
  { key: "em_negociacao", name: "Em negociação", kind: "open", p: 20 },
  { key: "reuniao_agendada", name: "Reunião agendada", kind: "open", p: 30 },
  { key: "briefing", name: "Briefing", kind: "open", p: 40 },
  { key: "proposta_preparacao", name: "Proposta em preparação", kind: "open", p: 50 },
  { key: "proposta_enviada", name: "Proposta enviada", kind: "open", p: 60 },
  { key: "aguardando_retorno", name: "Aguardando retorno", kind: "open", p: 60 },
  { key: "negociacao_final", name: "Negociação final", kind: "open", p: 80 },
  { key: "fechado", name: "Fechado", kind: "won", p: 100 },
  { key: "perdido", name: "Perdido", kind: "lost", p: 0 },
] as const;

export async function listStages(tx: Tx, includeInactive = false) {
  return tx.select().from(pipelineStages).where(includeInactive ? undefined : eq(pipelineStages.isActive, true)).orderBy(asc(pipelineStages.position));
}

export async function getStageByKey(tx: Tx, key: string) {
  const [s] = await tx.select().from(pipelineStages).where(eq(pipelineStages.key, key));
  if (!s) throw new NotFoundError(`Etapa "${key}" não existe`);
  return s;
}

export const stageInput = z.object({
  name: z.string().trim().min(2).max(60),
  kind: z.enum(["open", "won", "lost"]).default("open"),
  defaultProbability: z.coerce.number().int().min(0).max(100).default(10),
});

export async function createStage(tx: Tx, actor: Actor, raw: z.input<typeof stageInput>) {
  assertCan(actor, "crm.configure");
  const input = stageInput.parse(raw);
  const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${pipelineStages.position}),0)::int` }).from(pipelineStages);
  const key = input.name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36);
  const [row] = await tx.insert(pipelineStages).values({ ...input, key, position: max + 1 }).returning();
  await audit(tx, actor, "crm.stage_create", { entityType: "pipeline_stage", entityId: row.id, after: row });
  return row;
}

export async function updateStage(tx: Tx, actor: Actor, id: string, raw: { name?: string; isActive?: boolean; position?: number; defaultProbability?: number }) {
  assertCan(actor, "crm.configure");
  const [before] = await tx.select().from(pipelineStages).where(eq(pipelineStages.id, id));
  if (!before) throw new NotFoundError("Etapa não encontrada");
  const patch = z.object({ name: z.string().trim().min(2).max(60).optional(), isActive: z.boolean().optional(), position: z.number().int().optional(), defaultProbability: z.number().int().min(0).max(100).optional() }).parse(raw);
  const [row] = await tx.update(pipelineStages).set(patch).where(eq(pipelineStages.id, id)).returning();
  await audit(tx, actor, "crm.stage_update", { entityType: "pipeline_stage", entityId: id, before, after: row });
  return row;
}

export const opportunityInput = z.object({
  title: z.string().trim().min(3, "Descreva a oportunidade").max(200),
  companyId: z.string().uuid("Selecione a empresa"),
  contactId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  stageKey: z.string().default("lead"),
  ownerId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  source: optText,
  businessLines: z.array(z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"])).default([]),
  estimatedValueCents: moneyField,
  probability: z.preprocess(emptyToNull, z.coerce.number().int().min(0).max(100).nullish()),
  expectedCloseDate: optDate,
  nextAction: optText,
  nextActionDate: optDate,
});

export async function createOpportunity(tx: Tx, actor: Actor, raw: z.input<typeof opportunityInput>, via: "manual" | "jarvis" = "manual") {
  assertCan(actor, "crm.edit");
  const input = opportunityInput.parse(raw);
  const [company] = await tx.select().from(companies).where(and(eq(companies.id, input.companyId), isNull(companies.deletedAt)));
  if (!company) throw new NotFoundError("Empresa não encontrada");
  await assertContactBelongs(tx, input.contactId, company.id);
  const stage = await getStageByKey(tx, input.stageKey);
  if (stage.kind !== "open") throw new ValidationError("Uma nova oportunidade deve começar em uma etapa aberta");
  const { stageKey: _s, ...rest } = input;
  const [row] = await tx.insert(opportunities).values({
    ...rest, stageId: stage.id, ownerId: input.ownerId ?? actor.userId, probability: input.probability ?? stage.defaultProbability,
    createdBy: actor.userId, createdVia: via,
  }).returning();
  await tx.insert(activities).values({ companyId: company.id, opportunityId: row.id, type: "system", subject: `Oportunidade criada: ${row.title}`, userId: actor.userId, createdVia: via });
  await audit(tx, actor, "opportunity.create", { entityType: "opportunity", entityId: row.id, after: row });
  return row;
}

async function assertContactBelongs(tx: Tx, contactId: string | null | undefined, companyId: string) {
  if (!contactId) return;
  const [c] = await tx.select({ companyId: contacts.companyId }).from(contacts).where(and(eq(contacts.id, contactId), isNull(contacts.deletedAt)));
  if (!c || c.companyId !== companyId) throw new ValidationError("O contato não pertence a este cliente");
}

async function getOpp(tx: Tx, actor: Actor, id: string) {
  const [row] = await tx.select().from(opportunities).where(and(eq(opportunities.id, id), isNull(opportunities.deletedAt)));
  if (!row) throw new NotFoundError("Oportunidade não encontrada");
  if (!can(actor, "crm.view_all") && row.ownerId !== actor.userId) throw new ForbiddenError("Esta oportunidade pertence a outro responsável");
  return row;
}

export async function updateOpportunity(tx: Tx, actor: Actor, id: string, raw: Partial<z.input<typeof opportunityInput>>) {
  assertCan(actor, "crm.edit");
  const before = await getOpp(tx, actor, id);
  const { stageKey: _ignored, companyId: _c, ...input } = opportunityInput.partial().parse(raw);
  await assertContactBelongs(tx, input.contactId, before.companyId);
  const [row] = await tx.update(opportunities).set({ ...input, updatedAt: new Date() }).where(eq(opportunities.id, id)).returning();
  await audit(tx, actor, "opportunity.update", { entityType: "opportunity", entityId: id, before, after: row });
  return row;
}

/**
 * Move a oportunidade no funil. Ao fechar (won) o lead vira cliente; ao perder, o motivo é obrigatório.
 */
export async function moveOpportunity(tx: Tx, actor: Actor, id: string, stageKey: string, opts: { lostReason?: string | null; via?: "manual" | "jarvis" } = {}) {
  assertCan(actor, "crm.edit");
  const before = await getOpp(tx, actor, id);
  const stage = await getStageByKey(tx, stageKey);
  if (stage.id === before.stageId) return before;
  if (stage.kind === "lost" && !opts.lostReason?.trim()) throw new ValidationError("Informe o motivo da perda");
  const now = new Date();
  const [row] = await tx.update(opportunities).set({
    stageId: stage.id, stageChangedAt: now, updatedAt: now, probability: stage.defaultProbability,
    wonAt: stage.kind === "won" ? now : null, lostAt: stage.kind === "lost" ? now : null,
    lostReason: stage.kind === "lost" ? opts.lostReason!.trim() : null,
  }).where(eq(opportunities.id, id)).returning();
  const [prev] = await tx.select({ name: pipelineStages.name }).from(pipelineStages).where(eq(pipelineStages.id, before.stageId));
  await tx.insert(activities).values({
    companyId: row.companyId, opportunityId: id, type: "stage_change", userId: actor.userId, createdVia: opts.via ?? "manual",
    subject: `Etapa: ${prev?.name ?? "?"} → ${stage.name}`, body: stage.kind === "lost" ? `Motivo da perda: ${opts.lostReason}` : null,
  });
  if (stage.kind === "won") {
    const [c] = await tx.select().from(companies).where(eq(companies.id, row.companyId));
    if (c && c.status !== "client") {
      await tx.update(companies).set({ status: "client", updatedAt: now }).where(eq(companies.id, c.id));
      await audit(tx, actor, "company.converted_to_client", { entityType: "company", entityId: c.id, before: { status: c.status }, after: { status: "client" }, metadata: { opportunityId: id } });
    }
  }
  await audit(tx, actor, "opportunity.move", { entityType: "opportunity", entityId: id, before: { stageId: before.stageId }, after: { stageId: stage.id, stageKey }, metadata: { lostReason: opts.lostReason ?? null } });
  return row;
}

export async function deleteOpportunity(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "crm.delete");
  const before = await getOpp(tx, actor, id);
  await tx.update(opportunities).set({ deletedAt: new Date() }).where(eq(opportunities.id, id));
  await audit(tx, actor, "opportunity.delete", { entityType: "opportunity", entityId: id, before });
}

/** Quadro do funil: oportunidades por etapa (somente as do usuário, salvo crm.view_all). */
export async function getPipelineBoard(tx: Tx, actor: Actor, opts: { ownerId?: string; q?: string } = {}) {
  assertCan(actor, "crm.view");
  const stages = await listStages(tx);
  const conds = [isNull(opportunities.deletedAt)];
  if (!can(actor, "crm.view_all")) conds.push(eq(opportunities.ownerId, actor.userId!));
  else if (opts.ownerId) conds.push(eq(opportunities.ownerId, opts.ownerId));
  if (opts.q?.trim()) conds.push(or(ilike(opportunities.title, `%${opts.q}%`), ilike(companies.name, `%${opts.q}%`))!);
  const rows = await tx.select({
    id: opportunities.id, number: opportunities.number, title: opportunities.title, stageId: opportunities.stageId,
    companyId: companies.id, companyName: companies.name, estimatedValueCents: opportunities.estimatedValueCents, probability: opportunities.probability,
    nextAction: opportunities.nextAction, nextActionDate: opportunities.nextActionDate, stageChangedAt: opportunities.stageChangedAt,
    ownerName: users.name, businessLines: opportunities.businessLines, updatedAt: opportunities.updatedAt,
  }).from(opportunities).innerJoin(companies, eq(companies.id, opportunities.companyId)).leftJoin(users, eq(users.id, opportunities.ownerId))
    .where(and(...conds)).orderBy(desc(opportunities.updatedAt));
  return stages.map((s) => {
    const items = rows.filter((r) => r.stageId === s.id);
    return { stage: s, items, totalCents: items.reduce((a, r) => a + (r.estimatedValueCents ?? 0), 0) };
  });
}

export async function getOpportunity(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "crm.view");
  const opp = await getOpp(tx, actor, id);
  const [company] = await tx.select().from(companies).where(eq(companies.id, opp.companyId));
  const [stage] = await tx.select().from(pipelineStages).where(eq(pipelineStages.id, opp.stageId));
  const [owner] = opp.ownerId ? await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, opp.ownerId)) : [];
  const [contact] = opp.contactId ? await tx.select().from(contacts).where(eq(contacts.id, opp.contactId)) : [];
  const acts = await tx.select({ id: activities.id, type: activities.type, subject: activities.subject, body: activities.body, occurredAt: activities.occurredAt, user: users.name })
    .from(activities).leftJoin(users, eq(users.id, activities.userId)).where(eq(activities.opportunityId, id)).orderBy(desc(activities.occurredAt));
  return { opportunity: opp, company, stage, owner: owner ?? null, contact: contact ?? null, activities: acts };
}

/** Oportunidades abertas sem movimentação há N dias (para follow-up). */
export async function staleOpportunities(tx: Tx, actor: Actor | null, days: number) {
  if (actor) assertCan(actor, "crm.view");
  const cutoff = new Date(Date.now() - days * 86400_000);
  const conds = [isNull(opportunities.deletedAt), eq(pipelineStages.kind, "open"), lt(opportunities.stageChangedAt, cutoff),
    sql`not exists (select 1 from ${activities} a where a.opportunity_id = "opportunities"."id" and a.occurred_at > ${cutoff.toISOString()})`];
  if (actor && !can(actor, "crm.view_all")) conds.push(eq(opportunities.ownerId, actor.userId!));
  return tx.select({ id: opportunities.id, title: opportunities.title, companyName: companies.name, stage: pipelineStages.name, ownerId: opportunities.ownerId,
      stageChangedAt: opportunities.stageChangedAt, estimatedValueCents: opportunities.estimatedValueCents })
    .from(opportunities).innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId)).innerJoin(companies, eq(companies.id, opportunities.companyId))
    .where(and(...conds)).orderBy(asc(opportunities.stageChangedAt));
}

export const activityInput = z.object({
  companyId: z.string().uuid(),
  opportunityId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  contactId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  type: z.enum(["note", "call", "meeting", "email", "whatsapp", "visit"]),
  subject: z.string().trim().min(2, "Informe o assunto").max(300),
  body: optText,
  occurredAt: z.preprocess(emptyToNull, z.coerce.date().nullish()),
});

export async function addActivity(tx: Tx, actor: Actor, raw: z.input<typeof activityInput>, via: "manual" | "jarvis" = "manual") {
  assertCan(actor, "crm.edit");
  const input = activityInput.parse(raw);
  const [company] = await tx.select({ id: companies.id }).from(companies).where(and(eq(companies.id, input.companyId), isNull(companies.deletedAt)));
  if (!company) throw new NotFoundError("Empresa não encontrada");
  if (input.opportunityId) await getOpp(tx, actor, input.opportunityId);
  const [row] = await tx.insert(activities).values({ ...input, occurredAt: input.occurredAt ?? new Date(), userId: actor.userId, createdVia: via }).returning();
  if (input.opportunityId) await tx.update(opportunities).set({ updatedAt: new Date() }).where(eq(opportunities.id, input.opportunityId));
  await tx.update(companies).set({ updatedAt: new Date() }).where(eq(companies.id, input.companyId));
  await audit(tx, actor, "activity.create", { entityType: "activity", entityId: row.id, after: row });
  return row;
}
