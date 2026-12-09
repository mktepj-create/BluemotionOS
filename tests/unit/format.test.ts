import { describe, expect, it } from "vitest";
import { isValidCNPJ, normalizeCompanyName, parseBRLToCents, formatBRL } from "@/lib/format";
import { computeTotals } from "@/server/modules/proposals";
import { costUsdMicros } from "@/server/ai/pricing";

describe("formatação e normalização", () => {
  it("valida CNPJ pelos dígitos verificadores", () => {
    expect(isValidCNPJ("11.222.333/0001-81")).toBe(true);
    expect(isValidCNPJ("11.222.333/0001-82")).toBe(false);
    expect(isValidCNPJ("00000000000000")).toBe(false);
  });
  it("converte valores em reais para centavos sem erro de ponto flutuante", () => {
    expect(parseBRLToCents("R$ 1.234,56")).toBe(123456);
    expect(parseBRLToCents("1234.5")).toBe(123450);
    expect(parseBRLToCents("30.000")).toBe(3000000);
    expect(parseBRLToCents(0.1 + 0.2)).toBe(30);
    expect(formatBRL(123456)).toMatch(/1\.234,56/);
  });
  it("normaliza nomes para detectar duplicidade", () => {
    expect(normalizeCompanyName("Posto Jaraguá LTDA.")).toBe(normalizeCompanyName("posto jaragua"));
    expect(normalizeCompanyName("Café & Cia ME")).toBe("cafe");
  });
});

describe("cálculo de propostas", () => {
  it("calcula total, custo e margem e sinaliza custo incompleto", () => {
    const t = computeTotals([
      { quantity: "2", unitPriceCents: 500000, unitCostCents: 200000, discountCents: 0 },
      { quantity: "1.5", unitPriceCents: 100000, unitCostCents: 60000, discountCents: 10000 },
    ], 20000);
    expect(t.subtotalCents).toBe(1000000 + 150000 - 10000);
    expect(t.totalCents).toBe(1140000 - 20000);
    expect(t.costCents).toBe(400000 + 90000);
    expect(t.marginCents).toBe(1120000 - 490000);
    expect(t.marginPct).toBeCloseTo(56.25, 2);
    const partial = computeTotals([{ quantity: 1, unitPriceCents: 1000, unitCostCents: null, discountCents: 0 }], 0);
    expect(partial.costIsComplete).toBe(false);
    expect(partial.marginCents).toBeNull();
  });
});

describe("custos de IA", () => {
  it("calcula custo pela tabela oficial e retorna null para modelo sem preço", () => {
    // Sonnet 5.5: US$2/MTok entrada, US$10/MTok saída
    expect(costUsdMicros("claude-sonnet-5-5", { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(3_000_000);
    // Haiku 5.5 muda de faixa acima de 100 mil tokens de prompt
    expect(costUsdMicros("claude-haiku-5-5", { inputTokens: 50_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(5_000);
    expect(costUsdMicros("claude-haiku-5-5", { inputTokens: 200_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(100_000);
    expect(costUsdMicros("modelo-desconhecido", { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull();
  });
});
