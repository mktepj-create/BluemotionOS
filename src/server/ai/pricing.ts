import type { Usage } from "./providers/types";

/**
 * Preços em USD por milhão de tokens.
 * Fonte: https://platform.claude.com/docs/en/about-claude/pricing (consultado em 09/12/2026).
 * Preços de outros provedores NÃO são presumidos: configure em AI_PRICE_OVERRIDES.
 */
type Price = { input: number; output: number; cacheWrite?: number; cacheRead?: number };
type Tiered = { threshold: number; low: Price; high: Price };

const TABLE: Record<string, Price | Tiered> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheWrite: 10, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": {
    threshold: 100_000,
    low: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
    high: { input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 },
  },
};

function overrides(): Record<string, Price> {
  try { return process.env.AI_PRICE_OVERRIDES ? JSON.parse(process.env.AI_PRICE_OVERRIDES) : {}; } catch { return {}; }
}

export function priceFor(model: string, promptTokens: number): Price | null {
  const o = overrides()[model];
  if (o) return o;
  const key = Object.keys(TABLE).find((k) => model === k || model.startsWith(k + "-"));
  if (!key) return null;
  const p = TABLE[key];
  return "threshold" in p ? (promptTokens > p.threshold ? p.high : p.low) : p;
}

/** Custo em micro-dólares, ou null se o preço do modelo for desconhecido. */
export function costUsdMicros(model: string, u: Usage): number | null {
  const prompt = u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens;
  const p = priceFor(model, prompt);
  if (!p) return null;
  const usd = (u.inputTokens * p.input + u.outputTokens * p.output + u.cacheWriteTokens * (p.cacheWrite ?? p.input) + u.cacheReadTokens * (p.cacheRead ?? p.input)) / 1_000_000;
  return Math.round(usd * 1_000_000);
}
