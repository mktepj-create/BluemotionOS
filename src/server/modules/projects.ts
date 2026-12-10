import { z } from "zod";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql, count, ne, exists } from "drizzle-orm";
import type { Tx } from "../db/client";
import { companies, projectMembers, projects, proposals, tasks, users, activities } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { computeTotals } from "./proposals";
import { proposalItems } from "../db/schema";
import { todayISO } from "@/lib/format";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = z.preprocess(emptyToNull, z.string().trim().max(5000).nullish());
const optDate = z.preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").nullish());

export const projectInput = z.object({
  name: z.string().trim().min(3, "Informe o nome do projeto").max(200),
  companyId: z.string().uuid("Selecione o cliente"),
  proposalId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  businessLine: z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"]).default("outros"),
  status: z.enum(["planning", "active", "on_hold", "done", "cancelled"]).default("planning"),
  description: optText,
  startDate: optDate,
  dueDate: optDate,
  ownerId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  memberIds: z.array(z.string().uuid()).default([]),
});

export async function createProject(tx: Tx, actor: Actor, raw: z.input<typeof projectInput>, via: "manual" | "jarvis" | "import" = "manual") {
  assertCan(actor, "projects.edit");
  const input = projectInput.parse(raw);
  const [company] = await tx.select().from(companies).where(and(eq(companies.id, input.companyId), isNull(companies.deletedAt)));
  if (!company) throw new NotFoundError("Cliente não encontrado");
  let contracted: number | null = null;
  let opportunityId: string | null = null;
  if (input.proposalId) {
    const [p] = await tx.select().from(proposals).where(eq(proposals.id, input.proposalId));
    if (!p || p.companyId !== input.companyId) throw new ValidationError("A proposta não pertence a este cliente");
    if (p.status !== "accepted") throw new ConflictError("O projeto só pode nascer de uma proposta aceita pelo cliente");
    const [existing] = await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.proposalId, p.id), isNull(projects.deletedAt)));
    if (existing) throw new ConflictError("Já existe um projeto para esta proposta", { existingId: existing.id });
    const items = await tx.select().from(proposalItems).where(eq(proposalItems.proposalId, p.id));
    contracted = computeTotals(items, p.discountCents).totalCents;
    opportunityId = p.opportunityId;
  }
  if (input.startDate && input.dueDate && input.dueDate < input.startDate) throw new ValidationError("A entrega não pode ser antes do início");
  const { memberIds, ...data } = input;
  const [row] = await tx.insert(projects).values({ ...data, opportunityId, contractedValueCents: contracted, ownerId: input.ownerId ?? actor.userId, createdBy: actor.userId, createdVia: via }).returning();
  const members = [...new Set([row.ownerId, ...memberIds].filter(Boolean) as string[])];
  if (members.length) await tx.insert(projectMembers).values(members.map((userId) => ({ projectId: row.id, userId, role: userId === row.ownerId ? "responsável" : "equipe" })));
  await tx.insert(activities).values({ companyId: company.id, opportunityId, type: "system", subject: `Projeto #${row.number} criado: ${row.name}`, userId: actor.userId, createdVia: via });
  await audit(tx, actor, "project.create", { entityType: "project", entityId: row.id, after: row });
  return row;
}

export async function updateProject(tx: Tx, actor: Actor, id: string, raw: Partial<z.input<typeof projectInput>>) {
  assertCan(actor, "projects.edit");
  const before = await loadProject(tx, id);
  const { memberIds, companyId: _c, proposalId: _p, ...input } = projectInput.partial().parse(raw);
  const patch: Partial<typeof projects.$inferInsert> = { ...input, updatedAt: new Date() };
  if (input.status === "done" && before.status !== "done") patch.completedAt = new Date();
  if (input.status && input.status !== "done") patch.completedAt = null;
  const [row] = await tx.update(projects).set(patch).where(eq(projects.id, id)).returning();
  if (memberIds) {
    await tx.delete(projectMembers).where(eq(projectMembers.projectId, id));
    const members = [...new Set([row.ownerId, ...memberIds].filter(Boolean) as string[])];
    if (members.length) await tx.insert(projectMembers).values(members.map((userId) => ({ projectId: id, userId, role: userId === row.ownerId ? "responsável" : "equipe" })));
  }
  await audit(tx, actor, "project.update", { entityType: "project", entityId: id, before, after: row });
  return row;
}

async function loadProject(tx: Tx, id: string) {
  const [p] = await tx.select().from(projects).where(and(eq(projects.id, id), isNull(projects.deletedAt)));
  if (!p) throw new NotFoundError("Projeto não encontrado");
  return p;
}

