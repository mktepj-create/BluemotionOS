import Link from "next/link";
import { and, eq, isNull } from "drizzle-orm";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { contacts } from "@/server/db/schema";
import { listCompaniesLite } from "@/server/modules/companies";
import { listStages } from "@/server/modules/crm";
import { listActiveUsersLite } from "@/server/modules/users";
import { can } from "@/server/auth/rbac";
import { EmptyState, ButtonLink, PageHeader, Panel } from "@/components/ui";
import { OpportunityForm } from "../OpportunityForm";

export const metadata = { title: "Nova oportunidade" };

export default async function NewOpportunity({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const actor = await requirePage("crm.edit");
  const { empresa } = await searchParams;
  const db = getDb();
  const [companies, users, stages] = await Promise.all([listCompaniesLite(db, actor), listActiveUsersLite(db), listStages(db)]);
  const valid = companies.some((c) => c.id === empresa) ? empresa : undefined;
  const contactRows = valid ? await db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.companyId, valid), isNull(contacts.deletedAt))) : [];
  if (companies.length === 0) {
    return <EmptyState title="Cadastre o cliente primeiro" description="Toda oportunidade pertence a um cliente ou lead. Cadastre a empresa e volte aqui."
      action={can(actor, "clients.create") && <ButtonLink href="/clientes/novo">Cadastrar cliente</ButtonLink>} />;
  }
  return (
    <>
      <PageHeader title="Nova oportunidade" subtitle={<>O cliente ainda não está cadastrado? <Link className="font-semibold text-motion" href="/clientes/novo">Cadastre-o primeiro</Link>.</>} />
      <Panel>
        <OpportunityForm companies={companies} contacts={contactRows} users={users}
          stages={stages.filter((s) => s.kind === "open").map((s) => ({ key: s.key, name: s.name }))} initial={{ companyId: valid }}
          lockedCompanyName={valid ? companies.find((c) => c.id === valid)?.name : undefined} />
      </Panel>
    </>
  );
}
