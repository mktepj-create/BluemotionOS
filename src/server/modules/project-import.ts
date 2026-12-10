import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../db/client";
import { companies, projectImportRows, projectImports, projects, users } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, errorMessage } from "../errors";
import { createCompany } from "./companies";
import { createProject, createTask } from "./projects";
import { detectHeaderRow, pickSheet, suggestMapping, type MappingContext } from "@/lib/project-import/mapping";
import { buildPreview, composeDescription, tableFrom, type Preview, type PreviewContext } from "@/lib/project-import/rows";
import { FIELD_KEYS } from "@/lib/project-import/fields";
import { cellText, norm } from "@/lib/project-import/values";
import type { ColumnMap, RowEdits, SheetData } from "@/lib/project-import/types";
import { normalizeCompanyName } from "@/lib/format";
import type { ReadResult } from "../imports/read-file";

const MAX_DATA_ROWS = 2000;

/** Dados que a conferência usa para reconhecer clientes, responsáveis e projetos já cadastrados. */
export async function loadPreviewContext(tx: Tx, actor: Actor): Promise<PreviewContext> {
  const [cs, us, ps] = await Promise.all([
    tx.select({ id: companies.id, name: companies.name, normalizedName: companies.normalizedName }).from(companies).where(isNull(companies.deletedAt)),
    tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.status, "active")),
    tx.select({ id: projects.id, number: projects.number, name: projects.name, companyId: projects.companyId }).from(projects).where(isNull(projects.deletedAt)),
  ]);
  return { companies: cs, users: us, projects: ps, canFinancial: can(actor, "projects.view_financial"), canCreateClients: can(actor, "clients.create") };
}

function mappingContext(ctx: PreviewContext): MappingContext {
  const userNames = new Set<string>();
  ctx.users.forEach((u) => { userNames.add(norm(u.name)); userNames.add(norm(u.name).split(" ")[0]); userNames.add(norm(u.email)); });
  return { companyNames: new Set(ctx.companies.map((c) => norm(c.name))), userNames };
}

function assertImporter(actor: Actor) {
  assertCan(actor, "projects.import");
  assertCan(actor, "projects.edit");
}

/** Sugere aba, linha do cabeçalho e correspondência das colunas. */
export function analyzeSheets(sheets: SheetData[], ctx: PreviewContext, sheetIndex?: number, headerRow?: number) {
  const si = sheetIndex ?? pickSheet(sheets);
  const rows = sheets[si]?.rows ?? [];
  const hr = headerRow ?? detectHeaderRow(rows);
  const table = tableFrom(rows, hr);
  const mapping = suggestMapping(table.headers, rows.slice(hr + 1, hr + 201), mappingContext(ctx));
  return { sheetIndex: si, headerRow: hr, table, mapping };
}

/**
 * Cria o rascunho da importação a partir do arquivo já lido. Nada é gravado em projetos aqui:
 * a importação só acontece depois da conferência (executeImport).
 * `refine` permite que o Jarvis sugira as colunas não reconhecidas (fora da transação).
 */
export async function createImportDraft(
  db: Tx, actor: Actor, fileName: string, file: ReadResult,
  refine?: (mapping: ColumnMap[], dataRows: SheetData["rows"]) => Promise<{ mapping: ColumnMap[]; note: string | null }>,
) {
  assertImporter(actor);
  const ctx = await loadPreviewContext(db, actor);
  const a = analyzeSheets(file.sheets, ctx);
  const dataRows = a.table.rows.slice(a.headerRow + 1);
  if (dataRows.filter((r) => r.some((c) => cellText(c))).length > MAX_DATA_ROWS) {
    throw new ValidationError(`A planilha tem mais de ${MAX_DATA_ROWS} linhas. Divida o arquivo em partes menores.`);
  }
  let mapping = a.mapping;
  let aiNote: string | null = null;
  if (refine) ({ mapping, note: aiNote } = await refine(mapping, dataRows.slice(0, 50)));
  const preview = buildPreview(a.table, mapping, {}, ctx);
  const [row] = await db.insert(projectImports).values({
    fileName: fileName.slice(0, 200), fileSize: file.size, fileHash: file.hash, format: file.format,
    sheets: file.sheets, sheetIndex: a.sheetIndex, headerRow: a.headerRow, mapping, edits: {}, aiNote,
    rowsFound: preview.summary.total, createdBy: actor.userId!,
  }).returning({ id: projectImports.id });
  await audit(db, actor, "project_import.upload", { entityType: "project_import", entityId: row.id, metadata: { fileName, format: file.format, rows: preview.summary.total } });
  return row.id;
}

