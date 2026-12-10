import { normalizeCompanyName } from "@/lib/format";
import { IMPORT_FIELDS, REQUIRED_FIELDS } from "./fields";
import type { Cell, ColumnMap, FieldKey, Issue, PreviewRow, RowEdits, TaskDraft } from "./types";
import { cellText, inferBusinessLine, norm, parseDate, parseMoney, parseStatus, splitItems } from "./values";

export type PreviewContext = {
  companies: { id: string; name: string; normalizedName: string }[];
  users: { id: string; name: string; email: string }[];
  projects: { id: string; number: number; name: string; companyId: string }[];
  canFinancial: boolean;
  canCreateClients: boolean;
};

export type Table = { headers: string[]; headerIndex: number; rows: Cell[][] };

export type PreviewSummary = {
  total: number; ready: number; withErrors: number; duplicates: number; excluded: number;
  newClients: number; tasks: number;
};

export type Preview = {
  rows: PreviewRow[];
  summary: PreviewSummary;
  /** Avisos gerais (campos obrigatórios sem coluna, valores sem permissão…). */
  notes: { level: "error" | "warning"; message: string }[];
};

/** Linhas a partir do cabeçalho, com o número real da linha na planilha. Pula vazias e de totais. */
export function tableFrom(rows: Cell[][], headerIndex: number): Table {
  const headerRow = rows[headerIndex] ?? [];
  const width = Math.max(headerRow.length, ...rows.slice(headerIndex + 1, headerIndex + 200).map((r) => r.length), 0);
  const headers = Array.from({ length: width }, (_, i) => cellText(headerRow[i] ?? null) || `Coluna ${i + 1}`);
  return { headers, headerIndex, rows };
}

const tokens = (s: string) => new Set(normalizeCompanyName(s).split(" ").filter((t) => t.length > 1));
function similarity(a: string, b: string) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  const inter = [...A].filter((t) => B.has(t)).length;
  return inter / Math.min(A.size, B.size);
}

function matchUser(ctx: PreviewContext, text: string) {
  const n = norm(text);
  if (!n) return null;
  const exact = ctx.users.find((u) => norm(u.name) === n || norm(u.email) === n || norm(u.email.split("@")[0]) === n);
  if (exact) return exact;
  const parts = n.split(" ");
  const byTokens = ctx.users.filter((u) => { const un = norm(u.name).split(" "); return parts.every((p) => un.includes(p)); });
  return byTokens.length === 1 ? byTokens[0] : null;
}

