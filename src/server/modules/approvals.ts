import { and, desc, eq, inArray } from "drizzle-orm";
import type { Tx } from "../db/client";
import { approvalPolicies, approvals, users } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import type { Permission } from "../auth/permissions";
import { NotFoundError } from "../errors";

export const DEFAULT_POLICIES: { actionType: string; description: string; approverPermission: Permission; requiresApproval: boolean }[] = [
  { actionType: "proposal.approve", description: "Aprovação interna de proposta antes do envio ao cliente", approverPermission: "proposals.approve", requiresApproval: true },
  { actionType: "email.send", description: "Envio de e-mail externo pelo sistema (Outlook)", approverPermission: "email.send", requiresApproval: true },
  { actionType: "agent.sensitive_action", description: "Ação sensível preparada por agente de IA (Jarvis)", approverPermission: "jarvis.authorize_agents", requiresApproval: true },
  { actionType: "record.delete", description: "Exclusão de registros solicitada por IA ou automação", approverPermission: "approvals.decide", requiresApproval: true },
  { actionType: "calendar.create_external", description: "Convite de agenda com participantes externos", approverPermission: "approvals.decide", requiresApproval: true },
];

export type ApprovalRequest = {
  actionType: string;
  entityType?: string | null;
  entityId?: string | null;
  title: string;
  summary?: string | null;
  payload?: Record<string, unknown>;
  consequences?: string | null;
  costCents?: number | null;
  recipients?: string[] | null;
  preparedByAgent?: string | null;
  idempotencyKey?: string | null;
};

export async function getPolicy(tx: Tx, actionType: string) {
  const [p] = await tx.select().from(approvalPolicies).where(eq(approvalPolicies.actionType, actionType));
  if (p) return p;
  // Sem política cadastrada: por segurança, exige aprovação de quem pode decidir aprovações.
  return { actionType, description: actionType, requiresApproval: true, approverPermission: "approvals.decide", autoApproveBelowCents: null, updatedAt: new Date() };
}

/** Diz se a ação precisa de aprovação conforme a política e o valor envolvido. */
export async function needsApproval(tx: Tx, actionType: string, costCents?: number | null) {
  const p = await getPolicy(tx, actionType);
  if (!p.requiresApproval) return false;
  if (p.autoApproveBelowCents !== null && costCents !== null && costCents !== undefined && costCents < p.autoApproveBelowCents) return false;
  return true;
}

export async function requestApproval(tx: Tx, actor: Actor, req: ApprovalRequest) {
  if (req.idempotencyKey) {
    const [existing] = await tx.select().from(approvals).where(eq(approvals.idempotencyKey, req.idempotencyKey));
    if (existing) return existing;
  }
  const [row] = await tx.insert(approvals).values({
    actionType: req.actionType, entityType: req.entityType ?? null, entityId: req.entityId ?? null, title: req.title,
    summary: req.summary ?? null, payload: req.payload ?? {}, consequences: req.consequences ?? null, costCents: req.costCents ?? null,
    recipients: req.recipients ?? null, requestedBy: actor.userId, preparedByAgent: req.preparedByAgent ?? actor.agentKey ?? null,
    idempotencyKey: req.idempotencyKey ?? null,
  }).returning();
  await audit(tx, actor, "approval.request", { entityType: "approval", entityId: row.id, after: row });
  return row;
}

export async function listApprovals(tx: Tx, actor: Actor, opts: { status?: "pending" | "history" } = {}) {
  assertCan(actor, "approvals.view");
  const statusFilter = opts.status === "history" ? inArray(approvals.status, ["approved", "rejected", "executed", "failed", "cancelled"]) : eq(approvals.status, "pending");
  const rows = await tx.select({ a: approvals, requesterName: users.name }).from(approvals).leftJoin(users, eq(users.id, approvals.requestedBy))
    .where(statusFilter).orderBy(desc(approvals.createdAt)).limit(100);
  // Quem não pode decidir vê apenas as próprias solicitações.
  const canDecideAny = can(actor, "approvals.decide") || can(actor, "proposals.approve") || can(actor, "jarvis.authorize_agents");
  return rows.filter((r) => canDecideAny || r.a.requestedBy === actor.userId).map((r) => ({ ...r.a, requesterName: r.requesterName }));
}

export async function getApproval(tx: Tx, id: string) {
  const [row] = await tx.select().from(approvals).where(eq(approvals.id, id));
  if (!row) throw new NotFoundError("Aprovação não encontrada");
  return row;
}

export async function cancelApproval(tx: Tx, actor: Actor, id: string) {
  const a = await getApproval(tx, id);
  if (a.status !== "pending") return a;
  if (a.requestedBy !== actor.userId) assertCan(actor, "approvals.decide");
  const [row] = await tx.update(approvals).set({ status: "cancelled", decidedBy: actor.userId, decidedAt: new Date() }).where(and(eq(approvals.id, id), eq(approvals.status, "pending"))).returning();
  await audit(tx, actor, "approval.cancel", { entityType: "approval", entityId: id });
  return row ?? a;
}
