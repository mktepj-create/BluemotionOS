"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, type ActionState } from "@/server/web/action";
import { requireId } from "@/server/modules/companies";
import { cancelApproval } from "@/server/modules/approvals";
import { decideApproval } from "@/server/modules/approvals-decide";
import { ensureToolsRegistered } from "@/server/ai/tools";

/** Aprova ou rejeita. A execução da ação aprovada acontece na mesma transação (ver approvals-decide.ts). */
export async function decideAction(id: string, decision: "approve" | "reject", note?: string): Promise<ActionState> {
  return runAction(async (actor) => {
    ensureToolsRegistered(); // registra executores de ações preparadas pelo Jarvis (e-mail, agenda…)
    const r = await decideApproval(getDb(), actor, requireId(id, "aprovação"), decision, note?.trim() || null);
    revalidatePath("/", "layout");
    return { ok: true, message: r.status === "executed" ? "Aprovado e executado." : decision === "approve" ? "Aprovado." : "Rejeitado." };
  });
}

export async function cancelApprovalAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => cancelApproval(tx, actor, requireId(id, "aprovação")));
    revalidatePath("/", "layout");
  });
}
