import { parseBRLToCents } from "@/lib/format";
import type { BusinessLine, Cell, ProjectStatus } from "./types";

/** minúsculas, sem acento, só letras/números separados por um espaço. */
export function norm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function validDate(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? iso(y, m, d) : null;
}

export function isDateCell(c: Cell): c is { d: string } {
  return typeof c === "object" && c !== null && "d" in c;
}

/** Texto de uma célula, como a pessoa veria na planilha. */
export function cellText(c: Cell): string {
  if (c === null || c === undefined) return "";
  if (isDateCell(c)) { const [y, m, d] = c.d.split("-"); return `${d}/${m}/${y}`; }
  if (typeof c === "number") return Number.isInteger(c) ? String(c) : String(c).replace(".", ",");
  if (typeof c === "boolean") return c ? "Sim" : "Não";
  return String(c).replace(/\s+$/g, "").trim();
}

const MONTHS: Record<string, number> = {
  jan: 1, janeiro: 1, fev: 2, fevereiro: 2, mar: 3, marco: 3, abr: 4, abril: 4, mai: 5, maio: 5, jun: 6, junho: 6,
  jul: 7, julho: 7, ago: 8, agosto: 8, set: 9, setembro: 9, out: 10, outubro: 10, nov: 11, novembro: 11, dez: 12, dezembro: 12,
};

/**
 * Data no padrão brasileiro → "AAAA-MM-DD". Aceita datas do Excel, 15/03/2026, 15/03/26, 15-03-2026,
 * 2026-03-15, "15 de março de 2026", "15/mar/2026" e o número de série do Excel.
 */
export function parseDate(c: Cell): string | null {
  if (c === null || c === undefined || c === "") return null;
  if (isDateCell(c)) return c.d;
  if (typeof c === "number") {
    // Número de série do Excel (dias desde 30/12/1899), só na faixa de datas plausíveis.
    if (c > 32874 && c < 73051) { const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
    return null;
  }
  const s = String(c).trim().toLowerCase();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ t].*)?$/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return validDate(y, +m[2], +m[1]); }
  const n = norm(s);
  m = n.match(/^(\d{1,2}) (?:de )?([a-z]+)\.? (?:de )?(\d{2}|\d{4})$/);
  if (m && MONTHS[m[2]]) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return validDate(y, MONTHS[m[2]], +m[1]); }
  return null;
}

/** Célula que é só um número ou valor em reais (e não um texto que contém números, como "Evento 15 anos"). */
export function looksNumeric(c: Cell): boolean {
  if (typeof c === "number") return true;
  return typeof c === "string" && /^\s*(r\$)?\s*-?[\d.,]+\s*(mil|k)?\s*$/i.test(c) && /\d/.test(c);
}

/** Valor em reais → centavos. Aceita "R$ 12.500,00", "12500", "12,5 mil", "12k", números do Excel. */
export function parseMoney(c: Cell): number | null {
  if (c === null || c === undefined || c === "" || isDateCell(c) || typeof c === "boolean") return null;
  if (typeof c === "number") return Number.isFinite(c) ? Math.round(c * 100) : null;
  const s = String(c).trim().toLowerCase();
  if (!/\d/.test(s)) return null;
  const mult = /\d\s*(mil|k)\b/.test(s) ? 1000 : /\d\s*(mi|milh[oõ]es|milhao|milhão)\b/.test(s) ? 1_000_000 : 1;
  const base = parseBRLToCents(mult > 1 ? s.replace(/(mil|k|milh[oõ]es|milhao|milhão|mi)\b/g, "") : s);
  return base === null ? null : Math.round(base * mult);
}

