import { describe, expect, it } from "vitest";
import {
  businessLineFromHistory, identifyDataset, isRealizedBilling, partnerCode, projectStatusFromHistory, receiptStatusCode, toCents, toMonthDate,
} from "@/lib/history/datasets";

describe("Histórico financeiro — leitura dos arquivos", () => {
  it("reconhece cada arquivo pelos cabeçalhos, não pelo nome", () => {
    expect(identifyDataset(["id_projeto", "nome_projeto", "cliente", "valor_total_fechado", "tipo_contrato", "x"])).toBe("projetos");
    expect(identifyDataset(["id_lancamento", "id_projeto", "competencia", "tipo_lancamento", "status_recebimento", "valor_faturado"])).toBe("faturamentos");
    expect(identifyDataset(["competencia", "mes", "socio", "tipo_registro", "descricao", "valor"])).toBe("socios");
    expect(identifyDataset(["id", "gravidade", "categoria", "descricao", "status_conferencia"])).toBe("inconsistencias");
    expect(identifyDataset(["nome", "valor"])).toBeNull();
  });

  it("converte valores em centavos sem perder precisão e sem inventar valores", () => {
    expect(toCents("1395.45")).toBe(139545);
    expect(toCents("-251.92")).toBe(-25192);
    expect(toCents("55644.50")).toBe(5564450);
    expect(toCents("1.234,56")).toBe(123456);
    expect(toCents("10,5")).toBe(1050);
    expect(toCents("")).toBeNull();
    expect(toCents("sem nf")).toBeNull();
    expect(toMonthDate("2026-07")).toBe("2026-07-01");
    expect(toMonthDate("jul/26")).toBeNull();
  });

  it("separa faturamento realizado de previsão, orçamento e recebimento", () => {
    expect(receiptStatusCode("Recebido")).toBe("recebido");
    expect(receiptStatusCode("Sem informação")).toBe("sem_informacao");
    expect(receiptStatusCode("Previsto — sem NF registrada")).toBe("previsto");
    expect(receiptStatusCode("Sem valor lançado (referência de NF)")).toBe("sem_valor");
    expect(isRealizedBilling({ kind: "faturamento", receiptStatus: "sem_informacao", amountCents: 100 })).toBe(true);
    expect(isRealizedBilling({ kind: "faturamento", receiptStatus: "previsto", amountCents: 100 })).toBe(false);
    expect(isRealizedBilling({ kind: "orcamento", receiptStatus: "orcamento", amountCents: 100 })).toBe(false);
    expect(isRealizedBilling({ kind: "faturamento", receiptStatus: "sem_valor", amountCents: null })).toBe(false);
  });

  it("mapeia sócios, situação e frente de negócio", () => {
    expect(partnerCode("Agnaldo")).toBe("agnaldo");
    expect(partnerCode("Cristiano")).toBe("cristiano");
    expect(partnerCode("Não identificado (coluna LIQUIDO)")).toBe("nao_identificado");
    expect(projectStatusFromHistory("Ativo — recorrente (dez/2026 previsto)")).toBe("active");
    expect(projectStatusFromHistory("Concluído — recebido")).toBe("done");
    expect(projectStatusFromHistory("Estornado ao cliente")).toBe("cancelled");
    expect(projectStatusFromHistory("Sem valor lançado")).toBe("on_hold");
    expect(businessLineFromHistory("Anúncio em painel", "Parcelado")).toBe("midia");
    expect(businessLineFromHistory("Locação de totem/painel", "Evento/ação")).toBe("eventos");
    expect(businessLineFromHistory("Contrato recorrente (serviço não especificado)", "Recorrente mensal")).toBe("outros");
  });
});
