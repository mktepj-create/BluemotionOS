import { ProviderError, type Block, type ChatRequest, type ChatResponse, type LLMProvider } from "./types";

/** Adaptador para a Messages API da Anthropic (Claude), com cache de prompt no system e nas ferramentas. */
export class AnthropicProvider implements LLMProvider {
  readonly name = "anthropic";
  constructor(private apiKey: string, private baseUrl = "https://api.anthropic.com", private fetchImpl: typeof fetch = fetch) {}

  buildBody(req: ChatRequest) {
    const tools = (req.tools ?? []).map((t, i, arr) => ({
      name: t.name, description: t.description, input_schema: t.inputSchema,
      ...(i === arr.length - 1 ? { cache_control: { type: "ephemeral" } } : {}),
    }));
    return {
      model: req.model,
      max_tokens: req.maxTokens ?? 4096,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
      messages: req.messages.map((m) => ({
        role: m.role,
        content: m.content.map((b) => {
          if (b.type === "text") return { type: "text", text: b.text };
          if (b.type === "tool_use") return { type: "tool_use", id: b.id, name: b.name, input: b.input };
          return { type: "tool_result", tool_use_id: b.toolUseId, content: b.content, ...(b.isError ? { is_error: true } : {}) };
        }),
      })),
      ...(tools.length ? { tools } : {}),
    };
  }

  async chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/v1/messages`, {
        method: "POST", signal,
        headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(this.buildBody(req)),
      });
    } catch (e) {
      throw new ProviderError(`Falha de rede com a Anthropic: ${(e as Error).message}`, this.name, null, true);
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok) {
      const msg = json?.error?.message ?? res.statusText;
      throw new ProviderError(`Anthropic ${res.status}: ${msg}`, this.name, res.status, res.status === 429 || res.status >= 500);
    }
    const content: Block[] = (json.content ?? []).flatMap((b: any): Block[] => {
      if (b.type === "text") return [{ type: "text", text: b.text }];
      if (b.type === "tool_use") return [{ type: "tool_use", id: b.id, name: b.name, input: b.input ?? {} }];
      return [];
    });
    const sr = json.stop_reason;
    return {
      provider: this.name, model: json.model ?? req.model, content,
      stopReason: sr === "tool_use" ? "tool_use" : sr === "end_turn" || sr === "stop_sequence" ? "end_turn" : sr === "max_tokens" ? "max_tokens" : "other",
      usage: {
        inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0,
        cacheReadTokens: json.usage?.cache_read_input_tokens ?? 0, cacheWriteTokens: json.usage?.cache_creation_input_tokens ?? 0,
      },
    };
  }
}
