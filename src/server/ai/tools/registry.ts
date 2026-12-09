import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, type Tx } from "../../db/client";
import { aiToolExecutions } from "../../db/schema";
import { can, type Actor } from "../../auth/rbac";
import type { Permission } from "../../auth/permissions";
import { errorMessage } from "../../errors";
import { requestApproval, needsApproval } from "../../modules/approvals";
import { logger } from "../../logger";
import type { ToolSpec } from "../providers/types";

export type ToolContext = { tx: Tx; actor: Actor; conversationId: string | null };

/**
 * read: apenas consulta · write: altera dados internos (registrado e auditado)
 * sensitive: ação com efeito externo ou irreversível — sempre passa pela central de aprovações
 */
export type ToolRisk = "read" | "write" | "sensitive";

export type ToolDef<S extends z.ZodType = z.ZodType> = {
  name: string;
  version: string;
  domain: string;
  description: string;
  permissions: Permission[];
  risk: ToolRisk;
  approvalAction?: string;
  input: S;
  /** Texto curto usado no título da aprovação. */
  describe?: (input: z.infer<S>) => string;
  run: (ctx: ToolContext, input: z.infer<S>) => Promise<unknown>;
};

export function defineTool<S extends z.ZodType>(def: ToolDef<S>): ToolDef<S> { return def; }

export type ToolResult = {
  ok: boolean;
  status: "success" | "error" | "denied" | "pending_approval" | "invalid";
  data?: unknown;
  error?: string;
  approvalId?: string;
  executionId?: string;
};

const registry = new Map<string, ToolDef>();
export function registerTools(defs: ToolDef[]) { for (const d of defs) registry.set(d.name, d as ToolDef); }
export function getTool(name: string) { return registry.get(name); }
export function allTools() { return [...registry.values()]; }

/** Ferramentas que o usuário pode efetivamente usar — o modelo nem enxerga as demais. */
export function toolsForActor(actor: Actor, allowList?: readonly string[]): ToolDef[] {
  return allTools().filter((t) => (!allowList || allowList.includes(t.name)) && t.permissions.every((p) => can(actor, p)));
}

export function toSpec(t: ToolDef): ToolSpec {
  const schema = z.toJSONSchema(t.input, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete schema.$schema;
  const risk = t.risk === "sensitive" ? " [Ação sensível: será enviada para aprovação humana antes de executar.]" : t.risk === "write" ? " [Altera dados do sistema.]" : "";
  return { name: t.name, description: t.description + risk, inputSchema: schema };
}

type ExecOpts = {
  actor: Actor;
  toolName: string;
  rawInput: unknown;
  conversationId?: string | null;
  /** id do tool_use do modelo — base da idempotência. */
  callId?: string | null;
  allowList?: readonly string[];
  /** true somente quando chamado pela central de aprovações após decisão humana. */
  approved?: boolean;
};

/**
 * Execução controlada de ferramentas: autorização → validação → idempotência → aprovação → execução
 * em transação → registro. Nunca lança exceção para o orquestrador; devolve resultado estruturado.
 */
export async function executeTool(o: ExecOpts): Promise<ToolResult> {
  const db = getDb();
  const tool = registry.get(o.toolName);
  const agentKey = o.actor.agentKey ?? "jarvis";
  const started = Date.now();
  const log = async (status: ToolResult["status"], output: unknown, error: string | null, extra: { approvalId?: string; idempotencyKey?: string | null; input?: unknown } = {}) => {
    try {
      const [row] = await db.insert(aiToolExecutions).values({
        conversationId: o.conversationId ?? null, userId: o.actor.userId, agentKey, toolName: o.toolName, toolVersion: tool?.version ?? "?",
        input: (extra.input ?? o.rawInput ?? null) as never, output: (output ?? null) as never, status, error,
        idempotencyKey: extra.idempotencyKey ?? null, approvalId: extra.approvalId ?? null, durationMs: Date.now() - started,
      }).returning({ id: aiToolExecutions.id });
      return row.id;
    } catch (e) {
      logger.error({ err: (e as Error).message, tool: o.toolName }, "falha ao registrar execução de ferramenta");
      return undefined;
    }
  };

  if (!tool) return { ok: false, status: "invalid", error: `Ferramenta "${o.toolName}" não existe`, executionId: await log("invalid", null, "ferramenta inexistente") };
  if (o.allowList && !o.allowList.includes(tool.name)) {
    return { ok: false, status: "denied", error: `O agente ${agentKey} não está autorizado a usar ${tool.name}`, executionId: await log("denied", null, "fora da lista do agente") };
  }
  const missing = tool.permissions.filter((p) => !can(o.actor, p));
  if (missing.length) {
    return { ok: false, status: "denied", error: `O usuário não tem permissão para esta ação (${missing.join(", ")})`, executionId: await log("denied", null, `sem permissão: ${missing.join(",")}`) };
  }
  const parsed = tool.input.safeParse(o.rawInput ?? {});
  if (!parsed.success) {
    const msg = errorMessage(parsed.error);
    return { ok: false, status: "invalid", error: `Parâmetros inválidos: ${msg}`, executionId: await log("invalid", null, msg) };
  }
  const input = parsed.data;

  const idemKey = tool.risk !== "read" && o.callId ? `${o.conversationId ?? "sem-conversa"}:${o.callId}${o.approved ? ":aprovado" : ""}` : null;
  if (idemKey) {
    const [prev] = await db.select().from(aiToolExecutions).where(eq(aiToolExecutions.idempotencyKey, idemKey));
    if (prev) return { ok: prev.status === "success", status: prev.status, data: prev.output, error: prev.error ?? undefined, approvalId: prev.approvalId ?? undefined, executionId: prev.id };
  }

  if (tool.risk === "sensitive" && !o.approved) {
    const actionType = tool.approvalAction ?? "agent.sensitive_action";
    if (await needsApproval(db, actionType)) {
      const approval = await db.transaction((tx) => requestApproval(tx, o.actor, {
        actionType, title: tool.describe ? tool.describe(input) : `Executar ${tool.name}`,
        summary: `Preparado por ${agentKey} a pedido de ${o.actor.name}.`,
        payload: { toolName: tool.name, toolVersion: tool.version, input, conversationId: o.conversationId ?? null, requestedByUserId: o.actor.userId, agentKey },
        consequences: "A ação só será executada após aprovação.", preparedByAgent: agentKey, idempotencyKey: idemKey ? `approval:${idemKey}` : null,
        recipients: Array.isArray((input as { to?: unknown }).to) ? ((input as { to: string[] }).to) : null,
      }));
      const data = { aprovacaoId: approval.id, mensagem: "Ação preparada e enviada para aprovação. Nada foi executado ainda." };
      return { ok: true, status: "pending_approval", data, approvalId: approval.id, executionId: await log("pending_approval", data, null, { approvalId: approval.id, idempotencyKey: idemKey, input }) };
    }
  }

  try {
    const data = await db.transaction((tx) => tool.run({ tx, actor: o.actor, conversationId: o.conversationId ?? null }, input));
    return { ok: true, status: "success", data, executionId: await log("success", data, null, { idempotencyKey: idemKey, input }) };
  } catch (e) {
    const msg = errorMessage(e);
    if (!(e && typeof e === "object" && "status" in e)) logger.error({ err: e, tool: tool.name }, "erro inesperado em ferramenta");
    return { ok: false, status: "error", error: msg, executionId: await log("error", null, msg, { idempotencyKey: idemKey, input }) };
  }
}