async function loadImport(tx: Tx, id: string, lock = false) {
  const q = tx.select().from(projectImports).where(eq(projectImports.id, id));
  const [row] = lock ? await q.for("update") : await q;
  if (!row) throw new NotFoundError("Importação não encontrada");
  return row;
}

function assertOwnDraft(actor: Actor, imp: typeof projectImports.$inferSelect) {
  if (imp.status !== "draft") throw new ConflictError("Esta importação já foi concluída ou descartada.");
  if (imp.createdBy !== actor.userId && !can(actor, "users.manage")) throw new ForbiddenError("Só quem enviou a planilha pode conferir e importar.");
}

export type ImportReview = {
  id: string; fileName: string; format: string; status: string; createdAt: Date; aiNote: string | null;
  sheets: { name: string; rows: number }[]; sheetIndex: number; headerRow: number;
  headerOptions: { index: number; text: string }[];
  columns: (ColumnMap & { samples: string[] })[];
  edits: RowEdits; preview: Preview;
  sameFileBefore: { id: string; at: Date; by: string } | null;
  options: { users: { id: string; name: string }[]; companies: { id: string; name: string }[]; canFinancial: boolean; canEdit: boolean };
};

function reviewOf(imp: typeof projectImports.$inferSelect, ctx: PreviewContext, actor: Actor, sameFileBefore: ImportReview["sameFileBefore"]): ImportReview {
  const sheets = imp.sheets as SheetData[];
  const rows = sheets[imp.sheetIndex]?.rows ?? [];
  const table = tableFrom(rows, imp.headerRow);
  const mapping = imp.mapping as ColumnMap[];
  const edits = imp.edits as RowEdits;
  const dataRows = rows.slice(imp.headerRow + 1);
  return {
    id: imp.id, fileName: imp.fileName, format: imp.format, status: imp.status, createdAt: imp.createdAt, aiNote: imp.aiNote,
    sheets: sheets.map((s) => ({ name: s.name, rows: s.rows.filter((r) => r.some((c) => cellText(c))).length })),
    sheetIndex: imp.sheetIndex, headerRow: imp.headerRow,
    headerOptions: rows.slice(0, 15).map((r, index) => ({ index, text: r.map((c) => cellText(c)).filter(Boolean).join(" · ").slice(0, 90) })).filter((o) => o.text),
    columns: table.headers.map((header, column) => ({
      ...(mapping.find((m) => m.column === column) ?? { column, header, field: null, source: null, confidence: 0 }),
      header,
      samples: dataRows.map((r) => cellText(r[column] ?? null)).filter(Boolean).slice(0, 3).map((t) => t.slice(0, 60)),
    })),
    edits,
    preview: buildPreview(table, mapping, edits, ctx),
    sameFileBefore,
    options: {
      users: ctx.users.map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name)),
      companies: ctx.companies.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name)),
      canFinancial: ctx.canFinancial,
      canEdit: imp.status === "draft" && (imp.createdBy === actor.userId || can(actor, "users.manage")),
    },
  };
}

/** Tela de conferência: dados identificados, correspondência das colunas e situação de cada linha. */
export async function getImportReview(tx: Tx, actor: Actor, id: string): Promise<ImportReview> {
  assertImporter(actor);
  const imp = await loadImport(tx, id);
  const ctx = await loadPreviewContext(tx, actor);
  const [prev] = await tx.select({ id: projectImports.id, at: projectImports.completedAt, by: users.name }).from(projectImports)
    .innerJoin(users, eq(users.id, projectImports.createdBy))
    .where(and(eq(projectImports.fileHash, imp.fileHash), ne(projectImports.id, imp.id), inArray(projectImports.status, ["completed", "completed_with_errors"])))
    .orderBy(desc(projectImports.completedAt)).limit(1);
  return reviewOf(imp, ctx, actor, prev?.at ? { id: prev.id, at: prev.at, by: prev.by } : null);
}

