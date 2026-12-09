"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, formToObject, type ActionState } from "@/server/web/action";
import { requireId } from "@/server/modules/companies";
import {
  createProposal, updateProposal, submitProposalForApproval, markProposalSent, registerClientDecision,
  duplicateProposal, cancelProposal, upsertService,
} from "@/server/modules/proposals";
import { ValidationError } from "@/server/errors";
import type { Tx } from "@/server/db/client";
import type { Actor } from "@/server/auth/rbac";

export async function saveProposalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await runAction(async (actor) => {
    const data = formToObject(fd);
    const id = data.id ? requireId(data.id, "proposta") : null;
    delete data.id;
    let items: unknown;
    try { items = JSON.parse(String(data.items ?? "[]")); } catch { throw new ValidationError("Itens da proposta inválidos"); }
    const payload = { ...data, items } as never;
    const row = id
      ? await getDb().transaction((tx) => updateProposal(tx, actor, id, payload))
      : await getDb().transaction((tx) => createProposal(tx, actor, payload));
    revalidatePath("/", "layout");
    return { ok: true, data: { id: row.id } };
  });
  if (r?.ok) redirect(`/propostas/${r.data?.id as string}`);
  return r;
}

const step = (fn: (tx: Tx, actor: Actor) => Promise<unknown>) =>
  runAction(async (actor) => { await getDb().transaction((tx) => fn(tx, actor)); revalidatePath("/", "layout"); });

export async function submitForApprovalAction(id: string) { return step((tx, a) => submitProposalForApproval(tx, a, requireId(id, "proposta"))); }
export async function markSentAction(id: string) { return step((tx, a) => markProposalSent(tx, a, requireId(id, "proposta"))); }
export async function acceptAction(id: string) { return step((tx, a) => registerClientDecision(tx, a, requireId(id, "proposta"), "accepted")); }
export async function rejectAction(id: string, reason: string) { return step((tx, a) => registerClientDecision(tx, a, requireId(id, "proposta"), "rejected", reason)); }
export async function cancelAction(id: string) { return step((tx, a) => cancelProposal(tx, a, requireId(id, "proposta"))); }

export async function duplicateAction(id: string): Promise<ActionState> {
  const r = await runAction(async (actor) => {
    const row = await getDb().transaction((tx) => duplicateProposal(tx, actor, requireId(id, "proposta")));
    revalidatePath("/", "layout");
    return { ok: true, data: { id: row.id } };
  });
  if (r?.ok) redirect(`/propostas/${r.data?.id as string}/editar`);
  return r;
}

export async function saveServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await runAction(async (actor) => {
    const data = formToObject(fd);
    const id = data.id ? requireId(data.id, "serviço") : undefined;
    delete data.id;
    data.isActive = data.isActive === "on";
    await getDb().transaction((tx) => upsertService(tx, actor, data as never, id));
    revalidatePath("/", "layout");
    return { ok: true, message: "Serviço salvo." };
  });
  if (r?.ok) redirect("/propostas/servicos");
  return r;
}
