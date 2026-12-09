import { redirect } from "next/navigation";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getProposal, listServices } from "@/server/modules/proposals";
import { can } from "@/server/auth/rbac";
import { PageHeader, Panel } from "@/components/ui";
import { ProposalEditor } from "../../ProposalEditor";
import { editorContext } from "../../shared";

export const metadata = { title: "Editar proposta" };

export default async function EditProposal({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("proposals.edit");
  const { id } = await params;
  const db = getDb();
  const full = await getProposal(db, actor, id);
  if (full.proposal.status !== "draft") redirect(`/propostas/${id}`);
  const [{ contactRows, oppRows }, services] = await Promise.all([editorContext(full.company.id), listServices(db, actor)]);
  const p = full.proposal;
  return (
    <>
      <PageHeader title={`Editar proposta #${p.number}`} subtitle={full.company.name} />
      <Panel>
        <ProposalEditor companyId={full.company.id} contacts={contactRows} opportunities={oppRows} services={services} canSeeCosts={can(actor, "proposals.view_costs")}
          initial={{
            id: p.id, title: p.title, introduction: p.introduction, validUntil: p.validUntil, deliveryTerms: p.deliveryTerms, paymentTerms: p.paymentTerms, notes: p.notes,
            discountCents: p.discountCents, contactId: p.contactId, opportunityId: p.opportunityId,
            items: full.items.map((i) => ({ serviceId: i.serviceId, section: i.section, unit: i.unit, description: i.description, quantity: i.quantity, unitPriceCents: i.unitPriceCents, unitCostCents: i.unitCostCents, discountCents: i.discountCents })),
          }} />
      </Panel>
    </>
  );
}
