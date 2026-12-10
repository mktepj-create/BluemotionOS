"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, type ActionState } from "@/server/web/action";
import { assertCan } from "@/server/auth/rbac";
import { ValidationError } from "@/server/errors";
import { requireId } from "@/server/modules/companies";
import { HISTORY_LIMITS, importHistory, parseHistoryFiles, undoHistoryImport, updateHistoryIssue } from "@/server/modules/history";

/** Recebe os CSVs do histórico, confere a estrutura e importa tudo numa única transação. */
export async function importHistoryAction(fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    assertCan(actor, "finance.edit");
    const files = fd.getAll("arquivos").filter((f): f is File => f instanceof File && !!f.name);
    if (!files.length) throw new ValidationError("Escolha os arquivos CSV do histórico.");
    if (files.length > HISTORY_LIMITS.maxFiles) throw new ValidationError(`Envie no máximo ${HISTORY_LIMITS.maxFiles} arquivos.`);
    const label = String(fd.get("rotulo") ?? "").trim() || "Histórico financeiro";
    const bundle = parseHistoryFiles(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
    const result = await importHistory(getDb(), actor, label, bundle);
    revalidatePath("/", "layout");
    return { ok: true, data: { result, ignored: bundle.files.filter((f) => !f.dataset).map((f) => f.name) } };
  });
}

export async function undoHistoryImportAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => {
    const r = await undoHistoryImport(getDb(), actor, requireId(id, "importação"));
    revalidatePath("/", "layout");
    return { ok: true, message: `Importação desfeita: ${r.projectsRemoved} projetos e ${r.companiesRemoved} clientes retirados.` };
  });
}

export async function updateIssueAction(id: string, status: string, note: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => updateHistoryIssue(tx, actor, requireId(id, "ponto de conferência"), { status, note }));
    revalidatePath("/historico/conferencia");
    revalidatePath("/historico");
  });
}
