"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, formToObject, type ActionState } from "@/server/web/action";
import { createCompany, updateCompany, softDeleteCompany, createContact, deleteContact, requireId } from "@/server/modules/companies";
import { addActivity } from "@/server/modules/crm";
import { withSaoPauloOffset } from "@/lib/format";

const bool = (v: unknown) => v === "on" || v === "true";

export async function saveCompanyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let newId: string | null = null;
  const r = await runAction(async (actor) => {
    const data = formToObject(fd);
    const id = data.id ? requireId(data.id) : null;
    const payload = { ...data, isStrategic: bool(data.isStrategic) } as Record<string, unknown>;
    delete payload.id;
    if (id) await getDb().transaction((tx) => updateCompany(tx, actor, id, payload as never));
    else newId = (await getDb().transaction((tx) => createCompany(tx, actor, payload as never))).id;
    revalidatePath("/", "layout");
    return { ok: true, message: "Cliente salvo.", data: { id: id ?? newId } };
  });
  if (r?.ok) redirect(`/clientes/${(r.data?.id as string)}`);
  return r;
}

export async function deleteCompanyAction(id: string): Promise<ActionState> {
  const r = await runAction(async (actor) => { await getDb().transaction((tx) => softDeleteCompany(tx, actor, requireId(id))); });
  if (r?.ok) redirect("/clientes");
  return r;
}

export async function addContactAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    const d = formToObject(fd);
    await getDb().transaction((tx) => createContact(tx, actor, { ...d, isPrimary: bool(d.isPrimary) } as never));
    revalidatePath("/", "layout");
    return { ok: true, message: "Contato adicionado." };
  });
}

export async function deleteContactAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => { await getDb().transaction((tx) => deleteContact(tx, actor, requireId(id))); revalidatePath("/", "layout"); });
}

export async function addActivityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    const data = formToObject(fd);
    data.occurredAt = withSaoPauloOffset(data.occurredAt);
    await getDb().transaction((tx) => addActivity(tx, actor, data as never));
    revalidatePath("/", "layout");
    return { ok: true, message: "Registro salvo no histórico." };
  });
}
