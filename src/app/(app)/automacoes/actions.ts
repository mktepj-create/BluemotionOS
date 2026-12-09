"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, type ActionState } from "@/server/web/action";
import { runAutomation, setAutomationEnabled } from "@/server/automations/runner";

export async function toggleAutomationAction(key: string, enabled: boolean): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => setAutomationEnabled(tx, actor, key, enabled));
    revalidatePath("/automacoes");
  });
}

export async function runAutomationNowAction(key: string): Promise<ActionState> {
  return runAction(async (actor) => {
    const r = await runAutomation(key, "manual", actor);
    revalidatePath("/", "layout");
    const res = (r.result ?? {}) as { notificacoes?: number; itens?: number; motivo?: string };
    if (r.status === "skipped") return { ok: false, message: `Não executada: ${res.motivo ?? "pausada"}` };
    if (r.status === "failed") return { ok: false, message: `Falhou: ${r.error ?? "erro"}` };
    return { ok: true, message: `Concluída: ${res.itens ?? 0} item(ns) encontrados, ${res.notificacoes ?? 0} notificação(ões) enviada(s).` };
  });
}
