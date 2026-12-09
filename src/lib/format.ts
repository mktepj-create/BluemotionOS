/** Utilitários de formatação e normalização (seguros para cliente e servidor). */

export function formatBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—";
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Aceita "1.234,56", "1234.56", "R$ 1.234", 1234.5 → centavos inteiros. */
export function parseBRLToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "number") return Math.round(input * 100);
  let s = input.replace(/[^\d,.-]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  // Sem vírgula: ponto seguido de exatamente 3 dígitos é separador de milhar no padrão brasileiro ("30.000").
  else if ((s.match(/\./g) ?? []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function formatDate(d: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }): string {
  if (!d) return "—";
  const date = typeof d === "string" ? (d.length === 10 ? new Date(d + "T12:00:00") : new Date(d)) : d;
  return date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", ...opts });
}

export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function formatPercent(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

/** Data de hoje (AAAA-MM-DD) no fuso de São Paulo. */
export function todayISO(tz = "America/Sao_Paulo"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SUFFIXES = /\b(ltda|me|epp|eireli|s\/?a|sa|limitada|cia|comercio|comércio)\b\.?/g;
/** Normaliza nomes de empresa para detectar duplicidade. */
export function normalizeCompanyName(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(SUFFIXES, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

export function onlyDigits(s: string | null | undefined): string { return (s ?? "").replace(/\D/g, ""); }

/** Validação de CNPJ pelos dígitos verificadores. */
export function isValidCNPJ(input: string): boolean {
  const c = onlyDigits(input);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = w.reduce((acc, wt, i) => acc + Number(c[i]) * wt, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}

export function formatCNPJ(c: string | null | undefined): string {
  const d = onlyDigits(c);
  return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : (c ?? "");
}

export const BUSINESS_LINES: Record<string, string> = {
  marketing: "Marketing", audiovisual: "Audiovisual", eventos: "Eventos", midia: "Mídia", tecnologia: "Tecnologia", outros: "Outros",
};
export const PROPOSAL_STATUS: Record<string, string> = {
  draft: "Rascunho", pending_approval: "Aguardando aprovação", approved: "Aprovada internamente", sent: "Enviada ao cliente",
  accepted: "Aceita", rejected: "Recusada", expired: "Expirada", cancelled: "Cancelada",
};
export const PROJECT_STATUS: Record<string, string> = { planning: "Planejamento", active: "Em andamento", on_hold: "Pausado", done: "Concluído", cancelled: "Cancelado" };
export const TASK_STATUS: Record<string, string> = { todo: "A fazer", doing: "Fazendo", review: "Revisão", done: "Concluída", cancelled: "Cancelada" };
export const TASK_PRIORITY: Record<string, string> = { low: "Baixa", medium: "Média", high: "Alta", urgent: "Urgente" };
export const COMPANY_STATUS: Record<string, string> = { lead: "Lead", client: "Cliente", inactive: "Inativo", lost: "Perdido" };
export const ACTIVITY_TYPES: Record<string, string> = {
  note: "Anotação", call: "Ligação", meeting: "Reunião", email: "E-mail", whatsapp: "WhatsApp", visit: "Visita",
  stage_change: "Mudança de etapa", proposal: "Proposta", system: "Sistema",
};

/** Campos datetime-local chegam sem fuso; a operação é em São Paulo (UTC−3, sem horário de verão desde 2019). */
export function withSaoPauloOffset(v: unknown) {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? `${v}:00-03:00` : v;
}

export const PROPOSAL_TONE: Record<string, "neutral" | "motion" | "pending" | "done" | "rec"> = { draft: "neutral", pending_approval: "pending", approved: "motion", sent: "motion", accepted: "done", rejected: "rec", expired: "neutral", cancelled: "neutral" };
