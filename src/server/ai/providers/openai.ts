import { ProviderError, type Block, type ChatRequest, type ChatResponse, type LLMProvider } from "./types";

/** Adaptador para a Chat Completions API da OpenAI (function calling). */
export class OpenAIProvider implements LLMProvider {
  readonly name = "openai";
  constructor(private apiKey: string, private baseUrl = "https://api.openai.com", private fetchImpl: typeof fetch = fetch) {}

  buildBody(req: ChatRequest) {
    const messages: Record<string, unknown>[] = [{ role: "system", content: req.system }];
    for (const m of req.messages) {
      if (m.role === "assistant") {
        const text = m.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
        const calls = m.content.filter((b) => b.type === "tool_use") as Extract<Block, { type: "tool_use" }>[];
        messages.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input) } })) } : {}) });
      } else {
        for (const b of m.content) {
          if (b.type === "tool_result") messages.push({ role: "tool", tool_call_id: b.toolUseId, content: b.content });
        }
        const text = m.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
        if (text) messages.push({ role: "user", content: text });
      }
    }
    return {
      model: req.model, messages, max_completion_tokens: req.maxTokens ?? 4096,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.tools?.length ? { tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } })) } : {}),
    };
  }

  async chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/v1/chat/completions`, {
        method: "POST", signal, headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` }, body: JSON.stringify(this.buildBody(req)),
      });
    } catch (e) {
      throw new ProviderError(`Falha de rede com a OpenAI: ${(e as Error).message}`, this.name, null, true);
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok) throw new ProviderError(`OpenAI ${res.status}: ${json?.error?.message ?? res.statusText}`, this.name, res.status, res.status === 429 || res.status >= 500);
    const msg = json.choices?.[0]?.message ?? {};
    const content: Block[] = [];
    if (msg.content) content.push({ type: "text", text: msg.content });
    for (const c of msg.tool_calls ?? []) {
      let input: Record<string, unknown> = {};
      try { input = JSON.parse(c.function?.arguments ?? "{}"); } catch { input = { _erro: "argumentos JSON inválidos" }; }
      content.push({ type: "tool_use", id: c.id, name: c.function?.name, input });
    }
    const fr = json.choices?.[0]?.finish_reason;
    return {
      provider: this.name, model: json.model ?? req.model, content,
      stopReason: fr === "tool_calls" ? "tool_use" : fr === "stop" ? "end_turn" : fr === "length" ? "max_tokens" : "other",
      usage: {
        inputTokens: (json.usage?.prompt_tokens ?? 0) - (json.usage?.prompt_tokens_details?.cached_tokens ?? 0),
        outputTokens: json.usage?.completion_tokens ?? 0, cacheReadTokens: json.usage?.prompt_tokens_details?.cached_tokens ?? 0, cacheWriteTokens: 0,
      },
    };
  }
}
