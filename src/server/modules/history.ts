/**
 * Histórico financeiro realizado da Bluemotion (set/2025 em diante), importado dos CSVs gerados
 * a partir da planilha de vendas. Guarda projetos, faturamentos, custos, despesas, sócios e as
 * inconsistências encontradas, sempre com a origem (aba e linha) de cada valor.
 *
 * Regras:
 * - Realizado (estas tabelas) nunca se mistura com o "valor contratado" previsto dos projetos.
 * - Faturamento ≠ recebimento: o status de recebimento vem da planilha e nada é presumido.
 * - Valores dos sócios exigem a permissão finance.view_partners.
 * - Nada é corrigido para "fechar" contas: divergências ficam em history_issues para conferência.
 */
import { createHash } from "node:crypto";
import Papa from "papaparse";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../db/client";
import {
  activities, companies, historyAdjustments, historyBillings, historyCostItems, historyImports, historyIssues,
  historyPartnerEntries, historyReferenceRows, opportunities, projectHistory, projects, proposals, users,
} from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { decodeText } from "../imports/read-file";
import { createCompany, findDuplicateCompany } from "./companies";
import { createProject } from "./projects";
import {
  DATASETS, identifyDataset, isRealizedBilling, partnerCode, receiptStatusCode, toCents, toDate, toMonthDate,
  projectStatusFromHistory, businessLineFromHistory, type DatasetKey,
} from "@/lib/history/datasets";

export const HISTORY_LIMITS = { maxFiles: 20, maxBytesPerFile: 5 * 1024 * 1024, maxRows: 20000 };

type Row = Record<string, string>;
export type HistoryFile = { name: string; bytes: Uint8Array };
export type ParsedBundle = {
  datasets: Partial<Record<DatasetKey, Row[]>>;
  files: { name: string; dataset: DatasetKey | null; rows: number }[];
  hash: string;
};

