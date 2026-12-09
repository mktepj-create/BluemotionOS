"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getDb } from "@/server/db/client";
import { login } from "@/server/auth/session";
import { setSessionCookie, clientIp } from "@/server/web/session";
import { rateLimit } from "@/server/web/rate-limit";

export async function loginAction(_: unknown, fd: FormData) {
  const email = String(fd.get("email") ?? "");
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { ok: false, message: "Informe e-mail e senha." };
  const ip = await clientIp();
  if (!rateLimit(`login:${ip ?? "?"}`, 20, 15 * 60_000)) return { ok: false, message: "Muitas tentativas deste endereço. Aguarde alguns minutos." };
  const ua = (await headers()).get("user-agent");
  const r = await getDb().transaction((tx) => login(tx, email, password, { ip, userAgent: ua }));
  if (!r.ok) return { ok: false, message: r.message };
  await setSessionCookie(r.token, r.expiresAt);
  const next = String(fd.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}
