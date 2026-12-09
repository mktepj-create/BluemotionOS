import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { contacts, opportunities, pipelineStages } from "@/server/db/schema";

/** Dados do cliente necessários para o editor (contatos e oportunidades abertas). */
export async function editorContext(companyId: string) {
  const db = getDb();
  const [contactRows, oppRows] = await Promise.all([
    db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.companyId, companyId), isNull(contacts.deletedAt))),
    db.select({ id: opportunities.id, title: opportunities.title }).from(opportunities).innerJoin(pipelineStages, eq(pipelineStages.id, opportunities.stageId))
      .where(and(eq(opportunities.companyId, companyId), isNull(opportunities.deletedAt), eq(pipelineStages.kind, "open"))),
  ]);
  return { contactRows, oppRows };
}

