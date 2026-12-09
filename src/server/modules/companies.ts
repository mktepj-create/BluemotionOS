import { z } from "zod";
import { and, desc, eq, ilike, inArray, isNull, or, sql, count, ne } from "drizzle-orm";
import type { Tx } from "../db/client";
import { companies, contacts, opportunities, proposals, projects, tasks, activities, pipelineStages, users, proposalItems } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { isValidCNPJ, normalizeCompanyName, onlyDigits } from "@/lib/format";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = z.preprocess(emptyToNull, z.string().trim().max(2000).nullish());

export const companyInput = z.object({
  name: z.string().trim().min(2, "Informe o nome da empresa").max(200),
  legalName: optText,
  cnpj: z.preprocess(emptyToNull, z.string().nullish()).refine((v) => !v || isValidCNPJ(v), "CNPJ inválido"),
  segment: optText,
  website: optText,
  instagram: optText,
  phone: optText,
  email: z.preprocess(emptyToNull, z.string().email("E-mail inválido").nullish()),
  city: optText,
  state: z.preprocess(emptyToNull, z.string().trim().max(2).nullish()),
  status: z.enum(["lead", "client", "inactive", "lost"]).default("lead"),
  isStrategic: z.coerce.boolean().default(false),
  source: optText,
  ownerId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  notes: optText,
});
export type CompanyInput = z.input<typeof companyInput>;

export const contactInput = z.object({
  companyId: z.string().uuid(),
  name: z.string().trim().min(2, "Informe o nome do contato").max(200),
  email: z.preprocess(emptyToNull, z.string().email("E-mail inválido").nullish()),
  phone: optText,
  roleTitle: optText,
  isPrimary: z.coerce.boolean().default(false),
  lgpdBasis: optText,
  notes: optText,
});

/** Procura cadastro equivalente (CNPJ ou nome normalizado) para evitar duplicidade. */
export async function findDuplicateCompany(tx: Tx, name: string, cnpj?: string | null, excludeId?: string) {
  const norm = normalizeCompanyName(name);
  const digits = cnpj ? onlyDigits(cnpj) : null;
  const conds = [eq(companies.normalizedName, norm)];
  if (digits) conds.push(eq(companies.cnpj, digits));
  const rows = await tx.select({ id: companies.id, name: companies.name, cnpj: companies.cnpj, status: companies.status })
    .from(companies)
    .where(and(isNull(companies.deletedAt), or(...conds), excludeId ? ne(companies.id, excludeId) : undefined))
    .limit(1);
  return rows[0] ?? null;
}

export async function createCompany(tx: Tx, actor: Actor, raw: CompanyInput, via: "manual" | "jarvis" | "import" = "manual") {
  assertCan(actor, "clients.create");
  const input = companyInput.parse(raw);
  const dup = await findDuplicateCompany(tx, input.name, input.cnpj);
  if (dup) throw new ConflictError(`Já existe um cadastro equivalente: "${dup.name}"`, { existingId: dup.id });
  const [row] = await tx.insert(companies).values({
    ...input,
    cnpj: input.cnpj ? onlyDigits(input.cnpj) : null,
    state: input.state?.toUpperCase() ?? null,
    normalizedName: normalizeCompanyName(input.name),
    ownerId: input.ownerId ?? actor.userId,
    createdBy: actor.userId,
    createdVia: via,
  }).returning();
  await audit(tx, actor, "company.create", { entityType: "company", entityId: row.id, after: row });
  return row;
}

export async function updateCompany(tx: Tx, actor: Actor, id: string, raw: Partial<CompanyInput>) {
  assertCan(actor, "clients.edit");
  const before = await getCompanyRow(tx, id);
  const input = companyInput.partial().parse(raw);
  if (input.name || input.cnpj) {
    const dup = await findDuplicateCompany(tx, input.name ?? before.name, input.cnpj ?? before.cnpj, id);
    if (dup) throw new ConflictError(`Já existe um cadastro equivalente: "${dup.name}"`, { existingId: dup.id });
  }
  const patch: Partial<typeof companies.$inferInsert> = { ...input, updatedAt: new Date() };
  if (input.name) patch.normalizedName = normalizeCompanyName(input.name);
  if (input.cnpj !== undefined) patch.cnpj = input.cnpj ? onlyDigits(input.cnpj) : null;
  if (input.state) patch.state = input.state.toUpperCase();
  const [row] = await tx.update(companies).set(patch).where(eq(companies.id, id)).returning();
  await audit(tx, actor, "company.update", { entityType: "company", entityId: id, before, after: row });
  return row;
}

