import { and, eq, isNull, notExists, sql } from "drizzle-orm";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { companies, projects, proposals } from "@/server/db/schema";
import { listCompaniesLite } from "@/server/modules/companies";
import { listActiveUsersLite } from "@/server/modules/users";
import { getProposal } from "@/server/modules/proposals";
import { can } from "@/server/auth/rbac";
import { ButtonLink, EmptyState, PageHeader, Panel } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { ProjectForm } from "../ProjectForm";

export const metadata = { title: "Novo projeto" };

export default async function NewProject({ searchParams }: { searchParams: Promise<{ proposta?: string; empresa?: string }> }) {
  const actor = await requirePage("projects.edit");
  const sp = await searchParams;
  const db = getDb();
  const [companyList, users] = await Promise.all([listCompaniesLite(db, actor), listActiveUsersLite(db)]);
  if (companyList.length === 0) return <EmptyState title="Cadastre o cliente primeiro" action={can(actor, "clients.create") && <ButtonLink href="/clientes/novo">Cadastrar cliente</ButtonLink>} />;

  // Proposta aceita informada: tudo vem dela (cliente, título, valor contratado).
  if (sp.proposta && can(actor, "proposals.view")) {
    const full = await getProposal(db, actor, sp.proposta).catch(() => null);
    if (full && full.proposal.status === "accepted") {
      return (
        <>
          <PageHeader title="Novo projeto a partir da proposta" subtitle={`Proposta #${full.proposal.number} aceita por ${full.company.name}.`} />
          <Panel>
            <ProjectForm companies={[]} proposals={[]} users={users} lockedCompanyName={full.company.name}
              lockedProposalLabel={`#${full.proposal.number} — ${full.proposal.title} (${formatBRL(full.totals.totalCents)})`}
              initial={{ name: full.proposal.title, companyId: full.company.id, proposalId: full.proposal.id, status: "planning", ownerId: actor.userId }} />
          </Panel>
        </>
      );
    }
  }

  const accepted = can(actor, "proposals.view")
    ? await db.select({ id: proposals.id, number: proposals.number, title: proposals.title, companyName: companies.name }).from(proposals).innerJoin(companies, eq(companies.id, proposals.companyId))
        .where(and(eq(proposals.status, "accepted"), isNull(proposals.deletedAt), notExists(db.select({ x: sql`1` }).from(projects).where(and(eq(projects.proposalId, proposals.id), isNull(projects.deletedAt))))))
    : [];
  const preset = companyList.find((c) => c.id === sp.empresa);
  return (
    <>
      <PageHeader title="Novo projeto" subtitle={accepted.length ? "Se o projeto vem de uma proposta aceita, selecione-a para trazer o valor contratado." : undefined} />
      <Panel>
        <ProjectForm companies={companyList} users={users} proposals={accepted.map((p) => ({ id: p.id, label: `#${p.number} — ${p.companyName}: ${p.title}` }))}
          lockedCompanyName={preset?.name} initial={{ companyId: preset?.id, ownerId: actor.userId }} />
      </Panel>
    </>
  );
}
