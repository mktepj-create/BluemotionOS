import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../db/client";
import { validateSession, SESSION_COOKIE } from "../auth/session";
import { actorForUser, can, type Actor } from "../auth/rbac";
import type { Permission } from "../auth/permissions";

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
}

/** Sessão + ator do usuário atual (memoizado por requisição). */
export const getCurrentActor = cache(async (): Promise<Actor | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const db = getDb();
  const s = await validateSession(db, token);
  if (!s) return null;
  return actorForUser(db, s.userId, { ip: await clientIp() });
});

export async function requireActor(): Promise<Actor> {
  const a = await getCurrentActor();
  if (!a) redirect("/login");
  return a;
}

/** Para páginas: sem permissão mostra a tela de acesso negado. */
export async function requirePage(perm: Permission): Promise<Actor> {
  const a = await requireActor();
  if (!can(a, perm)) redirect(`/sem-acesso?p=${encodeURIComponent(perm)}`);
  return a;
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.APP_ENV === "production" || (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/", expires: new Date(Math.max(expiresAt.getTime(), Date.now() + 7 * 86400_000)),
  });
}