export async function softDeleteCompany(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "clients.delete");
  const before = await getCompanyRow(tx, id);
  const [open] = await tx.select({ n: count() }).from(projects).where(and(eq(projects.companyId, id), isNull(projects.deletedAt), inArray(projects.status, ["planning", "active", "on_hold"])));
  if (open.n > 0) throw new ConflictError("Não é possível excluir: há projetos em andamento para este cliente");
  await tx.update(companies).set({ deletedAt: new Date() }).where(eq(companies.id, id));
  await audit(tx, actor, "company.delete", { entityType: "company", entityId: id, before });
}

async function getCompanyRow(tx: Tx, id: string) {
  const [row] = await tx.select().from(companies).where(and(eq(companies.id, id), isNull(companies.deletedAt)));
  if (!row) throw new NotFoundError("Cliente não encontrado");
  return row;
}

export async function listCompanies(tx: Tx, actor: Actor, opts: { q?: string; status?: string; strategic?: boolean; page?: number; pageSize?: number } = {}) {
  assertCan(actor, "clients.view");
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const page = Math.max(opts.page ?? 1, 1);
  const conds = [isNull(companies.deletedAt)];
  if (opts.q?.trim()) {
    const q = `%${opts.q.trim()}%`;
    const digits = onlyDigits(opts.q);
    conds.push(or(ilike(companies.name, q), ilike(companies.legalName, q), ilike(companies.segment, q), ilike(companies.city, q), digits.length >= 4 ? ilike(companies.cnpj, `%${digits}%`) : undefined)!);
  }
  if (opts.status) conds.push(eq(companies.status, opts.status as "lead"));
  if (opts.strategic) conds.push(eq(companies.isStrategic, true));
  const where = and(...conds);
  const [{ total }] = await tx.select({ total: count() }).from(companies).where(where);
  const rows = await tx.select({
    id: companies.id, name: companies.name, segment: companies.segment, city: companies.city, state: companies.state,
    status: companies.status, isStrategic: companies.isStrategic, updatedAt: companies.updatedAt, ownerName: users.name,
    openOpps: sql<number>`(select count(*)::int from ${opportunities} o join ${pipelineStages} s on s.id = o.stage_id where o.company_id = "companies"."id" and o.deleted_at is null and s.kind = 'open')`,
    activeProjects: sql<number>`(select count(*)::int from ${projects} p where p.company_id = "companies"."id" and p.deleted_at is null and p.status in ('planning','active','on_hold'))`,
  }).from(companies).leftJoin(users, eq(users.id, companies.ownerId)).where(where)
    .orderBy(desc(companies.updatedAt)).limit(pageSize).offset((page - 1) * pageSize);
  return { rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Ficha completa do cliente — tudo que aconteceu com ele, respeitando permissões. */
export async function getCompanyProfile(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "clients.view");
  const company = await getCompanyRow(tx, id);
  const [owner] = company.ownerId ? await tx.select({ name: users.name }).from(users).where(eq(users.id, company.ownerId)) : [];
  const contactRows = await tx.select().from(contacts).where(and(eq(contacts.companyId, id), isNull(contacts.deletedAt))).orderBy(desc(contacts.isPrimary), contacts.name);
  const oppRows = can(actor, "crm.view")
    ? await tx.select({ id: opportunities.id, number: opportunities.number, title: opportunities.title, stage: pipelineStages.name, stageKind: pipelineStages.kind,
        estimatedValueCents: opportunities.estimatedValueCents, nextAction: opportunities.nextAction, nextActionDate: opportunities.nextActionDate, updatedAt: opportunities.updatedAt, ownerId: opportunities.ownerId })
      .from(opportunities).innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
      .where(and(eq(opportunities.companyId, id), isNull(opportunities.deletedAt))).orderBy(desc(opportunities.updatedAt))
    : [];
  const visibleOpps = can(actor, "crm.view_all") ? oppRows : oppRows.filter((o) => o.ownerId === actor.userId);
  const propRows = can(actor, "proposals.view")
    ? await tx.select({ id: proposals.id, number: proposals.number, title: proposals.title, status: proposals.status, createdAt: proposals.createdAt, sentAt: proposals.sentAt,
        totalCents: sql<number>`coalesce((select sum(round(i.quantity * i.unit_price_cents) - i.discount_cents) from ${proposalItems} i where i.proposal_id = "proposals"."id"),0)::bigint - "proposals"."discount_cents"` })
      .from(proposals).where(and(eq(proposals.companyId, id), isNull(proposals.deletedAt))).orderBy(desc(proposals.createdAt))
    : [];
  const projRows = can(actor, "projects.view")
    ? await tx.select({ id: projects.id, number: projects.number, name: projects.name, status: projects.status, businessLine: projects.businessLine, dueDate: projects.dueDate,
        contractedValueCents: projects.contractedValueCents })
      .from(projects).where(and(eq(projects.companyId, id), isNull(projects.deletedAt))).orderBy(desc(projects.createdAt))
    : [];
  const pendingTasks = await tx.select({ id: tasks.id, title: tasks.title, status: tasks.status, dueDate: tasks.dueDate, priority: tasks.priority, assignee: users.name })
    .from(tasks).leftJoin(projects, eq(projects.id, tasks.projectId)).leftJoin(users, eq(users.id, tasks.assigneeId))
    .where(and(isNull(tasks.deletedAt), inArray(tasks.status, ["todo", "doing", "review"]), or(eq(tasks.companyId, id), eq(projects.companyId, id))))
    .orderBy(tasks.dueDate).limit(30);
  const activityRows = await tx.select({ id: activities.id, type: activities.type, subject: activities.subject, body: activities.body, occurredAt: activities.occurredAt, user: users.name })
    .from(activities).leftJoin(users, eq(users.id, activities.userId)).where(eq(activities.companyId, id)).orderBy(desc(activities.occurredAt)).limit(50);

  const showMoney = can(actor, "projects.view_financial") || can(actor, "finance.view") || can(actor, "proposals.view_costs");
  const accepted = propRows.filter((p) => p.status === "accepted");
  const lastMeeting = activityRows.find((a) => a.type === "meeting") ?? null;
  return {
    company: { ...company, ownerName: owner?.name ?? null },
    contacts: contactRows,
    opportunities: visibleOpps,
    proposals: propRows,
    projects: showMoney ? projRows : projRows.map((p) => ({ ...p, contractedValueCents: null })),
    pendingTasks,
    activities: activityRows,
    summary: {
      totalContractedCents: showMoney ? accepted.reduce((s, p) => s + Number(p.totalCents), 0) : null,
      acceptedProposals: accepted.length,
      openOpportunities: visibleOpps.filter((o) => o.stageKind === "open").length,
      activeProjects: projRows.filter((p) => ["planning", "active", "on_hold"].includes(p.status)).length,
      businessLines: [...new Set(projRows.map((p) => p.businessLine))],
      lastMeeting,
      lastActivityAt: activityRows[0]?.occurredAt ?? null,
    },
  };
}

export async function createContact(tx: Tx, actor: Actor, raw: z.input<typeof contactInput>) {
  assertCan(actor, "clients.create");
  const input = contactInput.parse(raw);
  await getCompanyRow(tx, input.companyId);
  if (input.email) {
    const [dup] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.companyId, input.companyId), sql`lower(${contacts.email}) = ${input.email.toLowerCase()}`, isNull(contacts.deletedAt)));
    if (dup) throw new ConflictError("Este e-mail já está cadastrado para esta empresa", { existingId: dup.id });
  }
  if (input.isPrimary) await tx.update(contacts).set({ isPrimary: false }).where(eq(contacts.companyId, input.companyId));
  const [row] = await tx.insert(contacts).values(input).returning();
  await audit(tx, actor, "contact.create", { entityType: "contact", entityId: row.id, after: row });
  return row;
}

