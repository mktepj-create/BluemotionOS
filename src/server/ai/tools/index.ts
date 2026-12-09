import { registerTools, executeTool, allTools } from "./registry";
import { coreTools } from "./core";
import { microsoftTools } from "./microsoft";
import { registerApprovalExecutor } from "../../modules/approvals-decide";
import { actorForUser, asAgent } from "../../auth/rbac";
import { AppError } from "../../errors";

let ready = false;

/** Registra as ferramentas e os executores de aprovação das ações sensíveis (idempotente). */
export function ensureToolsRegistered() {
  if (ready) return;
  registerTools([...coreTools, ...microsoftTools] as never);
  // Ação sensível aprovada: executa em nome de QUEM SOLICITOU (com as permissões dele), registrando quem aprovou.
  const runApproved = async (tx: Parameters<Parameters<typeof registerApprovalExecutor>[1]>[0], decider: { userId: string | null }, a: { id: string; payload: unknown }, approved: boolean) => {
    if (!approved) return { executado: false };
    const p = a.payload as { toolName: string; input: unknown; conversationId: string | null; requestedByUserId: string; agentKey: string };
    const requester = asAgent(await actorForUser(tx, p.requestedByUserId), p.agentKey ?? "jarvis");
    const r = await executeTool({ actor: requester, toolName: p.toolName, rawInput: p.input, conversationId: p.conversationId, approved: true, callId: `aprovacao-${a.id}` });
    if (!r.ok) throw new AppError(`A ação aprovada falhou ao executar: ${r.error}`, "execution_failed", 502);
    return r.data;
  };
  for (const t of ["agent.sensitive_action", "email.send", "calendar.create_external"]) registerApprovalExecutor(t, runApproved as never);
  ready = true;
}

export { allTools };
