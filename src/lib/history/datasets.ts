/**
 * Formato dos arquivos do histórico financeiro da Bluemotion (CSV UTF-8, separador ";", ponto decimal).
 * Cada arquivo é reconhecido pelos cabeçalhos — o nome do arquivo não importa.
 * Funções puras: usadas pela importação (servidor) e pelos testes.
 */

export type DatasetKey =
  | "projetos" | "faturamentos" | "custos" | "tabelas_custo" | "despesas" | "socios" | "inconsistencias"
  | "resumo_mensal" | "clientes" | "conferencia_totais" | "aba_teste" | "folha" | "equipamentos" | "fluxo_caixa" | "pautas";

export const DATASETS: Record<DatasetKey, { label: string; required: boolean; headers: string[] }> = {
  projetos: { label: "Projetos", required: true, headers: ["id_projeto", "nome_projeto", "cliente", "valor_total_fechado", "tipo_contrato"] },
  faturamentos: { label: "Faturamentos", required: true, headers: ["id_lancamento", "id_projeto", "competencia", "tipo_lancamento", "status_recebimento", "valor_faturado"] },
  custos: { label: "Custos dos projetos", required: false, headers: ["id_item", "id_tabela", "titulo_tabela", "tipo_item", "considerado_no_custo_do_lancamento"] },
  tabelas_custo: { label: "Resumo das tabelas de custo", required: false, headers: ["id_tabela", "titulo", "receita_tabela", "resultado_tabela"] },
  despesas: { label: "Despesas e ajustes", required: false, headers: ["id_ajuste", "competencia", "descricao_original", "valor_despesa"] },
  socios: { label: "Sócios", required: false, headers: ["competencia", "socio", "tipo_registro", "valor"] },
  inconsistencias: { label: "Inconsistências", required: false, headers: ["id", "gravidade", "categoria", "descricao", "status_conferencia"] },
  resumo_mensal: { label: "Resumo mensal", required: false, headers: ["competencia", "faturamento", "lucro_bruto_projetos"] },
  clientes: { label: "Clientes", required: false, headers: ["id_cliente", "cliente", "nomes_na_planilha"] },
  conferencia_totais: { label: "Conferência dos totais", required: false, headers: ["competencia", "coluna", "total_planilha", "soma_das_linhas"] },
  aba_teste: { label: "Aba 'teste' (rascunho)", required: false, headers: ["consta_na_aba_vendas"] },
  folha: { label: "Folha de salários", required: false, headers: ["competencia", "item", "aliquota_inss"] },
  equipamentos: { label: "Equipamentos (referência)", required: false, headers: ["equipamento", "custo_aquisicao"] },
  fluxo_caixa: { label: "Fluxo de caixa EPJ", required: false, headers: ["aba", "data_coluna", "conta", "valor"] },
  pautas: { label: "Pautas de reunião", required: false, headers: ["item", "tema", "detalhes"] },
};

/** Identifica o arquivo pelo conjunto de cabeçalhos (o mais específico vence). */
export function identifyDataset(headers: string[]): DatasetKey | null {
  const set = new Set(headers.map((h) => h.trim()));
  let best: DatasetKey | null = null;
  let bestLen = 0;
  for (const [key, spec] of Object.entries(DATASETS) as [DatasetKey, (typeof DATASETS)[DatasetKey]][]) {
    if (spec.headers.every((h) => set.has(h)) && spec.headers.length > bestLen) { best = key; bestLen = spec.headers.length; }
  }
  return best;
}

/** Valor monetário do CSV ("1395.45", "-251.92", "") → centavos inteiros ou null. Aceita vírgula decimal. */
export function toCents(v: string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** "2026-07" → "2026-07-01"; "2026-07-15" → mantém. Retorna null se inválido. */
export function toMonthDate(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}

export function toDate(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export const RECEIPT_STATUS = {
  recebido: "Recebido",
  a_receber: "A receber",
  nao_recebido: "Não recebido",
  sem_informacao: "Sem confirmação",
  previsto: "Previsto (sem NF)",
  orcamento: "Orçamento em análise",
  sem_valor: "Sem valor lançado",
  sem_pagamento: "Sem pagamento no mês",
} as const;
export type ReceiptStatus = keyof typeof RECEIPT_STATUS;

/** Status de recebimento do CSV → código interno. */
export function receiptStatusCode(label: string): ReceiptStatus {
  const s = label.trim().toLowerCase();
  if (s === "recebido") return "recebido";
  if (s === "a receber") return "a_receber";
  if (s === "não recebido") return "nao_recebido";
  if (s.startsWith("previsto")) return "previsto";
  if (s.startsWith("orçamento")) return "orcamento";
  if (s.startsWith("sem valor")) return "sem_valor";
  if (s.startsWith("sem pagamento")) return "sem_pagamento";
  return "sem_informacao";
}

/** Entra no faturamento realizado: lançamento (não orçamento), com valor e com NF (não "previsto"). */
export function isRealizedBilling(b: { kind: string; receiptStatus: string; amountCents: number | null }) {
  return b.kind === "faturamento" && b.receiptStatus !== "previsto" && b.receiptStatus !== "orcamento" && !!b.amountCents;
}

export function partnerCode(label: string): "agnaldo" | "cristiano" | "nao_identificado" {
  const s = label.trim().toLowerCase();
  if (s.startsWith("agnaldo")) return "agnaldo";
  if (s.startsWith("cristiano")) return "cristiano";
  return "nao_identificado";
}

export const PARTNER_LABEL = { agnaldo: "Agnaldo", cristiano: "Cristiano", nao_identificado: "Coluna LÍQUIDO (não identificada)" } as const;

export function issueSeverityRank(s: string) { return s === "Alta" ? 0 : s === "Média" ? 1 : 2; }

/** Situação do projeto no histórico → status do projeto no sistema. */
export function projectStatusFromHistory(label: string): "planning" | "active" | "on_hold" | "done" | "cancelled" {
  const s = label.toLowerCase();
  if (s.startsWith("ativo")) return "active";
  if (s.startsWith("previsto")) return "planning";
  if (s.startsWith("sem valor")) return "on_hold";
  if (s.startsWith("estornado")) return "cancelled";
  return "done";
}

/** Categoria do histórico → frente de negócio do sistema. */
export function businessLineFromHistory(category: string, contractType: string): "marketing" | "audiovisual" | "eventos" | "midia" | "tecnologia" | "outros" {
  const c = category.toLowerCase();
  if (/an[uú]ncio|painel de led/.test(c)) return "midia";
  if (contractType === "Evento/ação" || /evento|totem|painel|feira|locaç/.test(c)) return "eventos";
  return "outros";
}

export function monthLabel(iso: string) {
  const [y, m] = iso.split("-");
  return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(m) - 1]}/${y}`;
}