export async function updateContact(tx: Tx, actor: Actor, id: string, raw: Partial<z.input<typeof contactInput>>) {
  assertCan(actor, "clients.edit");
  const [before] = await tx.select().from(contacts).where(and(eq(contacts.id, id), isNull(contacts.deletedAt)));
  if (!before) throw new NotFoundError("Contato não encontrado");
  const input = contactInput.partial().omit({ companyId: true }).parse(raw);
  if (input.isPrimary) await tx.update(contacts).set({ isPrimary: false }).where(eq(contacts.companyId, before.companyId));
  const [row] = await tx.update(contacts).set({ ...input, updatedAt: new Date() }).where(eq(contacts.id, id)).returning();
  await audit(tx, actor, "contact.update", { entityType: "contact", entityId: id, before, after: row });
  return row;
}

export async function deleteContact(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "clients.delete");
  const [before] = await tx.select().from(contacts).where(eq(contacts.id, id));
  if (!before) throw new NotFoundError("Contato não encontrado");
  await tx.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, id));
  await audit(tx, actor, "contact.delete", { entityType: "contact", entityId: id, before });
}

/** Lista enxuta para seletores (cliente da oportunidade, proposta, projeto). */
export async function listCompaniesLite(tx: Tx, actor: Actor) {
  assertCan(actor, "clients.view");
  return tx.select({ id: companies.id, name: companies.name, status: companies.status }).from(companies)
    .where(isNull(companies.deletedAt)).orderBy(companies.name).limit(2000);
}

export function requireId(v: unknown, label = "registro"): string {
  const r = z.string().uuid().safeParse(v);
  if (!r.success) throw new ValidationError(`Identificador de ${label} inválido`);
  return r.data;
}
