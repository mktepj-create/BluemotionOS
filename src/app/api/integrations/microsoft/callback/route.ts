import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { handleMicrosoftCallback } from "@/server/integrations/microsoft/oauth";
import { createSession } from "@/server/auth/session";
import { setSessionCookie, clientIp } from "@/server/web/session";
import { logger } from "@/server/logger";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (url.searchParams.get("error") || !code || !state) redirect("/configuracoes/integracoes?erro=recusado");
  let target = "/configuracoes/integracoes?ok=1";
  try {
    const db = getDb();
    const r = await db.transaction((tx) => handleMicrosoftCallback(tx, code!, state!));
    if (r.purpose === "login") {
      const s = await createSession(db, r.userId, { ip: await clientIp(), userAgent: req.headers.get("user-agent") });
      await setSessionCookie(s.token, s.expiresAt);
      target = "/";
    }
  } catch (e) {
    logger.warn({ err: (e as Error).message }, "callback Microsoft falhou");
    target = "/login?erro=microsoft";
  }
  redirect(target);
}
