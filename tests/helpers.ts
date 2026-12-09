import { getDb } from "@/server/db/client";
import { createUser } from "@/server/modules/users";
import { actorForUser, type Actor } from "@/server/auth/rbac";
import { randomToken } from "@/server/crypto";
import type { ChatRequest, ChatResponse, LLMProvider, Block } from "@/server/ai/providers/types";

export const uid = () => randomToken(6).replace(/[^a-zA-Z0-9]/g, "x");

export async function makeUser(roleKey: string, opts: { name?: string; dept?: string; password?: string } = {}): Promise<Actor> {
  const db = getDb();
  const tag = uid();
  const { user } = await createUser(db, null, { name: opts.name ?? `Teste ${roleKey} ${tag}`, email: `${roleKey}.${tag}@teste.bluemotion.local`, roleKey, departmentSlug: opts.dept ?? null, password: opts.password ?? "SenhaForte123" });
  return actorForUser(db, user.id);
}

/** Provedor roteirizado para testar o orquestrador sem chamar um modelo real (o modelo real exige chave). */
export class ScriptedProvider implements LLMProvider {
  readonly name = "roteirizado";
  requests: ChatRequest[] = [];
  constructor(private script: ((req: ChatRequest, i: number) => Block[])[]) {}
  async chat(req: ChatRequest): Promise<ChatResponse> {
    const i = this.requests.length;
    this.requests.push(JSON.parse(JSON.stringify(req)));
    const fn = this.script[i];
    if (!fn) throw new Error(`Roteiro sem passo ${i}`);
    const content = fn(req, i);
    return { provider: this.name, model: req.model, content, stopReason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 } };
  }
}

export const text = (t: string): Block => ({ type: "text", text: t });
export const call = (id: string, name: string, input: Record<string, unknown>): Block => ({ type: "tool_use", id, name, input });
/** Extrai os dados de um tool_result do último pedido enviado ao modelo. */
export function lastToolResult(req: ChatRequest, idx = 0): any {
  const last = req.messages[req.messages.length - 1];
  const blocks = last.content.filter((b) => b.type === "tool_result") as { content: string }[];
  const raw = blocks[idx].content.replace(/^<dados_do_sistema[^>]*>\n/, "").replace(/\n<\/dados_do_sistema>$/, "");
  return JSON.parse(raw);
}
