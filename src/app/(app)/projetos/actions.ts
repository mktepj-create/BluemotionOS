"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, formToObject, type ActionState } from "@/server/web/action";
import { requireId } from "@/server/modules/companies";
import { createProject, updateProject } from "@/server/modules/projects";

export async function saveProjectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await runAction(async (actor) => {
    const data = formToObject(fd);
    const id = data.id ? requireId(data.id, "projeto") : null;
    delete data.id;
    data.memberIds = (data.memberIds as string[] | undefined) ?? [];
    const row = id
      ? await getDb().transaction((tx) => updateProject(tx, actor, id, data as never))
      : await getDb().transaction((tx) => createProject(tx, actor, data as never));
    revalidatePath("/", "layout");
    return { ok: true, data: { id: row.id } };
  });
  if (r?.ok) redirect(`/projetos/${r.data?.id as string}`);
  return r;
}

export async function setProjectStatusAction(id: string, status: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => updateProject(tx, actor, requireId(id, "projeto"), { status: status as never }));
    revalidatePath("/", "layout");
  });
}