export async function listProjects(tx: Tx, actor: Actor, opts: { status?: string; companyId?: string; q?: string } = {}) {
  assertCan(actor, "projects.view");
  const conds = [isNull(projects.deletedAt)];
  if (opts.status === "open") conds.push(inArray(projects.status, ["planning", "active", "on_hold"]));
  else if (opts.status) conds.push(eq(projects.status, opts.status as "active"));
  if (opts.companyId) conds.push(eq(projects.companyId, opts.companyId));
  if (opts.q) conds.push(sql`(${projects.name} ilike ${"%" + opts.q + "%"} or ${companies.name} ilike ${"%" + opts.q + "%"})`);
  const today = todayISO();
  const rows = await tx.select({
    id: projects.id, number: projects.number, name: projects.name, status: projects.status, businessLine: projects.businessLine,
    companyId: companies.id, companyName: companies.name, dueDate: projects.dueDate, startDate: projects.startDate, ownerName: users.name,
    contractedValueCents: projects.contractedValueCents,
    openTasks: sql<number>`(select count(*)::int from ${tasks} t where t.project_id = "projects"."id" and t.deleted_at is null and t.status in ('todo','doing','review'))`,
    doneTasks: sql<number>`(select count(*)::int from ${tasks} t where t.project_id = "projects"."id" and t.deleted_at is null and t.status = 'done')`,
    overdueTasks: sql<number>`(select count(*)::int from ${tasks} t where t.project_id = "projects"."id" and t.deleted_at is null and t.status in ('todo','doing','review') and t.due_date < ${today})`,
  }).from(projects).innerJoin(companies, eq(companies.id, projects.companyId)).leftJoin(users, eq(users.id, projects.ownerId))
    .where(and(...conds)).orderBy(sql`${projects.dueDate} asc nulls last`, desc(projects.createdAt));
  const showMoney = can(actor, "projects.view_financial");
  return rows.map((r) => ({ ...r, contractedValueCents: showMoney ? r.contractedValueCents : null, isLate: !!r.dueDate && r.dueDate < today && ["planning", "active", "on_hold"].includes(r.status) }));
}

export async function getProject(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "projects.view");
  const p = await loadProject(tx, id);
  const [company] = await tx.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.id, p.companyId));
  const members = await tx.select({ userId: users.id, name: users.name, role: projectMembers.role }).from(projectMembers).innerJoin(users, eq(users.id, projectMembers.userId)).where(eq(projectMembers.projectId, id));
  const [owner] = p.ownerId ? await tx.select({ name: users.name }).from(users).where(eq(users.id, p.ownerId)) : [];
  const [proposal] = p.proposalId ? await tx.select({ id: proposals.id, number: proposals.number, title: proposals.title }).from(proposals).where(eq(proposals.id, p.proposalId)) : [];
  const projectTasks = await listTasks(tx, actor, { projectId: id, includeDone: true });
  return {
    project: { ...p, contractedValueCents: can(actor, "projects.view_financial") ? p.contractedValueCents : null },
    company, members, ownerName: owner?.name ?? null, proposal: proposal ?? null, tasks: projectTasks,
  };
}

// ---------------------------------------------------------------------------
// Tarefas
// ---------------------------------------------------------------------------
export const taskInput = z.object({
  title: z.string().trim().min(2, "Descreva a tarefa").max(300),
  description: optText,
  projectId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  companyId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  status: z.enum(["todo", "doing", "review", "done", "cancelled"]).default("todo"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  assigneeId: z.preprocess(emptyToNull, z.string().uuid().nullish()),
  dueDate: optDate,
});

async function assertTaskAccess(tx: Tx, actor: Actor, t: typeof tasks.$inferSelect) {
  if (can(actor, "tasks.view_all")) return;
  if (t.assigneeId === actor.userId || t.createdBy === actor.userId) return;
  if (t.projectId) {
    const [m] = await tx.select({ u: projectMembers.userId }).from(projectMembers).where(and(eq(projectMembers.projectId, t.projectId), eq(projectMembers.userId, actor.userId!)));
    if (m) return;
  }
  throw new ForbiddenError("Você não participa desta tarefa");
}

export async function createTask(tx: Tx, actor: Actor, raw: z.input<typeof taskInput>, via: "manual" | "jarvis" | "automation" | "import" = "manual") {
  assertCan(actor, "tasks.edit");
  const input = taskInput.parse(raw);
  let companyId = input.companyId ?? null;
  if (input.projectId) {
    const p = await loadProject(tx, input.projectId);
    companyId = p.companyId;
    if (!can(actor, "tasks.view_all") && !can(actor, "projects.edit")) {
      const [m] = await tx.select().from(projectMembers).where(and(eq(projectMembers.projectId, p.id), eq(projectMembers.userId, actor.userId!)));
      if (!m) throw new ForbiddenError("Você não participa deste projeto");
    }
  }
  if (input.assigneeId) {
    const [u] = await tx.select({ id: users.id, status: users.status }).from(users).where(eq(users.id, input.assigneeId));
    if (!u || u.status !== "active") throw new ValidationError("Responsável inválido ou desativado");
    if (input.assigneeId !== actor.userId && !can(actor, "tasks.view_all") && !can(actor, "projects.edit")) throw new ForbiddenError("Você só pode atribuir tarefas a si mesmo");
  }
  const [row] = await tx.insert(tasks).values({ ...input, companyId, assigneeId: input.assigneeId ?? null, createdBy: actor.userId, createdVia: via, completedAt: input.status === "done" ? new Date() : null }).returning();
  await audit(tx, actor, "task.create", { entityType: "task", entityId: row.id, after: row });
  return row;
}

export async function updateTask(tx: Tx, actor: Actor, id: string, raw: Partial<z.input<typeof taskInput>>) {
  assertCan(actor, "tasks.edit");
  const [before] = await tx.select().from(tasks).where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  if (!before) throw new NotFoundError("Tarefa não encontrada");
  await assertTaskAccess(tx, actor, before);
  const input = taskInput.partial().omit({ projectId: true, companyId: true }).parse(raw);
  if (input.assigneeId && input.assigneeId !== actor.userId && !can(actor, "tasks.view_all") && !can(actor, "projects.edit")) throw new ForbiddenError("Você só pode atribuir tarefas a si mesmo");
  const patch: Partial<typeof tasks.$inferInsert> = { ...input, updatedAt: new Date() };
  if (input.status === "done" && before.status !== "done") patch.completedAt = new Date();
  if (input.status && input.status !== "done") patch.completedAt = null;
  const [row] = await tx.update(tasks).set(patch).where(eq(tasks.id, id)).returning();
  await audit(tx, actor, "task.update", { entityType: "task", entityId: id, before, after: row });
  return row;
}

export async function deleteTask(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "tasks.edit");
  const [before] = await tx.select().from(tasks).where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  if (!before) throw new NotFoundError("Tarefa não encontrada");
  if (before.createdBy !== actor.userId && !can(actor, "tasks.view_all")) throw new ForbiddenError("Só quem criou a tarefa ou a coordenação pode excluí-la");
  await tx.update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, id));
  await audit(tx, actor, "task.delete", { entityType: "task", entityId: id, before });
}

