import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listCompaniesLite } from "@/server/modules/companies";
import { listServices } from "@/server/modules/proposals";
import { can } from "@/server/auth/rbac";
import { Button, ButtonLink, EmptyState, Field, PageHeader, Panel, Select } from "@/components/ui";
import { ProposalEditor } from "../ProposalEditor";
import { editorContext } from "../shared";

export const metadata = { title: "Nova proposta" };

export default async function NewProposal({ searchParams }: { searchParams: Promise<{ empresa?: string; oportunidade?: string }> }) {
  const actor = await requirePage("proposals.edit");
  const sp = await searchParams;
  const db = getDb();
  const companies = await listCompaniesLite(db, actor);
  const company = companies.find((c) => c.id === sp.empresa);
  if (companies.length === 0) {
    return <EmptyState title="Cadastre o cliente primeiro" description="Toda proposta pertence a um cliente ou lead." action={can(actor, "clients.create") && <ButtonLink href="/clientes/novo">Cadastrar cliente</ButtonLink>} />;
  }
  if (!company) {
    return (
      <>
        <PageHeader title="Nova proposta" subtitle="Escolha o cliente para carregar contatos, oportunidades e o catálogo." />
        <Panel>
          <form className="flex flex-wrap items-end gap-3">
            <Field label="Cliente" className="min-w-64 flex-1">
              <Select name="empresa" required defaultValue=""><option value="" disabled>Selecione…</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            </Field>
            <Button type="submit">Continuar</Button>
          </form>
        </Panel>
      </>
    );
  }
  const [{ contactRows, oppRows }, services] = await Promise.all([editorContext(company.id), listServices(db, actor)]);
  const opp = oppRows.find((o) => o.id === sp.oportunidade);
  return (
    <>
      <PageHeader title="Nova proposta" subtitle={`Cliente: ${company.name}. Ela nasce como rascunho e só vai ao cliente depois da aprovação interna.`} />
      <Panel>
        <ProposalEditor companyId={company.id} contacts={contactRows} opportunities={oppRows} services={services} canSeeCosts={can(actor, "proposals.view_costs")}
          initial={{ opportunityId: opp?.id ?? null, title: opp?.title }} />
      </Panel>
    </>
  );
}
