import { redirect } from "next/navigation";
import { getDb } from "@/server/db/client";
import { startMicrosoftAuth, msConfigured } from "@/server/integrations/microsoft/oauth";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!msConfigured()) redirect("/login?erro=microsoft");
  redirect(await startMicrosoftAuth(getDb(), "login", null));
}
