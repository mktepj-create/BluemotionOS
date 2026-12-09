import Link from "next/link";
import { Plus, Package } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listProposals } from "@/server/modules/proposals";
import { can } from "@/server/auth/rbac";
import { Badge, ButtonLink, EmptyState, PageHeader, Table, Tabs, td, th } from "@/components/ui";
import { PROPOSAL_STATUS, PROPOSAL_TONE, formatBRL, formatDate, todayISO } from "@/lib/format";

export const metadata = { title: "Propostas" };
const GROUPS: Record<string, { label: string; statuses?: string[] }> = {
  andamento: { label: "Em andamento", statuses: ["draft", "pending_approval", "approved", "sent"] },
  aceitas: { label: "Aceitas", statuses: ["accepted"] },
  encerradas: { label: "Recusadas e canceladas", statuses: ["rejected", "expired", "cancelled"] },
  todas: { label: "Todas" },
};

export default async function Proposals({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const actor = await requirePage("proposals.view");
  const { aba } = await searchParams;
  const tab = aba && aba in GROUPS ? aba : "andamento";
  const all = await listProposals(getDb(), actor);
  const rows = GROUPS[tab].statuses ? all.filter((p) => GROUPS[tab].statuses!.includes(p.status)) : all;
  const today = todayISO();
  return (
    <>
      <PageHeader title="Propostas" subtitle="Rascunho → aprovação interna → envio ao cliente → aceite ou recusa → projeto."
        actions={<>
          {(can(actor, "services.manage") || can(actor, "proposals.view")) && <ButtonLink variant="ghost" href="/propostas/servicos"><Package size={15} />Catálogo de serviços</ButtonLink>}
          {can(actor, "proposals.edit") && <ButtonLink href="/propostas/nova"><Plus size={16} />Nova proposta</ButtonLink>}
        </>} />
      <Tabs current={tab} items={Object.entries(GROUPS).map(([k, g]) => ({ key: k, label: g.label, href: `/propostas?aba=${k}`, count: g.statuses ? all.filter((p) => g.statuses!.includes(p.status)).length : all.length }))} />
      {rows.length === 0 ? (
        <EmptyState title={all.length === 0 ? "Nenhuma proposta ainda" : "Nada nesta aba"} description={all.length === 0 ? "Prepare a primeira proposta a partir de um cliente ou de uma oportunidade do funil. O Jarvis também pode montar o rascunho." : undefined}
          action={all.length === 0 && can(actor, "proposals.edit") && <ButtonLink href="/propostas/nova">Preparar proposta</ButtonLink>} />
      ) : (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel">
          <Table>
            <thead><tr><th className={th}>Nº</th><th className={th}>Proposta</th><th className={th}>Cliente</th><th className={th}>Situação</th><th className={th + " text-right"}>Total</th><th className={th}>Validade</th><th className={th}>Atualizada</th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const expired = p.validUntil && p.validUntil < today && ["draft", "pending_approval", "approved", "sent"].includes(p.status);
                return (
                  <tr key={p.id} className="hover:bg-canvas/60">
                    <td className={td + " text-ink-3 tabular"}>#{p.number}</td>
                    <td className={td}><Link href={`/propostas/${p.id}`} className="font-semibold hover:text-motion">{p.title}</Link></td>
                    <td className={td}><Link href={`/clientes/${p.companyId}`} className="text-ink-2 hover:text-motion">{p.companyName}</Link></td>
                    <td className={td}><Badge tone={PROPOSAL_TONE[p.status]}>{PROPOSAL_STATUS[p.status]}</Badge></td>
                    <td className={td + " text-right font-semibold tabular"}>{formatBRL(Number(p.totalCents))}</td>
                    <td className={td + (expired ? " font-semibold text-rec" : " text-ink-2")}>{formatDate(p.validUntil)}{expired && " · vencida"}</td>
                    <td className={td + " text-ink-3"}>{formatDate(p.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
    </>
  );
}
