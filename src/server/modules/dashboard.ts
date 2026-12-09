import { and, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import type { Tx } from "../db/client";
import { approvals, companies, opportunities, pipelineStages, projects, proposalItems, proposals, tasks } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { todayISO } from "@/lib/format";
import { staleOpportunities } from "./crm";

export type Period = "7d" | "30d" | "90d" | "month" | "year";

export function periodStart(p: Period): Date {
  const now = new Date();
  if (p === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  if (p === "year") return new Date(now.getFullYear(), 0, 1);
  const days = p === "7d" ? 7 : p === "90d" ? 90 : 30;
  return new Date(now.getTime() - days * 86400_000);
}

const proposalTotal = sql<number>`(coalesce((select sum(round(i.quantity * i.unit_price_cents) - i.discount_cents) from ${proposalItems} i where i.proposal_id = "proposals"."id"),0) - "proposals"."discount_cents")`;

/** Indicadores do painel — todos calculados a partir dos dados reais do banco. */
export async function getDashboard(tx: Tx, actor: Actor, period: Period = "30d") {
  assertCan(actor, "dashboard.view");
  const since = periodStart(period);
  const today = todayISO();
  const showMoney = can(actor, "dashboard.view_financial");
  const seeCrm = can(actor, "crm.view");
  const onlyMine = !can(actor, "crm.view_all");
  const mineOpp = onlyMine ? eq(opportunities.ownerId, actor.userId!) : undefined;

  const commercial = seeCrm ? await (async () => {
    const [leads] = await tx.select({ n: sql<number>`count(*)::int` }).from(companies).where(and(isNull(companies.deletedAt), eq(companies.status, "lead")));
    const [open] = await tx.select({
      n: sql<number>`count(*)::int`,
      value: sql<number>`coalesce(sum(${opportunities.estimatedValueCents}),0)::bigint`,
      weighted: sql<number>`coalesce(sum(${opportunities.estimatedValueCents} * coalesce(${opportunities.probability},0) / 100.0),0)::bigint`,
    }).from(opportunities).innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
      .where(and(isNull(opportunities.deletedAt), eq(pipelineStages.kind, "open"), mineOpp));
    const [won] = await tx.select({ n: sql<number>`count(*)::int`, value: sql<number>`coalesce(sum(${opportunities.estimatedValueCents}),0)::bigint` })
      .from(opportunities).where(and(isNull(opportunities.deletedAt), gte(opportunities.wonAt, since), mineOpp));
    const [lost] = await tx.select({ n: sql<number>`count(*)::int` }).from(opportunities).where(and(isNull(opportunities.deletedAt), gte(opportunities.lostAt, since), mineOpp));
    const [sent] = await tx.select({ n: sql<number>`count(*)::int` }).from(proposals).where(and(isNull(proposals.deletedAt), gte(proposals.sentAt, since)));
    const decided = won.n + lost.n;
    const funnel = await tx.select({ name: pipelineStages.name, kind: pipelineStages.kind, n: sql<number>`count(${opportunities.id})::int`, value: sql<number>`coalesce(sum(${opportunities.estimatedValueCents}),0)::bigint` })
      .from(pipelineStages).leftJoin(opportunities, and(eq(opportunities.stageId, pipelineStages.id), isNull(opportunities.deletedAt), mineOpp))
      .where(and(eq(pipelineStages.isActive, true), eq(pipelineStages.kind, "open"))).groupBy(pipelineStages.id, pipelineStages.name, pipelineStages.kind, pipelineStages.position).orderBy(pipelineStages.position);
    return {
      leads: leads.n, openOpportunities: open.n,
      pipelineValueCents: showMoney ? Number(open.value) : null, forecastCents: showMoney ? Number(open.weighted) : null,
      wonCount: won.n, wonValueCents: showMoney ? Number(won.value) : null, lostCount: lost.n, proposalsSent: sent.n,
      conversionRate: decided > 0 ? (won.n / decided) * 100 : null,
      funnel: funnel.map((f) => ({ ...f, value: showMoney ? Number(f.value) : null })),
    };
  })() : null;

  const financial = showMoney ? await (async () => {
    const [acc] = await tx.select({ n: sql<number>`count(*)::int`, value: sql<number>`coalesce(sum(${proposalTotal}),0)::bigint` })
      .from(proposals).where(and(isNull(proposals.deletedAt), eq(proposals.status, "accepted"), gte(proposals.decidedAt, since)));
    const [awaiting] = await tx.select({ n: sql<number>`count(*)::int`, value: sql<number>`coalesce(sum(${proposalTotal}),0)::bigint` })
      .from(proposals).where(and(isNull(proposals.deletedAt), eq(proposals.status, "sent")));
    return { contractedCents: Number(acc.value), contractedCount: acc.n, awaitingResponseCents: Number(awaiting.value), awaitingResponseCount: awaiting.n, financeModuleConnected: false };
  })() : null;

  const operational = can(actor, "projects.view") ? await (async () => {
    const [proj] = await tx.select({
      active: sql<number>`count(*) filter (where ${projects.status} in ('planning','active','on_hold'))::int`,
      late: sql<number>`count(*) filter (where ${projects.status} in ('planning','active','on_hold') and ${projects.dueDate} < ${today})::int`,
      doneInPeriod: sql<number>`count(*) filter (where ${projects.completedAt} >= ${since.toISOString()})::int`,
    }).from(projects).where(isNull(projects.deletedAt));
    const byLine = await tx.select({ line: projects.businessLine, n: sql<number>`count(*)::int` }).from(projects)
      .where(and(isNull(projects.deletedAt), inArray(projects.status, ["planning", "active", "on_hold"]))).groupBy(projects.businessLine);
    return { activeProjects: proj.active, lateProjects: proj.late, projectsDoneInPeriod: proj.doneInPeriod, activeByLine: byLine };
  })() : null;

  const taskScope = can(actor, "tasks.view_all") ? undefined : eq(tasks.assigneeId, actor.userId!);
  const [t] = await tx.select({
    open: sql<number>`count(*) filter (where ${tasks.status} in ('todo','doing','review'))::int`,
    overdue: sql<number>`count(*) filter (where ${tasks.status} in ('todo','doing','review') and ${tasks.dueDate} < ${today})::int`,
    dueToday: sql<number>`count(*) filter (where ${tasks.status} in ('todo','doing','review') and ${tasks.dueDate} = ${today})::int`,
    unassigned: sql<number>`count(*) filter (where ${tasks.status} in ('todo','doing','review') and ${tasks.assigneeId} is null)::int`,
    doneInPeriod: sql<number>`count(*) filter (where ${tasks.completedAt} >= ${since.toISOString()})::int`,
  }).from(tasks).where(and(isNull(tasks.deletedAt), taskScope));

  const clients = can(actor, "clients.view") ? await (async () => {
    const [c] = await tx.select({
      active: sql<number>`count(*) filter (where ${companies.status} = 'client')::int`,
      inactive: sql<number>`count(*) filter (where ${companies.status} = 'inactive')::int`,
      strategic: sql<number>`count(*) filter (where ${companies.isStrategic})::int`,
    }).from(companies).where(isNull(companies.deletedAt));
    return c;
  })() : null;

  const [pendingApprovals] = await tx.select({ n: sql<number>`count(*)::int` }).from(approvals).where(eq(approvals.status, "pending"));

  return { period, since: since.toISOString(), commercial, financial, operational, tasks: t, clients, pendingApprovals: pendingApprovals.n, showMoney };
}

/** Lista de ações recomendadas (o que precisa de atenção agora). */
export async function getAttentionItems(tx: Tx, actor: Actor) {
  const items: { kind: string; title: string; detail: string; href: string; severity: "high" | "medium" | "low" }[] = [];
  const today = todayISO();
  if (can(actor, "tasks.view")) {
    const scope = can(actor, "tasks.view_all") ? undefined : eq(tasks.assigneeId, actor.userId!);
    const overdue = await tx.select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate }).from(tasks)
      .where(and(isNull(tasks.deletedAt), inArray(tasks.status, ["todo", "doing", "review"]), lt(tasks.dueDate, today), scope)).orderBy(tasks.dueDate).limit(5);
    overdue.forEach((o) => items.push({ kind: "task_overdue", title: o.title, detail: `Tarefa atrasada desde ${o.dueDate?.split("-").reverse().join("/")}`, href: "/tarefas?escopo=atrasadas", severity: "high" }));
  }
  if (can(actor, "proposals.view")) {
    const cutoff = new Date(Date.now() - 5 * 86400_000);
    const waiting = await tx.select({ id: proposals.id, number: proposals.number, title: proposals.title, companyName: companies.name, sentAt: proposals.sentAt })
      .from(proposals).innerJoin(companies, eq(companies.id, proposals.companyId))
      .where(and(isNull(proposals.deletedAt), eq(proposals.status, "sent"), lte(proposals.sentAt, cutoff))).limit(5);
    waiting.forEach((w) => items.push({ kind: "proposal_no_reply", title: `Proposta #${w.number} — ${w.companyName}`, detail: "Enviada há mais de 5 dias sem retorno", href: `/propostas/${w.id}`, severity: "medium" }));
  }
  if (can(actor, "crm.view")) {
    const due = await tx.select({ id: opportunities.id, title: opportunities.title, nextAction: opportunities.nextAction, companyName: companies.name })
      .from(opportunities).innerJoin(companies, eq(companies.id, opportunities.companyId)).innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
      .where(and(isNull(opportunities.deletedAt), eq(pipelineStages.kind, "open"), lte(opportunities.nextActionDate, today), can(actor, "crm.view_all") ? undefined : eq(opportunities.ownerId, actor.userId!))).limit(5);
    due.forEach((d) => items.push({ kind: "next_action_due", title: `${d.companyName}: ${d.nextAction ?? d.title}`, detail: "Próxima ação comercial para hoje ou atrasada", href: `/comercial/${d.id}`, severity: "medium" }));
    const stale = (await staleOpportunities(tx, actor, 14)).slice(0, 5);
    stale.forEach((s) => items.push({ kind: "stale_opportunity", title: `${s.companyName} — ${s.title}`, detail: `Parada em "${s.stage}" há mais de 14 dias`, href: `/comercial/${s.id}`, severity: "low" }));
  }
  if (can(actor, "approvals.decide") || can(actor, "proposals.approve")) {
    const pend = await tx.select({ id: approvals.id, title: approvals.title }).from(approvals).where(eq(approvals.status, "pending")).limit(5);
    pend.forEach((p) => items.push({ kind: "approval_pending", title: p.title, detail: "Aguardando sua decisão", href: "/aprovacoes", severity: "high" }));
  }
  const order = { high: 0, medium: 1, low: 2 };
  return items.sort((a, b) => order[a.severity] - order[b.severity]);
}