const columnMapSchema = z.object({
  column: z.number().int().min(0).max(200),
  header: z.string().max(300),
  field: z.enum(FIELD_KEYS as [string, ...string[]]).nullable(),
  source: z.enum(["nome", "conteudo", "jarvis", "manual"]).nullable(),
  confidence: z.number().min(0).max(1),
});
const rowEditSchema = z.object({
  include: z.boolean().optional(),
  name: z.string().max(200).optional(),
  client: z.string().max(200).optional(),
  clientChoice: z.string().regex(/^(new|existing:[0-9a-f-]{36})$/).optional(),
  ownerId: z.string().max(36).optional(),
  startDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),
  dueDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),
  status: z.enum(["planning", "active", "on_hold", "done", "cancelled"]).optional(),
  businessLine: z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"]).optional(),
  value: z.string().max(40).optional(),
  duplicate: z.enum(["skip", "create"]).optional(),
}).strict();
export const draftUpdateSchema = z.object({
  sheetIndex: z.number().int().min(0).max(50).optional(),
  headerRow: z.number().int().min(0).max(50).optional(),
  mapping: z.array(columnMapSchema).max(200).optional(),
  edits: z.record(z.string().regex(/^\d{1,6}$/), rowEditSchema).optional(),
});

/** Salva as escolhas da conferência (aba, cabeçalho, colunas e correções) e devolve a nova pré-visualização. */
export async function updateImportDraft(tx: Tx, actor: Actor, id: string, raw: unknown): Promise<ImportReview> {
  assertImporter(actor);
  const input = draftUpdateSchema.parse(raw);
  const imp = await loadImport(tx, id, true);
  assertOwnDraft(actor, imp);
  const sheets = imp.sheets as SheetData[];
  const ctx = await loadPreviewContext(tx, actor);
  const patch: Partial<typeof projectImports.$inferInsert> = { updatedAt: new Date() };
  const sheetChanged = input.sheetIndex !== undefined && input.sheetIndex !== imp.sheetIndex;
  const headerChanged = input.headerRow !== undefined && input.headerRow !== imp.headerRow;
  if (sheetChanged || headerChanged) {
    if (input.sheetIndex !== undefined && !sheets[input.sheetIndex]) throw new ValidationError("Aba inválida");
    // Nova aba ou novo cabeçalho: as colunas mudam, então a sugestão é refeita e as correções zeradas.
    const a = analyzeSheets(sheets, ctx, input.sheetIndex ?? imp.sheetIndex, sheetChanged && !headerChanged ? undefined : input.headerRow ?? imp.headerRow);
    Object.assign(patch, { sheetIndex: a.sheetIndex, headerRow: a.headerRow, mapping: a.mapping, edits: {} });
  } else {
    if (input.mapping) patch.mapping = input.mapping;
    if (input.edits) patch.edits = input.edits;
  }
  const [row] = await tx.update(projectImports).set(patch).where(eq(projectImports.id, id)).returning();
  const review = reviewOf(row, ctx, actor, null);
  await tx.update(projectImports).set({ rowsFound: review.preview.summary.total }).where(eq(projectImports.id, id));
  return review;
}

export type ImportResult = { imported: number; skipped: number; failed: number; clientsCreated: number; tasksCreated: number };

/**
 * Importa as linhas aprovadas na conferência. Cada linha roda num ponto de salvamento próprio: se uma falhar,
 * as outras continuam. Usa as mesmas regras do cadastro manual (createCompany, createProject, createTask),
 * com permissões e auditoria. Não altera nem sobrescreve nada que já existia.
 */