/** Status escrito livremente na planilha → status do sistema. */
const STATUS_WORDS: [ProjectStatus, string[]][] = [
  ["cancelled", ["cancelado", "cancelada", "cancelamento", "perdido", "desistiu", "desistencia", "abortado", "nao aprovado", "reprovado"]],
  ["done", ["concluido", "concluida", "finalizado", "finalizada", "entregue", "pronto", "pronta", "feito", "encerrado", "encerrada", "completo", "100%", "ok"]],
  ["on_hold", ["pausado", "pausada", "parado", "parada", "suspenso", "suspensa", "em espera", "aguardando", "stand by", "standby", "congelado", "bloqueado", "travado"]],
  ["planning", ["planejamento", "a iniciar", "nao iniciado", "nao iniciada", "novo", "nova", "briefing", "pre producao", "previsto", "agendado", "agendada", "orcamento aprovado", "a fazer", "backlog", "proposta aprovada", "negociacao", "em negociacao", "fechado", "contratado"]],
  ["active", ["em andamento", "andamento", "ativo", "ativa", "em producao", "producao", "execucao", "em execucao", "fazendo", "iniciado", "iniciada", "em edicao", "edicao", "gravacao", "captacao", "pos producao", "em aprovacao", "aprovacao", "revisao", "em revisao", "atrasado", "atrasada", "em atraso", "rodando", "montagem", "operacao", "veiculando", "no ar", "aprovado", "aprovada", "em curso", "doing"]],
];

export function parseStatus(c: Cell): { status: ProjectStatus; recognized: boolean } | null {
  const raw = cellText(c);
  if (!raw) return null;
  const n = norm(raw);
  const pct = n.match(/^(\d{1,3})\s*%$/) ?? (typeof c === "number" && c >= 0 && c <= 1 ? [String(c), String(Math.round(c * 100))] : null);
  if (pct) { const p = +pct[1]; return { status: p >= 100 ? "done" : p <= 0 ? "planning" : "active", recognized: true }; }
  for (const [status, words] of STATUS_WORDS) {
    if (words.some((w) => n === w || n.startsWith(w + " ") || n.endsWith(" " + w) || n.includes(" " + w + " ") || (w.includes(" ") && n.includes(w)))) return { status, recognized: true };
  }
  return { status: "active", recognized: false };
}

const LINE_WORDS: [BusinessLine, string[]][] = [
  ["eventos", ["evento", "eventos", "ativacao", "stand", "montagem", "feira", "festa", "show", "credenciamento", "inauguracao", "congresso", "palco", "convencao", "lancamento presencial"]],
  ["audiovisual", ["audiovisual", "video", "videos", "filmagem", "gravacao", "captacao", "edicao", "reels", "fotografia", "foto", "fotos", "drone", "documentario", "cobertura", "making of", "podcast"]],
  ["midia", ["midia", "painel", "paineis", "led", "outdoor", "indoor", "busdoor", "plano de midia", "veiculacao", "dooh", "empena"]],
  ["tecnologia", ["tecnologia", "site", "landing", "landing page", "app", "aplicativo", "sistema", "totem", "software", "plataforma", "automacao", "desenvolvimento", "dev", "ecommerce"]],
  ["marketing", ["marketing", "redes sociais", "social media", "social", "conteudo", "trafego", "trafego pago", "campanha", "branding", "google meu negocio", "gmn", "posts", "instagram", "identidade visual", "marca", "seo", "estrategia", "planejamento estrategico"]],
];

/** Área do projeto a partir de um texto (coluna "tipo", nome ou descrição). */
export function inferBusinessLine(text: string | null | undefined): BusinessLine | null {
  if (!text) return null;
  const n = ` ${norm(text)} `;
  let best: { line: BusinessLine; hits: number } | null = null;
  for (const [line, words] of LINE_WORDS) {
    const hits = words.filter((w) => n.includes(` ${w} `)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { line, hits };
  }
  return best?.line ?? null;
}

const DONE_MARK = /^(\[x\]|\[ok\]|✓|✔|☑|✅)\s*|\s*(\((ok|feito|feita|concluido|concluida|pronto)\)|✓|✔|✅)$/i;
const BULLET = /^\s*(?:[-–•*·▪►]|\d{1,2}[.)]|\[ \]|☐)\s*/;

/** Lista de itens numa célula (quebra de linha, ";" ou "|") → itens, marcando os que já estão feitos. */
export function splitItems(c: Cell): { title: string; done: boolean }[] {
  const raw = cellText(c);
  if (!raw) return [];
  return raw.split(/\r?\n|;|\|/)
    .map((part) => {
      let t = part.trim().replace(BULLET, "").trim();
      const done = DONE_MARK.test(t);
      t = t.replace(DONE_MARK, "").replace(BULLET, "").trim();
      return { title: t.slice(0, 300), done };
    })
    .filter((x) => x.title.length >= 2)
    .slice(0, 50);
}
