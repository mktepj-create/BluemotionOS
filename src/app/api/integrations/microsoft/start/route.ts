import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { requirePage } from "@/server/web/session";
import { startMicrosoftAuth, msConfigured } from "@/server/integrations/microsoft/oauth";
export const dynamic = "force-dynamic";
export async function GET() {
  const actor = await requirePage("integrations.connect");
  if (!msConfigured()) redirect("/configuracoes/integracoes?erro=nao_configurado");
  redirect(await startMicrosoftAuth(getDb(), "connect", actor.userId));
}