export async function executeImport(db: Tx, actor: Actor, id: string): Promise<ImportResult> {
  assertImporter(actor);
  return db.transaction(async (tx) => {
    const imp = await loadImport(tx, id, true);
    assertOwnDraft(actor, imp);
    const ctx = await loadPreviewContext(tx, actor);
    const sheets = imp.sheets as SheetData[];
    const table = tableFrom(sheets[imp.sheetIndex]?.rows ?? [], imp.headerRow);
    const preview = buildPreview(table, imp.mapping as ColumnMap[], imp.edits as RowEdits, ctx);
    const canTasks = can(actor, "tasks.edit");
    const newClients = new Map<string, string>();
    const res: ImportResult = { imported: 0, skipped: 0, failed: 0, clientsCreated: 0, tasksCreated: 0 };
    const record = (r: (typeof preview.rows)[number], result: "imported" | "skipped" | "failed", message: string | null, extra: { projectId?: string; companyId?: string; tasks?: number } = {}) =>
      tx.insert(projectImportRows).values({ importId: id, rowNumber: r.rowNumber, result, message, projectId: extra.projectId ?? null, companyId: extra.companyId ?? null, tasksCreated: extra.tasks ?? 0, original: r.original });

    for (const r of preview.rows) {
      if (!r.include) { res.skipped++; await record(r, "skipped", "Desmarcada na conferência"); continue; }
      const errors = r.issues.filter((i) => i.level === "error");
      if (errors.length) { res.failed++; await record(r, "failed", errors.map((e) => e.message).join("; ")); continue; }
      if (r.duplicateOf && r.duplicateAction === "skip") {
        res.skipped++;
        await record(r, "skipped", r.duplicateOf.kind === "existente" ? `Já existia: projeto #${r.duplicateOf.number} (nada foi alterado)` : `Repetia a linha ${r.duplicateOf.rowNumber}`,
          r.duplicateOf.kind === "existente" ? { projectId: r.duplicateOf.projectId } : {});
        continue;
      }
      try {
        const out = await tx.transaction(async (sp) => {
          let companyId: string;
          let createdClient = false;
          if (r.client?.mode === "existing") companyId = r.client.companyId;
          else {
            const key = normalizeCompanyName(r.clientName);
            const cached = newClients.get(key);
            if (cached) companyId = cached;
            else {
              try {
                const c = await createCompany(sp, actor, { name: r.clientName, status: "client", source: `Importação de planilha (${imp.fileName})` }, "import");
                companyId = c.id; createdClient = true;
              } catch (e) {
                const existingId = e instanceof ConflictError ? (e.details as { existingId?: string } | undefined)?.existingId : undefined;
                if (!existingId) throw e;
                companyId = existingId; // já existia com outra grafia: usa o cadastro existente, sem alterá-lo
              }
              newClients.set(key, companyId);
            }
          }
          const p = await createProject(sp, actor, {
            name: r.name, companyId, businessLine: r.businessLine, status: r.status,
            description: composeDescription(r, imp.fileName) ?? undefined,
            startDate: r.startDate ?? undefined, dueDate: r.dueDate ?? undefined, ownerId: r.ownerId ?? undefined,
          }, "import");
          if (r.valueCents !== null && can(actor, "projects.view_financial")) {
            await sp.update(projects).set({ contractedValueCents: r.valueCents }).where(eq(projects.id, p.id));
          }
          let tasks = 0;
          if (canTasks) {
            for (const t of r.tasks) {
              await createTask(sp, actor, { title: t.title, projectId: p.id, status: t.done ? "done" : "todo", description: t.kind === "pendencia" ? "Pendência importada da planilha" : "Etapa importada da planilha" }, "import");
              tasks++;
            }
          }
          return { projectId: p.id, companyId, createdClient, tasks };
        });
        res.imported++; res.tasksCreated += out.tasks; if (out.createdClient) res.clientsCreated++;
        const note = r.tasks.length && !canTasks ? "Importado sem as etapas (sem permissão para criar tarefas)" : null;
        await record(r, "imported", note, out);
      } catch (e) {
        res.failed++;
        await record(r, "failed", errorMessage(e));
      }
    }

    await tx.update(projectImports).set({
      status: res.failed ? "completed_with_errors" : "completed", completedAt: new Date(), updatedAt: new Date(),
      rowsFound: preview.summary.total, rowsImported: res.imported, rowsSkipped: res.skipped, rowsFailed: res.failed,
      clientsCreated: res.clientsCreated, tasksCreated: res.tasksCreated,
      sheets: [], // os dados de cada linha ficam em project_import_rows; a planilha inteira não é guardada
    }).where(eq(projectImports.id, id));
    await audit(tx, actor, "project_import.execute", { entityType: "project_import", entityId: id, metadata: { fileName: imp.fileName, ...res } });
    return res;
  });
}

