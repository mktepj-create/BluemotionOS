import { describe, expect, it, vi, beforeEach } from "vitest";
import { AnthropicProvider } from "@/server/ai/providers/anthropic";
import { OpenAIProvider } from "@/server/ai/providers/openai";
import { encrypt, decrypt } from "@/server/crypto";
import { graphFetch } from "@/server/integrations/microsoft/graph";
import type { ChatRequest } from "@/server/ai/providers/types";

const req: ChatRequest = {
  model: "claude-sonnet-5-5", system: "sys",
  tools: [{ name: "buscar_cliente", description: "d", inputSchema: { type: "object", properties: { termo: { type: "string" } } } }],
  messages: [
    { role: "user", content: [{ type: "text", text: "oi" }] },
    { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "buscar_cliente", input: { termo: "x" } }] },
    { role: "user", content: [{ type: "tool_result", toolUseId: "t1", content: "{}", isError: true }] },
  ],
};

describe("adaptadores de IA (contrato das APIs oficiais, sem chamada real)", () => {
  it("Anthropic: monta corpo com cache, ferramentas e tool_result; interpreta resposta e uso", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect((init.headers as Record<string, string>)["anthropic-version"]).toBe("2023-06-01");
      expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
      expect(body.tools[0].input_schema.properties.termo.type).toBe("string");
      expect(body.messages[2].content[0]).toEqual({ type: "tool_result", tool_use_id: "t1", content: "{}", is_error: true });
      return new Response(JSON.stringify({ model: "claude-sonnet-5-5", stop_reason: "tool_use", content: [{ type: "text", text: "a" }, { type: "tool_use", id: "t2", name: "buscar_cliente", input: { termo: "y" } }], usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 } }), { status: 200 });
    });
    const r = await new AnthropicProvider("k", "https://api.test", fetchMock as never).chat(req);
    expect(r.stopReason).toBe("tool_use");
    expect(r.content[1]).toEqual({ type: "tool_use", id: "t2", name: "buscar_cliente", input: { termo: "y" } });
    expect(r.usage.cacheReadTokens).toBe(100);
  });

  it("Anthropic: 429 é marcado como temporário (permite nova tentativa/fallback)", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { message: "rate" } }), { status: 429 }));
    await expect(new AnthropicProvider("k", "https://api.test", f as never).chat(req)).rejects.toMatchObject({ retryable: true, status: 429 });
  });

  it("OpenAI: converte tool_use/tool_result para function calling", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      expect(b.messages[0]).toEqual({ role: "system", content: "sys" });
      expect(b.messages[2].tool_calls[0].function).toEqual({ name: "buscar_cliente", arguments: '{"termo":"x"}' });
      expect(b.messages[3]).toEqual({ role: "tool", tool_call_id: "t1", content: "{}" });
      return new Response(JSON.stringify({ model: "m", choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "c1", function: { name: "buscar_cliente", arguments: '{"termo":"z"}' } }] } }], usage: { prompt_tokens: 50, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 20 } } }), { status: 200 });
    });
    const r = await new OpenAIProvider("k", "https://api.test", f as never).chat({ ...req, model: "m" });
    expect(r.content[0]).toEqual({ type: "tool_use", id: "c1", name: "buscar_cliente", input: { termo: "z" } });
    expect(r.usage).toEqual({ inputTokens: 30, outputTokens: 3, cacheReadTokens: 20, cacheWriteTokens: 0 });
  });
});

describe("segurança e Microsoft Graph", () => {
  it("criptografia AES-256-GCM detecta adulteração", () => {
    const enc = encrypt("token-secreto");
    expect(enc).not.toContain("token-secreto");
    expect(decrypt(enc)).toBe("token-secreto");
    const parts = enc.split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    expect(() => decrypt(parts.join("."))).toThrow();
  });

  it("Graph: respeita Retry-After em 429 e repete a chamada", async () => {
    let n = 0;
    const f = vi.fn(async () => { n++; return n === 1 ? new Response("{}", { status: 429, headers: { "retry-after": "0" } }) : new Response(JSON.stringify({ value: [1] }), { status: 200 }); });
    const r = await graphFetch<{ value: number[] }>("tok", "/me/messages", { fetchImpl: f as never });
    expect(r.value).toEqual([1]);
    expect(f).toHaveBeenCalledTimes(2);
  });
});
