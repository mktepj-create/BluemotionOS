import { and, eq } from "drizzle-orm";
import type { Tx } from "../db/client";
import { approvals } from "../db/schema";
import { can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ConflictError, ForbiddenError } from "../errors";
import { getApproval, getPolicy } from "./approvals";
import { applyProposalApprovalDecision } from "./proposals";
import { notify } from "./notifications";
import type { Permission } from "../auth/permissions";

/**
 * Executores por tipo de ação. Recebem o ator que DECIDIU e executam a ação aprovada.
 * Novos tipos (pagamentos, compras, publicações) devem ser registrados aqui.
 */
type Executor = (tx: Tx, decider: Actor, approval: typeof approvals.$inferSelect, approved: boolean, note: string | null) => Promise<unknown>;

const executors: Record<string, Executor> = {
  "proposal.approve": async (tx, decider, a, approved, note) => applyProposalApprovalDecision(tx, decider, a.entityId!, approved, note),
};

/** Permite que outros módulos (Jarvis, integrações) registrem executores sem criar dependência circular. */
export function registerApprovalExecutor(actionType: string, fn: Executor) { executors[actionType] = fn; }

/** Decide uma aprovação. Tudo em uma transação: se a execução falhar, nada fica marcado como aprovado. */
export async function decideApproval(db: Tx, actor: Actor, id: string, decision: "approve" | "reject", note?: string | null) {
  return db.transaction((tx) => decideInTx(tx, actor, id, decision, note));
}

async function decideInTx(tx: Tx, actor: Actor, id: string, decision: "approve" | "reject", note?: string | null) {
  const a = await getApproval(tx, id);
  if (a.status !== "pending") throw new ConflictError("Esta solicitação já foi decidida");
  const policy = await getPolicy(tx, a.actionType);
  if (!can(actor, policy.approverPermission as Permission)) throw new ForbiddenError(`Somente quem tem a permissão "${policy.approverPermission}" pode decidir`);
  const approved = decision === "approve";
  // Trava otimista: só uma decisão vence mesmo com cliques simultâneos.
  const [locked] = await tx.update(approvals).set({ status: approved ? "approved" : "rejected", decidedBy: actor.userId, decidedAt: new Date(), decisionNote: note ?? null })
    .where(and(eq(approvals.id, id), eq(approvals.status, "pending"))).returning();
  if (!locked) throw new ConflictError("Esta solicitação já foi decidida");
  await audit(tx, actor, approved ? "approval.approved" : "approval.rejected", { entityType: "approval", entityId: id, metadata: { actionType: a.actionType, note } });

  const exec = executors[a.actionType] as Executor | undefined;
  const hasExecutor = exec !== undefined;
  let result: unknown = null;
  if (exec) {
    result = await exec(tx, actor, a, approved, note ?? null);
    if (approved) await tx.update(approvals).set({ status: "executed", executedAt: new Date(), result: (result ?? null) as never }).where(eq(approvals.id, id));
  }
  if (a.requestedBy && a.requestedBy !== actor.userId) {
    await notify(tx, {
      userId: a.requestedBy, kind: approved ? "approval_approved" : "approval_rejected",
      title: `${approved ? "Aprovado" : "Rejeitado"}: ${a.title}`, body: note ?? null, link: "/aprovacoes",
      entityType: "approval", entityId: id, dedupeKey: `approval-decided:${id}`,
    });
  }
  return { ...locked, status: hasExecutor && approved ? "executed" : locked.status, result };
}
