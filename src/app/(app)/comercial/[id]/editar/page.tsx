import { and, eq, isNull } from "drizzle-orm";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { contacts } from "@/server/db/schema";
import { getOpportunity } from "@/server/modules/crm";
import { listActiveUsersLite } from "@/server/modules/users";
import { PageHeader, Panel } from "@/components/ui";
import { OpportunityForm } from "../../OpportunityForm";

export const metadata = { title: "Editar oportunidade" };

export default async function EditOpportunity({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("crm.edit");
  const { id } = await params;
  const db = getDb();
  const [o, users] = await Promise.all([getOpportunity(db, actor, id), listActiveUsersLite(db)]);
  const contactRows = await db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.companyId, o.company.id), isNull(contacts.deletedAt)));
  const opp = o.opportunity;
  return (
    <>
      <PageHeader title={`Editar oportunidade #${opp.number}`} subtitle={o.company.name} />
      <Panel>
        <OpportunityForm companies={[]} contacts={contactRows} users={users} initial={{
          id: opp.id, title: opp.title, companyId: opp.companyId, contactId: opp.contactId, ownerId: opp.ownerId, source: opp.source, businessLines: opp.businessLines,
          estimatedValue: opp.estimatedValueCents !== null ? (opp.estimatedValueCents / 100).toFixed(2).replace(".", ",") : "",
          probability: opp.probability, expectedCloseDate: opp.expectedCloseDate, nextAction: opp.nextAction, nextActionDate: opp.nextActionDate,
        }} />
      </Panel>
    </>
  );
}
