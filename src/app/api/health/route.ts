import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
export const dynamic = "force-dynamic";
/** Verificação de saúde para monitoramento (não expõe dados). */
export async function GET() {
  try { await getDb().execute(sql`select 1`); return Response.json({ status: "ok", db: "ok", at: new Date().toISOString() }); }
  catch { return Response.json({ status: "degraded", db: "error" }, { status: 503 }); }
}