export type TaskFilter = { projectId?: string; assigneeId?: string | "none"; scope?: "mine" | "all" | "overdue" | "unassigned"; includeDone?: boolean; q?: string; limit?: number };

export async function listTasks(tx: Tx, actor: Actor, f: TaskFilter = {}) {
  assertCan(actor, "tasks.view");
  const today = todayISO();
  const conds = [isNull(tasks.deletedAt)];
  if (!f.includeDone) conds.push(inArray(tasks.status, ["todo", "doing", "review"]));
  if (f.projectId) conds.push(eq(tasks.projectId, f.projectId));
  if (f.assigneeId === "none" || f.scope === "unassigned") conds.push(isNull(tasks.assigneeId));
  else if (f.assigneeId) conds.push(eq(tasks.assigneeId, f.assigneeId));
  if (f.scope === "mine") conds.push(eq(tasks.assigneeId, actor.userId!));
  if (f.scope === "overdue") conds.push(lt(tasks.dueDate, today));
  if (f.q) conds.push(sql`${tasks.title} ilike ${"%" + f.q + "%"}`);
  if (!can(actor, "tasks.view_all")) {
    conds.push(or(eq(tasks.assigneeId, actor.userId!), eq(tasks.createdBy, actor.userId!),
      exists(tx.select({ x: sql`1` }).from(projectMembers).where(and(eq(projectMembers.projectId, tasks.projectId), eq(projectMembers.userId, actor.userId!)))))!);
  }
  const assignee = users;
  const rows = await tx.select({
    id: tasks.id, title: tasks.title, description: tasks.description, status: tasks.status, priority: tasks.priority, dueDate: tasks.dueDate,
    projectId: tasks.projectId, projectName: projects.name, companyName: companies.name, assigneeId: tasks.assigneeId, assigneeName: assignee.name,
    createdVia: tasks.createdVia, completedAt: tasks.completedAt, createdAt: tasks.createdAt,
  }).from(tasks).leftJoin(projects, eq(projects.id, tasks.projectId)).leftJoin(companies, eq(companies.id, tasks.companyId)).leftJoin(assignee, eq(assignee.id, tasks.assigneeId))
    .where(and(...conds))
    .orderBy(sql`case ${tasks.priority} when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end`, sql`${tasks.dueDate} asc nulls last`)
    .limit(f.limit ?? 300);
  return rows.map((r) => ({ ...r, isOverdue: !!r.dueDate && r.dueDate < today && ["todo", "doing", "review"].includes(r.status) }));
}

/** Carga por pessoa (tarefas abertas e atrasadas) — indicador de trabalho, não de vigilância. */
export async function workloadByPerson(tx: Tx, actor: Actor) {
  assertCan(actor, "tasks.view_all");
  const today = todayISO();
  return tx.select({
    userId: users.id, name: users.name,
    open: sql<number>`count(${tasks.id}) filter (where ${tasks.status} in ('todo','doing','review'))::int`,
    overdue: sql<number>`count(${tasks.id}) filter (where ${tasks.status} in ('todo','doing','review') and ${tasks.dueDate} < ${today})::int`,
    urgent: sql<number>`count(${tasks.id}) filter (where ${tasks.status} in ('todo','doing','review') and ${tasks.priority} in ('urgent','high'))::int`,
  }).from(users).leftJoin(tasks, and(eq(tasks.assigneeId, users.id), isNull(tasks.deletedAt))).where(eq(users.status, "active")).groupBy(users.id, users.name).orderBy(desc(sql`3`));
}

