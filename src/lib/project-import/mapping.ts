import { IMPORT_FIELDS, FIELD_KEYS } from "./fields";
import type { Cell, ColumnMap, FieldKey, SheetData } from "./types";
import { cellText, isDateCell, looksNumeric, norm, parseDate, parseStatus } from "./values";

/** Pontuação do nome da coluna para um campo (0 a 1). */
export function headerScore(header: string, field: FieldKey): number {
  const h = norm(header);
  if (!h) return 0;
  // Regras que desfazem ambiguidades comuns.
  if (field === "activities" && /^(etapa atual|fase atual)$/.test(h)) return 0;
  if (field === "status" && /^etapas\b/.test(h)) return 0;
  let best = 0;
  for (const syn of IMPORT_FIELDS[field].synonyms) {
    if (h === syn) return syn === "nome" || syn === "data" ? 0.6 : 1;
    const words = ` ${h} `;
    if (h.startsWith(syn + " ") || h.endsWith(" " + syn)) best = Math.max(best, syn.length > 3 ? 0.85 : 0.6);
    else if (words.includes(` ${syn} `)) best = Math.max(best, syn.length > 3 ? 0.75 : 0.5);
  }
  return best;
}

function isMostlyText(row: Cell[]): number {
  return row.filter((c) => typeof c === "string" && c.trim() && !parseDate(c) && !looksNumeric(c)).length;
}

/**
 * Linha do cabeçalho: entre as 15 primeiras, a que tem mais textos e mais nomes de coluna conhecidos.
 * Planilhas reais costumam ter título, logo ou linhas em branco antes do cabeçalho.
 */
export function detectHeaderRow(rows: Cell[][]): number {
  let best = { index: 0, score: -1 };
  rows.slice(0, 15).forEach((row, index) => {
    const texts = isMostlyText(row);
    if (texts < 2) return;
    const known = row.filter((c) => typeof c === "string" && FIELD_KEYS.some((f) => headerScore(c, f) >= 0.75)).length;
    const below = rows.slice(index + 1, index + 6).filter((r) => r.some((c) => cellText(c))).length;
    const score = texts + known * 3 + (below > 0 ? 1 : -5);
    if (score > best.score) best = { index, score };
  });
  return best.index;
}

/** Aba com mais linhas de dados e colunas reconhecidas (ignora abas de resumo/vazias). */
export function pickSheet(sheets: SheetData[]): number {
  let best = { index: 0, score: -1 };
  sheets.forEach((s, index) => {
    const h = detectHeaderRow(s.rows);
    const headers = (s.rows[h] ?? []).map((c) => cellText(c));
    const known = headers.filter((x) => FIELD_KEYS.some((f) => headerScore(x, f) >= 0.75)).length;
    const data = s.rows.slice(h + 1).filter((r) => r.filter((c) => cellText(c)).length >= 2).length;
    const score = known * 10 + Math.min(data, 500);
    if (score > best.score) best = { index, score };
  });
  return best.index;
}

export type MappingContext = {
  /** Nomes normalizados de clientes já cadastrados. */
  companyNames: Set<string>;
  /** Nomes (e e-mails) normalizados de usuários ativos. */
  userNames: Set<string>;
};

function contentGuess(values: Cell[], ctx: MappingContext): { field: FieldKey; score: number } | null {
  const filled = values.filter((v) => cellText(v)).slice(0, 60);
  if (filled.length === 0) return null;
  const ratio = (fn: (v: Cell) => boolean) => filled.filter(fn).length / filled.length;
  if (ratio((v) => isDateCell(v) || (typeof v === "string" && !!parseDate(v))) >= 0.7) return { field: "dueDate", score: 0.45 };
  if (ratio((v) => /r\$/i.test(cellText(v))) >= 0.5) return { field: "value", score: 0.6 };
  if (ratio((v) => !!parseStatus(v)?.recognized) >= 0.6) return { field: "status", score: 0.6 };
  if (ctx.userNames.size && ratio((v) => ctx.userNames.has(norm(cellText(v))) || ctx.userNames.has(norm(cellText(v)).split(" ")[0])) >= 0.5) return { field: "owner", score: 0.55 };
  if (ctx.companyNames.size && ratio((v) => ctx.companyNames.has(norm(cellText(v)))) >= 0.4) return { field: "client", score: 0.55 };
  if (ratio((v) => /\n|;|\|/.test(cellText(v))) >= 0.3) return { field: "activities", score: 0.35 };
  const avg = filled.reduce<number>((a, v) => a + cellText(v).length, 0) / filled.length;
  if (avg > 60) return { field: "description", score: 0.35 };
  return null;
}

/**
 * Sugere a correspondência coluna → campo. Primeiro pelo nome da coluna; o que sobrar, pelo conteúdo
 * (datas, valores em R$, palavras de status, nomes de clientes e da equipe já cadastrados).
 * Cada campo simples recebe no máximo uma coluna; campos de texto livre podem juntar várias.
 */
export function suggestMapping(headers: string[], dataRows: Cell[][], ctx: MappingContext): ColumnMap[] {
  const candidates: { column: number; field: FieldKey; score: number; source: "nome" | "conteudo" }[] = [];
  headers.forEach((header, column) => {
    for (const field of FIELD_KEYS) {
      const score = headerScore(header, field);
      if (score >= 0.5) candidates.push({ column, field, score, source: "nome" });
    }
    const values = dataRows.map((r) => r[column] ?? null);
    const guess = contentGuess(values, ctx);
    if (guess) candidates.push({ column, ...guess, source: "conteudo" });
  });
  candidates.sort((a, b) => b.score - a.score || a.column - b.column);

  const result: ColumnMap[] = headers.map((header, column) => ({ column, header, field: null, source: null, confidence: 0 }));
  const usedField = new Set<FieldKey>();
  for (const c of candidates) {
    const slot = result[c.column];
    if (slot.field) continue;
    let field = c.field;
    // Datas reconhecidas pelo conteúdo: a 1ª sem dono vira prazo; se o prazo já tem coluna, vira início.
    if (c.source === "conteudo" && field === "dueDate" && usedField.has("dueDate")) field = "startDate";
    if (!IMPORT_FIELDS[field].multi && usedField.has(field)) continue;
    slot.field = field; slot.source = c.source; slot.confidence = c.score;
    usedField.add(field);
  }

  // Sem coluna de nome: a primeira coluna de texto com valores quase todos diferentes vira o nome.
  if (!usedField.has("name")) {
    const pick = result.find((r) => !r.field && (() => {
      const vals = dataRows.map((row) => cellText(row[r.column] ?? null)).filter(Boolean);
      return vals.length > 0 && new Set(vals.map(norm)).size >= vals.length * 0.8 && vals.every((v) => !parseDate(v) && !looksNumeric(v));
    })());
    if (pick) { pick.field = "name"; pick.source = "conteudo"; pick.confidence = 0.3; }
  }
  return result;
}
