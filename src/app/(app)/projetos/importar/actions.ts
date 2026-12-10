"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, type ActionState } from "@/server/web/action";
import { assertCan } from "@/server/auth/rbac";
import { ValidationError } from "@/server/errors";
import { requireId } from "@/server/modules/companies";
import { IMPORT_LIMITS, readSpreadsheet } from "@/server/imports/read-file";
import { refineMappingWithJarvis } from "@/server/imports/ai-mapping";
import { createImportDraft, discardImport, executeImport, updateImportDraft } from "@/server/modules/project-import";

/** Recebe a planilha, lê, reconhece as colunas e cria o rascunho para conferência. Nada é importado aqui. */
export async function uploadImportAction(fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    assertCan(actor, "projects.import");
    const f = fd.get("arquivo");
    if (!(f instanceof File) || !f.name) throw new ValidationError("Escolha um arquivo .csv, .xlsx ou .xls.");
    if (f.size > IMPORT_LIMITS.maxBytes) throw new ValidationError("O arquivo passa de 10 MB. Divida a planilha ou remova abas que não são de projetos.");
    const bytes = new Uint8Array(await f.arrayBuffer());
    const file = await readSpreadsheet(f.name, bytes);
    const id = await createImportDraft(getDb(), actor, f.name, file, (m, rows) => refineMappingWithJarvis(actor, m, rows));
    return { ok: true, data: { id } };
  });
}

/** Salva as escolhas da conferência e devolve a pré-visualização recalculada. */
export async function saveImportDraftAction(id: string, payload: unknown): Promise<ActionState> {
  return runAction(async (actor) => {
    const review = await getDb().transaction((tx) => updateImportDraft(tx, actor, requireId(id, "importação"), payload));
    return { ok: true, data: { review } };
  });
}

/** Importa as linhas aprovadas na conferência. */
export async function executeImportAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => {
    const result = await executeImport(getDb(), actor, requireId(id, "importação"));
    revalidatePath("/", "layout");
    return { ok: true, data: { result } };
  });
}

export async function discardImportAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => discardImport(tx, actor, requireId(id, "importação")));
    revalidatePath("/projetos/importar");
  });
}