/** Monta a pré-visualização: cada linha vira um projeto, com problemas, duplicados e cliente identificado. */
export function buildPreview(table: Table, mapping: ColumnMap[], edits: RowEdits, ctx: PreviewContext): Preview {
  const notes: Preview["notes"] = [];
  for (const f of REQUIRED_FIELDS) {
    if (!mapping.some((m) => m.field === f)) notes.push({ level: "error", message: `Nenhuma coluna foi ligada ao campo obrigatório "${IMPORT_FIELDS[f].label}". Escolha a coluna correspondente abaixo ou preencha linha a linha.` });
  }
  const hasValueCol = mapping.some((m) => m.field === "value");
  if (hasValueCol && !ctx.canFinancial) notes.push({ level: "warning", message: "Você não tem permissão para valores financeiros de projetos: a coluna de valor será ignorada." });

  const cols = (f: FieldKey) => mapping.filter((m) => m.field === f);
  const companiesByNorm = new Map(ctx.companies.map((c) => [c.normalizedName, c]));
  const seen = new Map<string, number>();
  const rows: PreviewRow[] = [];

  for (let i = table.headerIndex + 1; i < table.rows.length; i++) {
    const r = table.rows[i] ?? [];
    const texts = r.map((c) => cellText(c ?? null));
    if (!texts.some(Boolean)) continue;
    const first = norm(texts.find(Boolean) ?? "");
    if (/^(total|totais|subtotal|soma|somatorio)\b/.test(first)) continue;

    const rowNumber = i + 1;
    const e = edits[String(rowNumber)] ?? {};
    const issues: Issue[] = [];
    const one = (f: FieldKey): Cell => { const m = cols(f)[0]; return m ? (r[m.column] ?? null) : null; };
    const joined = (f: FieldKey): string | null => {
      const parts = cols(f).map((m) => ({ h: m.header, t: cellText(r[m.column] ?? null) })).filter((x) => x.t);
      if (!parts.length) return null;
      return parts.length === 1 ? parts[0].t : parts.map((x) => `${x.h}: ${x.t}`).join("\n");
    };

    const name = (e.name ?? cellText(one("name"))).trim();
    if (!name) issues.push({ level: "error", field: "name", message: "Falta o nome do projeto" });
    else if (name.length < 3) issues.push({ level: "error", field: "name", message: "Nome do projeto muito curto (mínimo 3 letras)" });

    // Cliente: escolha manual > mesmo nome já cadastrado > cliente novo (avisando se há parecido).
    const clientName = (e.client ?? cellText(one("client"))).trim();
    let client: PreviewRow["client"] = null;
    if (e.clientChoice?.startsWith("existing:")) {
      const c = ctx.companies.find((x) => x.id === e.clientChoice!.slice(9));
      if (c) client = { mode: "existing", companyId: c.id, companyName: c.name };
    }
    if (!client && clientName) {
      const exact = e.clientChoice === "new" ? undefined : companiesByNorm.get(normalizeCompanyName(clientName));
      if (exact) client = { mode: "existing", companyId: exact.id, companyName: exact.name };
      else {
        const similar = ctx.companies.map((c) => ({ c, s: similarity(clientName, c.name) })).filter((x) => x.s >= 0.6).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => ({ id: x.c.id, name: x.c.name }));
        client = { mode: "new", similar };
        if (!ctx.canCreateClients) issues.push({ level: "error", field: "client", message: "Cliente não cadastrado e você não tem permissão para cadastrar clientes: escolha um cliente existente" });
        else if (similar.length && e.clientChoice !== "new") issues.push({ level: "warning", field: "client", message: `Parecido com cliente já cadastrado: ${similar.map((s) => s.name).join(", ")}. Confira se é o mesmo.` });
      }
    }
    if (!client) issues.push({ level: "error", field: "client", message: "Falta o cliente" });

    const ownerName = cellText(one("owner")) || null;
    let ownerId: string | null = null;
    if (e.ownerId !== undefined) ownerId = ctx.users.some((u) => u.id === e.ownerId) ? e.ownerId : null;
    else if (ownerName) {
      const u = matchUser(ctx, ownerName);
      if (u) ownerId = u.id;
      else issues.push({ level: "warning", field: "owner", message: `Responsável "${ownerName}" não encontrado na equipe: o projeto fica com quem importar (o nome é mantido na descrição)` });
    }

    const dateOf = (f: "startDate" | "dueDate") => {
      const edited = e[f];
      if (edited !== undefined) return edited || null;
      const raw = one(f);
      const d = parseDate(raw);
      if (!d && cellText(raw)) issues.push({ level: "warning", field: f, message: `${IMPORT_FIELDS[f].label} "${cellText(raw)}" não reconhecida: ficará em branco` });
      return d;
    };
    const startDate = dateOf("startDate");
    const dueDate = dateOf("dueDate");
    if (startDate && dueDate && dueDate < startDate) issues.push({ level: "error", field: "dueDate", message: "O prazo de entrega está antes da data de início" });

    const statusCell = one("status");
    const parsed = parseStatus(statusCell);
    const statusRaw = cellText(statusCell) || null;
    const status = e.status ?? parsed?.status ?? "active";
    if (!e.status && parsed && !parsed.recognized) issues.push({ level: "warning", field: "status", message: `Status "${statusRaw}" não reconhecido: ficará "Em andamento"` });

    const description = joined("description");
    const businessLine = e.businessLine ?? inferBusinessLine(joined("businessLine")) ?? inferBusinessLine(`${name} ${description ?? ""}`) ?? "outros";

    let valueCents: number | null = null;
    if (ctx.canFinancial) {
      if (e.value !== undefined) valueCents = e.value.trim() ? parseMoney(e.value) : null;
      else valueCents = parseMoney(one("value"));
      const rawValue = e.value ?? cellText(one("value"));
      if (rawValue && valueCents === null) issues.push({ level: "warning", field: "value", message: `Valor "${rawValue}" não reconhecido: ficará em branco` });
    }

    const tasks: TaskDraft[] = [
      ...cols("activities").flatMap((m) => splitItems(r[m.column] ?? null).map((t) => ({ ...t, kind: "etapa" as const }))),
      ...cols("pending").flatMap((m) => splitItems(r[m.column] ?? null).map((t) => ({ ...t, kind: "pendencia" as const }))),
    ];

    // Duplicados: o mesmo projeto já cadastrado para o mesmo cliente, ou repetido na própria planilha.
    let duplicateOf: PreviewRow["duplicateOf"] = null;
    const key = `${norm(name)}|${client?.mode === "existing" ? client.companyId : normalizeCompanyName(clientName)}`;
    if (name && client?.mode === "existing") {
      const p = ctx.projects.find((x) => x.companyId === client.companyId && norm(x.name) === norm(name));
      if (p) duplicateOf = { kind: "existente", projectId: p.id, number: p.number, name: p.name };
    }
    if (!duplicateOf && name && seen.has(key)) duplicateOf = { kind: "planilha", rowNumber: seen.get(key)! };
    if (name && !seen.has(key)) seen.set(key, rowNumber);
    const duplicateAction = e.duplicate ?? "skip";
    if (duplicateOf) {
      issues.push({ level: "warning", field: "row", message: duplicateOf.kind === "existente"
        ? `Já existe o projeto #${duplicateOf.number} "${duplicateOf.name}" para este cliente — ${duplicateAction === "skip" ? "será pulado (nada é alterado)" : "será criado outro projeto"}`
        : `Repete a linha ${duplicateOf.rowNumber} da planilha — ${duplicateAction === "skip" ? "será pulada" : "será criado outro projeto"}` });
    }

    const original: Record<string, string> = {};
    table.headers.forEach((h, c) => { const t = texts[c]; if (t) original[h] = t; });

    const include = e.include ?? true;
    const ready = include && !issues.some((x) => x.level === "error") && !(duplicateOf && duplicateAction === "skip");
    rows.push({
      rowNumber, include, name, clientName, client, ownerName, ownerId, description, startDate, dueDate, status, statusRaw,
      businessLine, valueCents, tasks, suppliers: joined("suppliers"), notes: joined("notes"),
      duplicateOf, duplicateAction, issues, original, ready,
    });
  }

  const newClients = new Set(rows.filter((r) => r.ready && r.client?.mode === "new").map((r) => normalizeCompanyName(r.clientName)));
  return {
    rows, notes,
    summary: {
      total: rows.length,
      ready: rows.filter((r) => r.ready).length,
      withErrors: rows.filter((r) => r.include && r.issues.some((x) => x.level === "error")).length,
      duplicates: rows.filter((r) => r.duplicateOf).length,
      excluded: rows.filter((r) => !r.include).length,
      newClients: newClients.size,
      tasks: rows.filter((r) => r.ready).reduce((a, r) => a + r.tasks.length, 0),
    },
  };
}

/** Descrição final do projeto: escopo + informações da planilha sem campo próprio no cadastro. */
export function composeDescription(row: PreviewRow, fileName: string): string | null {
  const parts: string[] = [];
  if (row.description) parts.push(row.description);
  if (row.suppliers) parts.push(`Fornecedores envolvidos:\n${row.suppliers}`);
  if (row.notes) parts.push(`Observações:\n${row.notes}`);
  if (row.ownerName && !row.ownerId) parts.push(`Responsável na planilha: ${row.ownerName}`);
  if (row.statusRaw && parseStatus(row.statusRaw)?.recognized === false) parts.push(`Status na planilha: ${row.statusRaw}`);
  parts.push(`Importado da planilha "${fileName}", linha ${row.rowNumber}.`);
  const text = parts.join("\n\n");
  return text.length > 5000 ? `${text.slice(0, 4990)}…` : text;
}
