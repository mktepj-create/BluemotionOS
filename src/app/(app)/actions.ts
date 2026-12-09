"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { logout, SESSION_COOKIE } from "@/server/auth/session";
import { markRead } from "@/server/modules/notifications";
import { runAction } from "@/server/web/action";

export async function logoutAction() {
  const jar = await cookies();
  await logout(getDb(), jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

export async function markNotificationsRead(id?: string) {
  return runAction(async (actor) => { await markRead(getDb(), actor, id); revalidatePath("/", "layout"); });
}
