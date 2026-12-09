"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, formToObject, type ActionState } from "@/server/web/action";
import { requireId } from "@/server/modules/companies";
import { createTask, updateTask, deleteTask } from "@/server/modules/projects";

export async function createTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => createTask(tx, actor, formToObject(fd) as never));
    revalidatePath("/", "layout");
    return { ok: true, message: "Tarefa criada." };
  });
}

export async function updateTaskFieldAction(id: string, field: "status" | "priority" | "assigneeId" | "dueDate", value: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => updateTask(tx, actor, requireId(id, "tarefa"), { [field]: value } as never));
    revalidatePath("/", "layout");
  });
}

export async function deleteTaskAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => deleteTask(tx, actor, requireId(id, "tarefa")));
    revalidatePath("/", "layout");
  });
}