// ---------------------------------------------------------------------------
// Leitura dos arquivos
// ---------------------------------------------------------------------------
export function parseHistoryFiles(files: HistoryFile[]): ParsedBundle {
  if (!files.length) throw new ValidationError("Envie os arquivos CSV do histórico.");
  if (files.length > HISTORY_LIMITS.maxFiles) throw new ValidationError(`Envie no máximo ${HISTORY_LIMITS.maxFiles} arquivos.`);
  const datasets: ParsedBundle["datasets"] = {};
  const meta: ParsedBundle["files"] = [];
  const hash = createHash("sha256");
  let total = 0;
  for (const f of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!/\.(csv|txt)$/i.test(f.name)) throw new ValidationError(`"${f.name}" não é um arquivo CSV.`);
    if (f.bytes.byteLength > HISTORY_LIMITS.maxBytesPerFile) throw new ValidationError(`"${f.name}" passa de 5 MB.`);
    const { text } = decodeText(f.bytes);
    const parsed = Papa.parse<Row>(text, { header: true, delimiter: ";", skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
    const headers = parsed.meta.fields ?? [];
    const dataset = identifyDataset(headers);
    const rows = parsed.data.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" ? v.trim() : ""])));
    total += rows.length;
    if (total > HISTORY_LIMITS.maxRows) throw new ValidationError("Os arquivos somam linhas demais para uma carga.");
    meta.push({ name: f.name, dataset, rows: rows.length });
    if (!dataset) continue;
    if (datasets[dataset]) throw new ValidationError(`Há dois arquivos de "${DATASETS[dataset].label}". Envie só um de cada.`);
    datasets[dataset] = rows;
    hash.update(dataset).update(f.bytes);
  }
  for (const [k, spec] of Object.entries(DATASETS) as [DatasetKey, (typeof DATASETS)[DatasetKey]][]) {
    if (spec.required && !datasets[k]) throw new ValidationError(`Falta o arquivo de ${spec.label.toLowerCase()} (ex.: bluemotion_${k}.csv).`);
  }
  validateBundle(datasets);
  return { datasets, files: meta, hash: hash.digest("hex") };
}

/** Conferências estruturais antes de gravar qualquer coisa. */
function validateBundle(d: ParsedBundle["datasets"]) {
  const problems: string[] = [];
  const codes = new Set<string>();
  for (const p of d.projetos ?? []) {
    if (!/^[A-Z]{2,4}-\d{3,}$/.test(p.id_projeto)) problems.push(`Projeto com código inválido: "${p.id_projeto}"`);
    if (codes.has(p.id_projeto)) problems.push(`Projeto repetido: ${p.id_projeto}`);
    codes.add(p.id_projeto);
    if (!p.cliente) problems.push(`${p.id_projeto}: cliente vazio`);
  }
  const billingCodes = new Set<string>();
  for (const b of d.faturamentos ?? []) {
    if (!codes.has(b.id_projeto)) problems.push(`${b.id_lancamento}: projeto ${b.id_projeto} não está no arquivo de projetos`);
    if (!toMonthDate(b.competencia)) problems.push(`${b.id_lancamento}: competência inválida "${b.competencia}"`);
    if (billingCodes.has(b.id_lancamento)) problems.push(`Lançamento repetido: ${b.id_lancamento}`);
    billingCodes.add(b.id_lancamento);
    for (const k of ["valor_faturado", "descontos_custos", "valor_agnaldo", "valor_cristiano", "valor_coluna_H_liquido"]) {
      if (b[k] && toCents(b[k]) === null) problems.push(`${b.id_lancamento}: valor inválido em ${k} ("${b[k]}")`);
    }
  }
  for (const a of d.despesas ?? []) if (!toMonthDate(a.competencia)) problems.push(`${a.id_ajuste}: competência inválida`);
  if (problems.length) throw new ValidationError(`Os arquivos têm ${problems.length} problema(s): ${problems.slice(0, 5).join("; ")}${problems.length > 5 ? "…" : ""}`, { problems });
}

// ---------------------------------------------------------------------------
// Importação e desfazer
// ---------------------------------------------------------------------------
function assertHistoryEditor(actor: Actor) {
  assertCan(actor, "finance.edit");
  assertCan(actor, "projects.import");
  assertCan(actor, "projects.edit");
  assertCan(actor, "clients.create");
}

const t = (v: string | undefined, max = 5000) => (v && v.trim() ? v.trim().slice(0, max) : null);
const yes = (v: string | undefined) => (v ?? "").trim().toUpperCase() === "S";

export type HistoryImportResult = {
  id: string; projects: number; billings: number; costItems: number; adjustments: number; partnerEntries: number;
  issues: number; referenceRows: number; companiesCreated: number; companiesReused: number;
};

export async function importHistory(db: Tx, actor: Actor, label: string, bundle: ParsedBundle): Promise<HistoryImportResult> {
  assertHistoryEditor(actor);
  const d = bundle.datasets;
  return db.transaction(async (tx) => {
    const [same] = await tx.select({ id: historyImports.id }).from(historyImports)
      .where(and(eq(historyImports.bundleHash, bundle.hash), eq(historyImports.status, "completed")));
    if (same) throw new ConflictError("Este mesmo histórico já foi importado. Para carregar de novo, desfaça a importação anterior.", { existingId: same.id });
    const codes = (d.projetos ?? []).map((p) => p.id_projeto);
    const taken = await tx.select({ code: projects.legacyCode }).from(projects).where(and(inArray(projects.legacyCode, codes), isNull(projects.deletedAt)));
    if (taken.length) throw new ConflictError(`Já existem projetos com estes códigos: ${taken.map((x) => x.code).slice(0, 8).join(", ")}. Desfaça a importação anterior antes.`);

    const [imp] = await tx.insert(historyImports).values({
      label: label.slice(0, 200), bundleHash: bundle.hash, files: bundle.files, counts: {}, createdBy: actor.userId!,
    }).returning();

    // Clientes: reaproveita cadastros equivalentes (nome normalizado) e cria os que faltam.
    const companyIds = new Map<string, string>();
    const createdCompanies: string[] = [];
    let reused = 0;
    for (const name of [...new Set((d.projetos ?? []).map((p) => p.cliente))]) {
      const dup = await findDuplicateCompany(tx, name);
      if (dup) { companyIds.set(name, dup.id); reused++; continue; }
      const c = await createCompany(tx, actor, {
        name, status: "client", source: "Histórico financeiro (planilha de vendas)",
        notes: `Cadastrado pela importação do histórico "${label}".`,
      }, "import");
      companyIds.set(name, c.id); createdCompanies.push(c.id);
    }

    // Projetos
    const projectIds = new Map<string, string>();
    for (const p of d.projetos ?? []) {
      const status = projectStatusFromHistory(p.status ?? "");
      const startDate = toDate(p.data_inicio);
      const dueDate = toDate(p.data_conclusao);
      const row = await createProject(tx, actor, {
        name: p.nome_projeto.slice(0, 200), companyId: companyIds.get(p.cliente)!,
        businessLine: businessLineFromHistory(p.categoria_projeto ?? "", p.tipo_contrato ?? ""),
        status, description: t(p.descricao), startDate, dueDate: dueDate && startDate && dueDate < startDate ? null : dueDate,
      }, "import");
      await tx.update(projects).set({
        legacyCode: p.id_projeto, contractedValueCents: toCents(p.valor_total_fechado),
        completedAt: status === "done" && dueDate ? new Date(`${dueDate}T12:00:00-03:00`) : row.completedAt,
      }).where(eq(projects.id, row.id));
      await tx.insert(projectHistory).values({
        projectId: row.id, importId: imp.id, legacyCode: p.id_projeto, category: t(p.categoria_projeto), contractType: t(p.tipo_contrato),
        historyStatus: t(p.status), invoiceNumbers: t(p.notas_fiscais), suppliers: t(p.fornecedores_envolvidos),
        datesCriterion: t(p.criterio_datas), notes: t(p.observacoes, 20000), source: t(p.origem_informacao), original: p,
      });
      projectIds.set(p.id_projeto, row.id);
    }

    const chunks = async <T>(rows: T[], fn: (part: T[]) => Promise<unknown>) => { for (let i = 0; i < rows.length; i += 200) await fn(rows.slice(i, i + 200)); };

    const billings = (d.faturamentos ?? []).map((b) => ({
      importId: imp.id, code: b.id_lancamento, projectId: projectIds.get(b.id_projeto) ?? null, projectCode: b.id_projeto,
      competence: toMonthDate(b.competencia)!, kind: b.tipo_lancamento === "orcamento" ? "orcamento" : "faturamento",
      invoiceNumber: t(b.nota_fiscal, 200), installment: t(b.parcela, 20), clientOriginal: t(b.cliente_original, 300),
      dueDate: toDate(b.vencimento), dueDateText: t(b.vencimento_original, 200), paidOn: toDate(b.data_pagamento),
      receiptStatus: b.tipo_lancamento === "orcamento" ? "orcamento" : receiptStatusCode(b.status_recebimento ?? ""),
      receiptStatusOriginal: t(b.status_original, 300),
      amountCents: toCents(b.valor_faturado), deductionsCents: toCents(b.descontos_custos), grossProfitCents: toCents(b.lucro_bruto),
      agnaldoCents: toCents(b.valor_agnaldo), cristianoCents: toCents(b.valor_cristiano), columnHCents: toCents(b.valor_coluna_H_liquido),
      columnHLabel: t(b.rotulo_coluna_H, 40),
      formulas: { valor: b.formula_valor || null, agnaldo: b.formula_agnaldo || null, descontos: b.formula_descontos || null, colunaH: b.formula_coluna_H || null },
      notes: t(b.observacoes), source: t(b.origem, 300),
    }));
    await chunks(billings, (part) => tx.insert(historyBillings).values(part));

    const costItems = (d.custos ?? []).map((c) => {
      const pcodes = (c.id_projeto ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      return {
        importId: imp.id, code: c.id_item, tableCode: c.id_tabela, tableTitle: c.titulo_tabela,
        projectId: pcodes.length === 1 ? projectIds.get(pcodes[0]) ?? null : null, projectCodes: pcodes.join(",") || null,
        billingCodes: t(c.linhas_lancamento), competence: toMonthDate(c.competencia) ?? "1900-01-01", itemType: c.tipo_item, item: t(c.item, 500),
        costCategory: t(c.categoria_custo, 100), amountCents: toCents(c.valor), valueText: t(c.valor_texto, 300),
        supplier: t(c.fornecedor_identificado, 300), paidByPartner: yes(c.pago_por_agnaldo), originalNote: t(c.nota_original, 2000),
        countedInBilling: yes(c.considerado_no_custo_do_lancamento), formula: t(c.formula, 500), source: t(c.origem, 200),
      };
    });
    await chunks(costItems, (part) => tx.insert(historyCostItems).values(part));

    const adjustments = (d.despesas ?? []).map((a) => ({
      importId: imp.id, code: a.id_ajuste, competence: toMonthDate(a.competencia)!, description: a.descricao_original || "(sem descrição)",
      category: a.categoria || "Outros", projectId: a.id_projeto_relacionado ? projectIds.get(a.id_projeto_relacionado) ?? null : null,
      totalCents: toCents(a.valor_total), expenseCents: toCents(a.valor_despesa) ?? 0, fixedPaymentAgnaldoCents: toCents(a.pagamento_fixo_agnaldo),
      agnaldoCents: toCents(a.impacto_agnaldo), deductionsCents: toCents(a.impacto_descontos), columnHCents: toCents(a.impacto_coluna_H),
      columnHLabel: t(a.rotulo_coluna_H, 40), withoutValue: yes(a.sem_valor),
      formulas: { valor: a.formula_valor || null, agnaldo: a.formula_agnaldo || null, colunaH: a.formula_coluna_H || null },
      notes: t(a.observacoes), source: t(a.origem, 200),
    }));
    await chunks(adjustments, (part) => tx.insert(historyAdjustments).values(part));

    const partnerEntries = (d.socios ?? []).filter((s) => toMonthDate(s.competencia)).map((s) => ({
      importId: imp.id, competence: toMonthDate(s.competencia)!, partner: partnerCode(s.socio), entryType: s.tipo_registro,
      description: t(s.descricao, 1000), amountCents: toCents(s.valor), note: t(s.observacao, 1000), source: t(s.origem, 200),
    }));
    await chunks(partnerEntries, (part) => tx.insert(historyPartnerEntries).values(part));

    const issues = (d.inconsistencias ?? []).map((i) => ({
      importId: imp.id, code: i.id, severity: i.gravidade, category: i.categoria, description: i.descricao,
      projectCodes: t(i.id_projeto, 500), amountCents: toCents(i.valor_envolvido), source: t(i.origem, 500),
      status: /conferid/i.test(i.status_conferencia ?? "") ? "checked" as const : "pending" as const,
    }));
    await chunks(issues, (part) => tx.insert(historyIssues).values(part));

    const refKeys: DatasetKey[] = ["tabelas_custo", "resumo_mensal", "clientes", "conferencia_totais", "aba_teste", "folha", "equipamentos", "fluxo_caixa", "pautas"];
    const refRows = refKeys.flatMap((k) => (d[k] ?? []).map((data, i) => ({ importId: imp.id, dataset: k, rowNumber: i + 2, data })));
    await chunks(refRows, (part) => tx.insert(historyReferenceRows).values(part));

    const counts = {
      projects: projectIds.size, billings: billings.length, costItems: costItems.length, adjustments: adjustments.length,
      partnerEntries: partnerEntries.length, issues: issues.length, referenceRows: refRows.length,
      companiesCreated: createdCompanies.length, companiesReused: reused, createdCompanyIds: createdCompanies,
    };
    await tx.update(historyImports).set({ counts }).where(eq(historyImports.id, imp.id));
    await audit(tx, actor, "history.import", { entityType: "history_import", entityId: imp.id, metadata: { label, files: bundle.files, ...counts, createdCompanyIds: undefined } });
    const { createdCompanyIds: _ids, ...rest } = counts;
    return { id: imp.id, ...rest };
  });
}

/** Desfaz uma carga: remove os dados do histórico e retira (exclusão lógica) os projetos e clientes que ela criou. */
export async function undoHistoryImport(db: Tx, actor: Actor, id: string) {
  assertHistoryEditor(actor);
  return db.transaction(async (tx) => {
    const [imp] = await tx.select().from(historyImports).where(eq(historyImports.id, id)).for("update");
    if (!imp) throw new NotFoundError("Importação não encontrada");
    if (imp.status !== "completed") throw new ConflictError("Esta importação já foi desfeita.");
    const now = new Date();
    const hist = await tx.select({ projectId: projectHistory.projectId }).from(projectHistory).where(eq(projectHistory.importId, id));
    const projectIds = hist.map((h) => h.projectId);
    for (const tbl of [historyBillings, historyCostItems, historyAdjustments, historyPartnerEntries, historyIssues, historyReferenceRows, projectHistory]) {
      await tx.delete(tbl).where(eq(tbl.importId, id));
    }
    if (projectIds.length) await tx.update(projects).set({ deletedAt: now, legacyCode: null, updatedAt: now }).where(inArray(projects.id, projectIds));
    let companiesRemoved = 0;
    for (const cid of ((imp.counts as { createdCompanyIds?: string[] }).createdCompanyIds ?? [])) {
      const [inUse] = await tx.select({ n: sql<number>`(
        (select count(*) from ${projects} where company_id = ${cid} and deleted_at is null) +
        (select count(*) from ${opportunities} where company_id = ${cid} and deleted_at is null) +
        (select count(*) from ${proposals} where company_id = ${cid} and deleted_at is null))::int` }).from(sql`(select 1) x`);
      if (inUse.n > 0) continue;
      await tx.update(companies).set({ deletedAt: now, updatedAt: now }).where(eq(companies.id, cid));
      await tx.delete(activities).where(and(eq(activities.companyId, cid), eq(activities.type, "system")));
      companiesRemoved++;
    }
    await tx.update(historyImports).set({ status: "undone", undoneAt: now, undoneBy: actor.userId }).where(eq(historyImports.id, id));
    await audit(tx, actor, "history.undo", { entityType: "history_import", entityId: id, metadata: { projectsRemoved: projectIds.length, companiesRemoved } });
    return { projectsRemoved: projectIds.length, companiesRemoved };
  });
}

export async function listHistoryImports(tx: Tx, actor: Actor) {
  assertCan(actor, "finance.view");
  return tx.select({
    id: historyImports.id, label: historyImports.label, status: historyImports.status, counts: historyImports.counts, files: historyImports.files,
    createdAt: historyImports.createdAt, createdBy: users.name, undoneAt: historyImports.undoneAt,
  }).from(historyImports).innerJoin(users, eq(users.id, historyImports.createdBy)).orderBy(desc(historyImports.createdAt));
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------
/** Só dados de cargas ativas (não desfeitas). */
const activeImport = (col: AnyPgColumn) => sql`exists (select 1 from ${historyImports} hi where hi.id = ${col} and hi.status = 'completed')`;

export type HistoryPeriod = { from?: string; to?: string };
export function periodFromYear(year?: string | null): HistoryPeriod & { key: string } {
  if (year && /^\d{4}$/.test(year)) return { from: `${year}-01-01`, to: `${year}-12-31`, key: year };
  return { key: "todos" };
}
const inPeriod = (iso: string, p: HistoryPeriod) => (!p.from || iso >= p.from) && (!p.to || iso <= p.to);

async function loadBillings(tx: Tx) {
  return tx.select({
    id: historyBillings.id, code: historyBillings.code, projectId: historyBillings.projectId, projectCode: historyBillings.projectCode,
    competence: historyBillings.competence, kind: historyBillings.kind, receiptStatus: historyBillings.receiptStatus,
    amountCents: historyBillings.amountCents, deductionsCents: historyBillings.deductionsCents,
    agnaldoCents: historyBillings.agnaldoCents, cristianoCents: historyBillings.cristianoCents, columnHCents: historyBillings.columnHCents,
    companyId: projects.companyId, companyName: companies.name, projectName: projects.name,
  }).from(historyBillings)
    .leftJoin(projects, eq(projects.id, historyBillings.projectId))
    .leftJoin(companies, eq(companies.id, projects.companyId))
    .where(activeImport(historyBillings.importId));
}

type BillingRow = Awaited<ReturnType<typeof loadBillings>>[number];

function summarize(rows: BillingRow[]) {
  const real = rows.filter(isRealizedBilling);
  const sum = (xs: BillingRow[], f: (b: BillingRow) => number | null) => xs.reduce((a, b) => a + (f(b) ?? 0), 0);
  const faturado = sum(real, (b) => b.amountCents);
  const custos = sum(real, (b) => b.deductionsCents);
  return {
    faturado, custos, lucroBruto: faturado - custos, margem: faturado ? (faturado - custos) / faturado : null,
    recebido: sum(real.filter((b) => b.receiptStatus === "recebido"), (b) => b.amountCents),
    aReceber: sum(real.filter((b) => b.receiptStatus === "a_receber" || b.receiptStatus === "nao_recebido"), (b) => b.amountCents),
    semConfirmacao: sum(real.filter((b) => b.receiptStatus === "sem_informacao"), (b) => b.amountCents),
    previsto: sum(rows.filter((b) => b.kind === "faturamento" && b.receiptStatus === "previsto"), (b) => b.amountCents),
    agnaldo: sum(real, (b) => b.agnaldoCents), cristiano: sum(real, (b) => b.cristianoCents), colunaH: sum(real, (b) => b.columnHCents),
    lancamentos: real.length, projetos: new Set(real.map((b) => b.projectId)).size, clientes: new Set(real.map((b) => b.companyId)).size,
  };
}

/** Panorama do período: indicadores, evolução mensal, clientes, projetos e despesas. */
export async function getHistoryOverview(tx: Tx, actor: Actor, period: HistoryPeriod = {}) {
  assertCan(actor, "finance.view");
  const all = await loadBillings(tx);
  const rows = all.filter((b) => inPeriod(b.competence, period));
  const totals = summarize(rows);
  const partners = can(actor, "finance.view_partners");

  const months = [...new Set(rows.map((b) => b.competence))].sort();
  const adj = (await tx.select({ competence: historyAdjustments.competence, category: historyAdjustments.category, expenseCents: historyAdjustments.expenseCents })
    .from(historyAdjustments).where(activeImport(historyAdjustments.importId))).filter((a) => inPeriod(a.competence, period));
  const monthly = months.map((m) => {
    const s = summarize(rows.filter((b) => b.competence === m));
    return { competence: m, ...s, despesas: adj.filter((a) => a.competence === m).reduce((x, a) => x + a.expenseCents, 0) };
  });
  const expenseByCategory = Object.entries(adj.reduce<Record<string, number>>((acc, a) => { acc[a.category] = (acc[a.category] ?? 0) + a.expenseCents; return acc; }, {}))
    .filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([category, cents]) => ({ category, cents }));

  const byKey = <K extends string>(key: (b: BillingRow) => K | null) => {
    const m = new Map<K, BillingRow[]>();
    rows.forEach((b) => { const k = key(b); if (k) m.set(k, [...(m.get(k) ?? []), b]); });
    return m;
  };
  const clients = [...byKey((b) => b.companyId).entries()].map(([id, bs]) => ({ id, name: bs[0].companyName ?? "—", projects: new Set(bs.map((b) => b.projectId)).size, ...summarize(bs) }))
    .filter((c) => c.faturado > 0).sort((a, b) => b.faturado - a.faturado);
  const projectsList = [...byKey((b) => b.projectId).entries()].map(([id, bs]) => ({ id, code: bs[0].projectCode, name: bs[0].projectName ?? bs[0].projectCode ?? "—", companyName: bs[0].companyName, ...summarize(bs) }))
    .filter((p) => p.faturado > 0).sort((a, b) => b.faturado - a.faturado);

  const [issues] = await tx.select({
    pending: sql<number>`count(*) filter (where status = 'pending')::int`,
    high: sql<number>`count(*) filter (where status = 'pending' and severity = 'Alta')::int`,
    total: sql<number>`count(*)::int`,
  }).from(historyIssues).where(activeImport(historyIssues.importId));

  const hidePartners = <T extends { agnaldo: number; cristiano: number; colunaH: number }>(x: T) => partners ? x : { ...x, agnaldo: 0, cristiano: 0, colunaH: 0 };
  return {
    hasData: all.length > 0,
    period,
    years: [...new Set(all.map((b) => b.competence.slice(0, 4)))].sort(),
    range: months.length ? { from: months[0], to: months[months.length - 1] } : null,
    totals: hidePartners(totals),
    ticketMedio: totals.projetos ? Math.round(totals.faturado / totals.projetos) : null,
    despesasGerais: adj.reduce((x, a) => x + a.expenseCents, 0),
    expenseByCategory,
    monthly: monthly.map(hidePartners),
    clients: clients.map(hidePartners),
    projects: projectsList.map(hidePartners),
    issues: issues ?? { pending: 0, high: 0, total: 0 },
    canPartners: partners,
  };
}

/** Lista dos projetos do histórico com os totais realizados. */
export async function listHistoryProjects(tx: Tx, actor: Actor, opts: { q?: string } = {}) {
  assertCan(actor, "finance.view");
  const rows = await tx.select({
    id: projects.id, number: projects.number, name: projects.name, legacyCode: projectHistory.legacyCode, status: projects.status,
    historyStatus: projectHistory.historyStatus, category: projectHistory.category, contractType: projectHistory.contractType,
    companyId: companies.id, companyName: companies.name, startDate: projects.startDate, dueDate: projects.dueDate,
  }).from(projectHistory)
    .innerJoin(projects, and(eq(projects.id, projectHistory.projectId), isNull(projects.deletedAt)))
    .innerJoin(companies, eq(companies.id, projects.companyId))
    .where(opts.q ? sql`(${projects.name} ilike ${"%" + opts.q + "%"} or ${companies.name} ilike ${"%" + opts.q + "%"} or ${projectHistory.legacyCode} ilike ${"%" + opts.q + "%"})` : undefined)
    .orderBy(asc(projectHistory.legacyCode));
  const billings = await loadBillings(tx);
  const partners = can(actor, "finance.view_partners");
  return rows.map((r) => {
    const s = summarize(billings.filter((b) => b.projectId === r.id));
    const fechado = billings.filter((b) => b.projectId === r.id && b.kind === "faturamento").reduce((a, b) => a + (b.amountCents ?? 0), 0);
    return { ...r, fechado, ...s, agnaldo: partners ? s.agnaldo : null, cristiano: partners ? s.cristiano : null, colunaH: partners ? s.colunaH : null };
  });
}

/** Dados do histórico de um projeto (para a ficha do projeto). Null se não houver histórico ou permissão. */
export async function getProjectHistory(tx: Tx, actor: Actor, projectId: string) {
  if (!can(actor, "finance.view")) return null;
  const [meta] = await tx.select().from(projectHistory).where(and(eq(projectHistory.projectId, projectId), activeImport(projectHistory.importId)));
  if (!meta) return null;
  const partners = can(actor, "finance.view_partners");
  const billings = await tx.select().from(historyBillings).where(and(eq(historyBillings.projectId, projectId), activeImport(historyBillings.importId))).orderBy(asc(historyBillings.competence), asc(historyBillings.code));
  const costs = await tx.select().from(historyCostItems).where(and(eq(historyCostItems.projectId, projectId), activeImport(historyCostItems.importId))).orderBy(asc(historyCostItems.tableCode), asc(historyCostItems.code));
  const adjustments = await tx.select().from(historyAdjustments).where(and(eq(historyAdjustments.projectId, projectId), activeImport(historyAdjustments.importId)));
  const issues = await tx.select().from(historyIssues).where(and(sql`${historyIssues.projectCodes} like ${"%" + meta.legacyCode + "%"}`, activeImport(historyIssues.importId))).orderBy(asc(historyIssues.code));
  const fechado = billings.filter((b) => b.kind === "faturamento").reduce((a, b) => a + (b.amountCents ?? 0), 0);
  const s = summarize(billings.map((b) => ({ ...b, companyId: null, companyName: null, projectName: null })) as never);
  return {
    meta, fechado, totals: { ...s, agnaldo: partners ? s.agnaldo : null, cristiano: partners ? s.cristiano : null, colunaH: partners ? s.colunaH : null },
    billings: billings.map((b) => (partners ? b : { ...b, agnaldoCents: null, cristianoCents: null, columnHCents: null })),
    costs, adjustments, issues, canPartners: partners,
  };
}

/** Sócios: registros mensais e resumo apurado. */
export async function getPartnerHistory(tx: Tx, actor: Actor) {
  assertCan(actor, "finance.view_partners");
  const entries = await tx.select().from(historyPartnerEntries).where(activeImport(historyPartnerEntries.importId)).orderBy(asc(historyPartnerEntries.competence), asc(historyPartnerEntries.partner));
  const months = [...new Set(entries.map((e) => e.competence))].sort();
  const pick = (m: string, partner: string, prefix: string) => entries.filter((e) => e.competence === m && e.partner === partner && e.entryType.startsWith(prefix));
  const sum = (xs: typeof entries) => xs.reduce((a, e) => a + (e.amountCents ?? 0), 0);
  const first = (xs: typeof entries) => (xs.length ? xs[0].amountCents : null);
  const core = /^(Participação|Valor fixo|Ajuste|Coluna LIQUIDO)/;
  const monthly = months.map((m) => {
    const of = (partner: string) => entries.filter((e) => e.competence === m && e.partner === partner);
    return {
      competence: m,
      agnaldo: {
        participacao: sum(pick(m, "agnaldo", "Participação")), fixo: sum(pick(m, "agnaldo", "Valor fixo")), ajustes: sum(pick(m, "agnaldo", "Ajuste")),
        /** Total do mês como a planilha calcula (com o fixo, quando houver). Jun/2026: metade do lucro + reembolsos. */
        totalMes: first(pick(m, "agnaldo", "Total com fixo")) ?? first(pick(m, "agnaldo", "Total do mês")) ?? first(pick(m, "agnaldo", "Total a pagar")) ?? first(pick(m, "agnaldo", "Valor final")),
        registros: of("agnaldo").filter((e) => !core.test(e.entryType) && !/^Total (com fixo|do mês)/.test(e.entryType)),
      },
      cristiano: {
        participacao: sum(pick(m, "cristiano", "Participação")), ajustes: sum(pick(m, "cristiano", "Ajuste")),
        totalMes: first(pick(m, "cristiano", "Total do mês")) ?? first(pick(m, "cristiano", "Divisão")),
      },
      colunaH: sum(of("nao_identificado").filter((e) => core.test(e.entryType))),
    };
  });
  return { entries, monthly };
}

export async function listHistoryAdjustments(tx: Tx, actor: Actor) {
  assertCan(actor, "finance.view");
  const partners = can(actor, "finance.view_partners");
  const rows = await tx.select({ adj: historyAdjustments, projectName: projects.name }).from(historyAdjustments)
    .leftJoin(projects, eq(projects.id, historyAdjustments.projectId)).where(activeImport(historyAdjustments.importId))
    .orderBy(asc(historyAdjustments.competence), asc(historyAdjustments.code));
  return rows.map(({ adj, projectName }) => ({ ...adj, projectName, ...(partners ? {} : { agnaldoCents: null, columnHCents: null, fixedPaymentAgnaldoCents: null }) }));
}

export async function listHistoryIssues(tx: Tx, actor: Actor, opts: { status?: string } = {}) {
  assertCan(actor, "finance.view");
  const rows = await tx.select({ issue: historyIssues, resolvedByName: users.name }).from(historyIssues)
    .leftJoin(users, eq(users.id, historyIssues.resolvedBy))
    .where(and(activeImport(historyIssues.importId), opts.status ? eq(historyIssues.status, opts.status as "pending") : undefined))
    .orderBy(sql`case ${historyIssues.severity} when 'Alta' then 0 when 'Média' then 1 else 2 end`, asc(historyIssues.code));
  return rows.map((r) => ({ ...r.issue, resolvedByName: r.resolvedByName }));
}

export async function updateHistoryIssue(tx: Tx, actor: Actor, id: string, input: { status: string; note?: string | null }) {
  assertCan(actor, "finance.edit");
  if (!["pending", "checked", "fixed", "ignored"].includes(input.status)) throw new ValidationError("Situação inválida");
  const [before] = await tx.select().from(historyIssues).where(eq(historyIssues.id, id));
  if (!before) throw new NotFoundError("Ponto de conferência não encontrado");
  const pending = input.status === "pending";
  const [row] = await tx.update(historyIssues).set({
    status: input.status as "pending", resolutionNote: input.note?.trim() ? input.note.trim().slice(0, 2000) : null,
    resolvedBy: pending ? null : actor.userId, resolvedAt: pending ? null : new Date(),
  }).where(eq(historyIssues.id, id)).returning();
  await audit(tx, actor, "history.issue_update", { entityType: "history_issue", entityId: id, before: { status: before.status, note: before.resolutionNote }, after: { status: row.status, note: row.resolutionNote } });
  return row;
}

/** Linhas preservadas de um arquivo auxiliar (folha, fluxo de caixa, aba teste…). */
export async function listHistoryReference(tx: Tx, actor: Actor, dataset: string) {
  assertCan(actor, "finance.view");
  return tx.select({ rowNumber: historyReferenceRows.rowNumber, data: historyReferenceRows.data }).from(historyReferenceRows)
    .where(and(eq(historyReferenceRows.dataset, dataset), activeImport(historyReferenceRows.importId))).orderBy(asc(historyReferenceRows.rowNumber));
}
