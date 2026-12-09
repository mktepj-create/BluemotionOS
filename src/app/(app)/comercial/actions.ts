"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, formToObject, type ActionState } from "@/server/web/action";
import { createOpportunity, updateOpportunity, moveOpportunity, deleteOpportunity, createStage, updateStage } from "@/server/modules/crm";
import { requireId } from "@/server/modules/companies";

export async function saveOpportunityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await runAction(async (actor) => {
    const data = formToObject(fd);
    const id = data.id ? requireId(data.id, "oportunidade") : null;
    delete data.id;
    data.businessLines = (data.businessLines as string[] | undefined) ?? [];
    const row = id
      ? await getDb().transaction((tx) => updateOpportunity(tx, actor, id, data as never))
      : await getDb().transaction((tx) => createOpportunity(tx, actor, data as never));
    revalidatePath("/", "layout");
    return { ok: true, data: { id: row.id } };
  });
  if (r?.ok) redirect(`/comercial/${r.data?.id as string}`);
  return r;
}

export async function moveOpportunityAction(id: string, stageKey: string, lostReason?: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => moveOpportunity(tx, actor, requireId(id, "oportunidade"), stageKey, { lostReason: lostReason ?? null }));
    revalidatePath("/", "layout");
  });
}

export async function deleteOpportunityAction(id: string): Promise<ActionState> {
  const r = await runAction(async (actor) => { await getDb().transaction((tx) => deleteOpportunity(tx, actor, requireId(id, "oportunidade"))); });
  if (r?.ok) { revalidatePath("/", "layout"); redirect("/comercial"); }
  return r;
}

export async function createStageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => createStage(tx, actor, formToObject(fd) as never));
    revalidatePath("/", "layout");
    return { ok: true, message: "Etapa criada." };
  });
}

export async function updateStageAction(id: string, patch: { name?: string; isActive?: boolean; position?: number; defaultProbability?: number }): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => updateStage(tx, actor, requireId(id, "etapa"), patch));
    revalidatePath("/", "layout");
  });
}

/** Troca a posição de duas etapas vizinhas. */
export async function swapStagesAction(aId: string, aPos: number, bId: string, bPos: number): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction(async (tx) => {
      await updateStage(tx, actor, requireId(aId, "etapa"), { position: bPos });
      await updateStage(tx, actor, requireId(bId, "etapa"), { position: aPos });
    });
    revalidatePath("/", "layout");
  });
}
