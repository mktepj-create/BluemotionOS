import Link from "next/link";
import { FileText, Pencil, Sparkles } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getOpportunity, listStages } from "@/server/modules/crm";
import { listProposals } from "@/server/modules/proposals";
import { can } from "@/server/auth/rbac";
import { and, eq, isNull } from "drizzle-orm";
import { contacts } from "@/server/db/schema";
import { Badge, ButtonLink, KeyValues, Panel } from "@/components/ui";
import { ActionButton, SelectAction } from "@/components/forms";
import { ACTIVITY_TYPES, BUSINESS_LINES, PROPOSAL_STATUS, formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { ActivityForm } from "../../clientes/[id]/forms";
import { deleteOpportunityAction, moveOpportunityAction } from "../actions";
import { LostButton } from "./LostButton";

export const metadata = { title: "Oportunidade" };

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("crm.view");
  const { id } = await params;
  const db = getDb();
  const o = await getOpportunity(db, actor, id);
  const [stages, props, contactRows] = await Promise.all([
    listStages(db),
    can(actor, "proposals.view") ? listProposals(db, actor, { opportunityId: id }) : Promise.resolve([]),
    db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.companyId, o.company.id), isNull(contacts.deletedAt))),
  ]);
  const opp = o.opportunity;
  const editable = can(actor, "crm.edit");
  const lostStage = stages.find((s) => s.kind === "lost");
  const ask = encodeURIComponent(`Sugira a melhor abordagem de follow-up para a oportunidade "${opp.title}" do cliente ${o.company.name}, com base no histórico.`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-ink-3"><Link href="/comercial" className="hover:text-ink">Comercial</Link> / Oportunidade #{opp.number}</p>
          <h1 className="text-[26px] font-semibold leading-tight">{opp.title}</h1>
          <p className="mt-1 text-sm text-ink-2"><Link href={`/clientes/${o.company.id}`} className="font-semibold text-motion">{o.company.name}</Link>{o.owner && ` · Responsável: ${o.owner.name}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can(actor, "jarvis.use") && <ButtonLink variant="ghost" href={`/jarvis?q=${ask}`}><Sparkles size={15} />Sugerir follow-up</ButtonLink>}
          {can(actor, "proposals.edit") && o.stage.kind === "open" && <ButtonLink variant="secondary" href={`/propostas/nova?empresa=${o.company.id}&oportunidade=${opp.id}`}><FileText size={15} />Preparar proposta</ButtonLink>}
          {editable && <ButtonLink href={`/comercial/${opp.id}/editar`}><Pencil size={15} />Editar</ButtonLink>}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title="Etapa do funil">
            <ol className="flex flex-wrap gap-1.5">
              {stages.filter((s) => s.kind === "open" || s.id === opp.stageId || s.kind === "won").map((s) => (
                <li key={s.id}><Badge tone={s.id === opp.stageId ? (s.kind === "won" ? "done" : s.kind === "lost" ? "rec" : "studio") : s.position < o.stage.position ? "motion" : "neutral"}>{s.name}</Badge></li>
              ))}
            </ol>
            {editable && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="text-sm text-ink-2">Mover para</span>
                <SelectAction label="Mover para a etapa" value={o.stage.key}
                  options={stages.filter((s) => s.kind !== "lost").map((s) => ({ value: s.key, label: s.name }))}
                  action={moveOpportunityAction.bind(null, opp.id)} className="h-9 rounded-[var(--radius-control)] border border-line-strong bg-panel px-2 text-sm" />
                {lostStage && o.stage.kind !== "lost" && <LostButton action={moveOpportunityAction.bind(null, opp.id, lostStage.key)} />}
              </div>
            )}
            {opp.lostReason && <p className="mt-3 text-sm text-rec">Motivo da perda: {opp.lostReason}</p>}
          </Panel>

          <Panel title="Histórico">
            {editable && <div className="mb-6 rounded-[var(--radius-control)] bg-canvas/70 p-4"><ActivityForm companyId={o.company.id} opportunityId={opp.id} contacts={contactRows} /></div>}
            {o.activities.length === 0 ? <p className="text-sm text-ink-2">Sem registros.</p> : (
              <ol className="relative space-y-4 border-l border-line pl-5">
                {o.activities.map((a) => (
                  <li key={a.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-panel bg-motion" />
                    <p className="text-[13px] text-ink-3">{formatDateTime(a.occurredAt)} · {ACTIVITY_TYPES[a.type]}{a.user && ` · ${a.user}`}</p>
                    <p className="text-sm font-semibold">{a.subject}</p>
                    {a.body && <p className="mt-0.5 whitespace-pre-line text-sm text-ink-2">{a.body}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Detalhes">
            <KeyValues items={[
              { label: "Valor estimado", value: opp.estimatedValueCents !== null ? formatBRL(opp.estimatedValueCents) : null },
              { label: "Probabilidade", value: opp.probability !== null ? `${opp.probability}%` : null },
              { label: "Previsão de fechamento", value: opp.expectedCloseDate ? formatDate(opp.expectedCloseDate) : null },
              { label: "Origem", value: opp.source },
              { label: "Frentes", value: opp.businessLines.map((b) => BUSINESS_LINES[b]).join(", ") || null },
              { label: "Contato", value: o.contact?.name },
              { label: "Próxima ação", value: opp.nextAction ? `${opp.nextAction}${opp.nextActionDate ? ` — ${formatDate(opp.nextActionDate)}` : ""}` : null },
              { label: "Na etapa desde", value: formatDate(opp.stageChangedAt) },
            ]} />
          </Panel>
          {can(actor, "proposals.view") && (
            <Panel title="Propostas desta oportunidade" padded={false}>
              {props.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nenhuma proposta vinculada.</p> : (
                <ul>{props.map((p) => (
                  <li key={p.id} className="border-b border-line last:border-0">
                    <Link href={`/propostas/${p.id}`} className="flex items-center justify-between gap-2 px-5 py-3 hover:bg-canvas">
                      <span className="min-w-0"><span className="block truncate text-sm font-semibold">#{p.number} {p.title}</span><span className="text-[13px] text-ink-2 tabular">{formatBRL(Number(p.totalCents))}</span></span>
                      <Badge>{PROPOSAL_STATUS[p.status]}</Badge>
                    </Link>
                  </li>
                ))}</ul>
              )}
            </Panel>
          )}
          {can(actor, "crm.delete") && (
            <div className="flex justify-end"><ActionButton variant="danger" action={deleteOpportunityAction.bind(null, opp.id)} confirm="Excluir esta oportunidade? O registro fica na auditoria.">Excluir oportunidade</ActionButton></div>
          )}
        </div>
      </div>
    </div>
  );
}