/** Descarta o rascunho sem importar nada (a planilha lida é apagada). */
export async function discardImport(tx: Tx, actor: Actor, id: string) {
  assertImporter(actor);
  const imp = await loadImport(tx, id, true);
  assertOwnDraft(actor, imp);
  await tx.update(projectImports).set({ status: "discarded", sheets: [], updatedAt: new Date() }).where(eq(projectImports.id, id));
  await audit(tx, actor, "project_import.discard", { entityType: "project_import", entityId: id, metadata: { fileName: imp.fileName } });
}

/** Histórico: arquivos, data, usuário e números de cada importação. */
export async function listImports(tx: Tx, actor: Actor, limit = 100) {
  assertCan(actor, "projects.import");
  return tx.select({
    id: projectImports.id, fileName: projectImports.fileName, format: projectImports.format, status: projectImports.status,
    createdAt: projectImports.createdAt, completedAt: projectImports.completedAt, userName: users.name,
    rowsFound: projectImports.rowsFound, rowsImported: projectImports.rowsImported, rowsSkipped: projectImports.rowsSkipped,
    rowsFailed: projectImports.rowsFailed, clientsCreated: projectImports.clientsCreated, tasksCreated: projectImports.tasksCreated,
  }).from(projectImports).innerJoin(users, eq(users.id, projectImports.createdBy)).orderBy(desc(projectImports.createdAt)).limit(limit);
}

/** Resultado de uma importação concluída, linha a linha. */
export async function getImportResults(tx: Tx, actor: Actor, id: string) {
  assertCan(actor, "projects.import");
  const [imp] = await tx.select({ imp: projectImports, userName: users.name }).from(projectImports).innerJoin(users, eq(users.id, projectImports.createdBy)).where(eq(projectImports.id, id));
  if (!imp) throw new NotFoundError("Importação não encontrada");
  const rows = await tx.select({
    rowNumber: projectImportRows.rowNumber, result: projectImportRows.result, message: projectImportRows.message,
    projectId: projectImportRows.projectId, projectName: projects.name, projectNumber: projects.number,
    companyName: companies.name, tasksCreated: projectImportRows.tasksCreated, original: projectImportRows.original,
  }).from(projectImportRows)
    .leftJoin(projects, eq(projects.id, projectImportRows.projectId))
    .leftJoin(companies, eq(companies.id, projectImportRows.companyId))
    .where(eq(projectImportRows.importId, id)).orderBy(projectImportRows.rowNumber);
  return { ...imp.imp, userName: imp.userName, rows };
}

/** Origem de um projeto importado (para a ficha do projeto mostrar os dados originais da planilha). */
export async function getProjectImportOrigin(tx: Tx, actor: Actor, projectId: string) {
  assertCan(actor, "projects.view");
  const [row] = await tx.select({ fileName: projectImports.fileName, at: projectImports.completedAt, rowNumber: projectImportRows.rowNumber, original: projectImportRows.original, importId: projectImports.id })
    .from(projectImportRows).innerJoin(projectImports, eq(projectImports.id, projectImportRows.importId))
    .where(and(eq(projectImportRows.projectId, projectId), eq(projectImportRows.result, "imported"))).limit(1);
  return row ? { ...row, original: row.original as Record<string, string> } : null;
}
