import Link from "next/link";
import { Star, Pencil, Plus, FileText, KanbanSquare, Sparkles, Mail, Phone, Globe, AtSign } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getCompanyProfile } from "@/server/modules/companies";
import { can } from "@/server/auth/rbac";
import { Badge, ButtonLink, EmptyState, KeyValues, Panel, Stat } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { ACTIVITY_TYPES, BUSINESS_LINES, COMPANY_STATUS, PROJECT_STATUS, PROPOSAL_STATUS, TASK_STATUS, formatBRL, formatCNPJ, formatDate, formatDateTime } from "@/lib/format";
import { deleteCompanyAction, deleteContactAction } from "../actions";
import { ActivityForm, ContactForm } from "./forms";

export const metadata = { title: "Cliente" };
const statusTone = { lead: "motion", client: "done", inactive: "neutral", lost: "rec" } as const;
const propTone: Record<string, "neutral" | "motion" | "pending" | "done" | "rec"> = { draft: "neutral", pending_approval: "pending", approved: "motion", sent: "motion", accepted: "done", rejected: "rec", expired: "neutral", cancelled: "neutral" };

export default async function ClientProfile({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("clients.view");
  const { id } = await params;
  const p = await getCompanyProfile(getDb(), actor, id);
  const c = p.company;
  const s = p.summary;
  const ask = encodeURIComponent(`Faça um resumo do cliente ${c.name}: o que já contratou, o que está pendente e se há oportunidade de ampliar o contrato.`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-ink-3"><Link href="/clientes" className="hover:text-ink">Clientes</Link> /</p>
          <h1 className="flex flex-wrap items-center gap-2 text-[26px] font-semibold leading-tight">
            {c.name}
            {c.isStrategic && <Star size={18} className="fill-pending text-pending" aria-label="Cliente estratégico" />}
            <Badge tone={statusTone[c.status]}>{COMPANY_STATUS[c.status]}</Badge>
          </h1>
          <p className="mt-1 text-sm text-ink-2">{[c.segment, [c.city, c.state].filter(Boolean).join(" / "), c.ownerName && `Responsável: ${c.ownerName}`].filter(Boolean).join(" · ") || "Sem segmento ou cidade informados"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(actor, "jarvis.use") && <ButtonLink variant="ghost" href={`/jarvis?q=${ask}`}><Sparkles size={15} />Perguntar ao Jarvis</ButtonLink>}
          {can(actor, "crm.edit") && <ButtonLink variant="secondary" href={`/comercial/nova?empresa=${c.id}`}><KanbanSquare size={15} />Oportunidade</ButtonLink>}
          {can(actor, "proposals.edit") && <ButtonLink variant="secondary" href={`/propostas/nova?empresa=${c.id}`}><FileText size={15} />Proposta</ButtonLink>}
          {can(actor, "clients.edit") && <ButtonLink href={`/clientes/${c.id}/editar`}><Pencil size={15} />Editar</ButtonLink>}
        </div>
      </div>

      <Panel>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Total contratado" value={s.totalContractedCents === null ? "—" : formatBRL(s.totalContractedCents)} note={s.totalContractedCents === null ? "sem permissão para valores" : `${s.acceptedProposals} proposta(s) aceita(s)`} />
          <Stat label="Oportunidades abertas" value={s.openOpportunities} />
          <Stat label="Projetos ativos" value={s.activeProjects} />
          <Stat label="Pendências" value={p.pendingTasks.length} tone={p.pendingTasks.some((t) => t.dueDate && t.dueDate < new Date().toISOString().slice(0, 10)) ? "rec" : undefined} note="tarefas abertas" />
          <Stat label="Última reunião" value={s.lastMeeting ? formatDate(s.lastMeeting.occurredAt) : "—"} note={s.lastMeeting?.subject} />
          <Stat label="Frentes contratadas" value={s.businessLines.length || "—"} note={s.businessLines.map((l) => BUSINESS_LINES[l]).join(", ") || undefined} />
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title="Histórico de relacionamento">
            {can(actor, "crm.edit") && <div className="mb-6 rounded-[var(--radius-control)] bg-canvas/70 p-4"><ActivityForm companyId={c.id} contacts={p.contacts.map((x) => ({ id: x.id, name: x.name }))} /></div>}
            {p.activities.length === 0 ? <p className="text-sm text-ink-2">Nenhum registro ainda. Reuniões, ligações e mudanças de etapa aparecem aqui.</p> : (
              <ol className="relative space-y-4 border-l border-line pl-5">
                {p.activities.map((a) => (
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

          {(can(actor, "crm.view") || can(actor, "proposals.view")) && (
            <div className="grid gap-6 lg:grid-cols-2">
              {can(actor, "crm.view") && (
                <Panel title="Oportunidades" padded={false}>
                  {p.opportunities.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nenhuma oportunidade visível.</p> : (
                    <ul>{p.opportunities.map((o) => (
                      <li key={o.id} className="border-b border-line last:border-0">
                        <Link href={`/comercial/${o.id}`} className="block px-5 py-3 hover:bg-canvas">
                          <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{o.title}</span><Badge tone={o.stageKind === "won" ? "done" : o.stageKind === "lost" ? "rec" : "motion"}>{o.stage}</Badge></span>
                          <span className="text-[13px] text-ink-2">{formatBRL(o.estimatedValueCents)}{o.nextAction && ` · Próximo: ${o.nextAction}${o.nextActionDate ? ` (${formatDate(o.nextActionDate)})` : ""}`}</span>
                        </Link>
                      </li>
                    ))}</ul>
                  )}
                </Panel>
              )}
              {can(actor, "proposals.view") && (
                <Panel title="Propostas" padded={false}>
                  {p.proposals.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nenhuma proposta.</p> : (
                    <ul>{p.proposals.map((o) => (
                      <li key={o.id} className="border-b border-line last:border-0">
                        <Link href={`/propostas/${o.id}`} className="block px-5 py-3 hover:bg-canvas">
                          <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">#{o.number} {o.title}</span><Badge tone={propTone[o.status]}>{PROPOSAL_STATUS[o.status]}</Badge></span>
                          <span className="text-[13px] text-ink-2 tabular">{formatBRL(Number(o.totalCents))} · {formatDate(o.createdAt)}</span>
                        </Link>
                      </li>
                    ))}</ul>
                  )}
                </Panel>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Dados cadastrais">
            <KeyValues items={[
              { label: "Razão social", value: c.legalName },
              { label: "CNPJ", value: c.cnpj ? formatCNPJ(c.cnpj) : null },
              { label: "Origem", value: c.source },
              { label: "Cadastrado em", value: formatDate(c.createdAt) },
            ]} />
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {c.email && <a className="inline-flex items-center gap-1.5 text-motion" href={`mailto:${c.email}`}><Mail size={14} />{c.email}</a>}
              {c.phone && <a className="inline-flex items-center gap-1.5 text-motion" href={`tel:${c.phone}`}><Phone size={14} />{c.phone}</a>}
              {c.website && <span className="inline-flex items-center gap-1.5 text-ink-2"><Globe size={14} />{c.website}</span>}
              {c.instagram && <span className="inline-flex items-center gap-1.5 text-ink-2"><AtSign size={14} />{c.instagram.replace(/^@/, "")}</span>}
            </div>
            {c.notes && <p className="mt-4 whitespace-pre-line rounded-[var(--radius-control)] bg-canvas p-3 text-sm text-ink-2">{c.notes}</p>}
          </Panel>

          <Panel title="Contatos" padded={false}>
            {p.contacts.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nenhum contato cadastrado.</p> : (
              <ul>{p.contacts.map((ct) => (
                <li key={ct.id} className="flex items-start justify-between gap-3 border-b border-line px-5 py-3 last:border-0">
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold">{ct.name}{ct.isPrimary && <Badge tone="motion" className="ml-2">Principal</Badge>}</p>
                    <p className="text-[13px] text-ink-2">{[ct.roleTitle, ct.email, ct.phone].filter(Boolean).join(" · ") || "—"}</p>
                  </div>
                  {can(actor, "clients.delete") && <ActionButton variant="ghost" action={deleteContactAction.bind(null, ct.id)} confirm={`Remover o contato ${ct.name}?`}>Remover</ActionButton>}
                </li>
              ))}</ul>
            )}
            {can(actor, "clients.create") && (
              <details className="border-t border-line px-5 py-3">
                <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-motion"><Plus size={15} />Adicionar contato</summary>
                <div className="pt-4"><ContactForm companyId={c.id} /></div>
              </details>
            )}
          </Panel>

          {can(actor, "projects.view") && (
            <Panel title="Projetos" padded={false}>
              {p.projects.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nenhum projeto.</p> : (
                <ul>{p.projects.map((pr) => (
                  <li key={pr.id} className="border-b border-line last:border-0">
                    <Link href={`/projetos/${pr.id}`} className="block px-5 py-3 hover:bg-canvas">
                      <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">#{pr.number} {pr.name}</span><Badge tone={pr.status === "done" ? "done" : pr.status === "active" ? "motion" : "neutral"}>{PROJECT_STATUS[pr.status]}</Badge></span>
                      <span className="text-[13px] text-ink-2">{BUSINESS_LINES[pr.businessLine]}{pr.dueDate && ` · entrega ${formatDate(pr.dueDate)}`}{pr.contractedValueCents !== null && ` · ${formatBRL(pr.contractedValueCents)}`}</span>
                    </Link>
                  </li>
                ))}</ul>
              )}
            </Panel>
          )}

          <Panel title="Entregas e tarefas pendentes" padded={false}>
            {p.pendingTasks.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nada pendente.</p> : (
              <ul>{p.pendingTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 border-b border-line px-5 py-2.5 text-sm last:border-0">
                  <span className="min-w-0 truncate">{t.title}</span>
                  <span className="shrink-0 text-[13px] text-ink-2">{TASK_STATUS[t.status]}{t.dueDate && ` · ${formatDate(t.dueDate)}`}{t.assignee && ` · ${t.assignee.split(" ")[0]}`}</span>
                </li>
              ))}</ul>
            )}
          </Panel>

          {can(actor, "clients.delete") && (
            <div className="flex justify-end">
              <ActionButton variant="danger" action={deleteCompanyAction.bind(null, c.id)} confirm={`Excluir ${c.name}? O histórico fica guardado na auditoria. Clientes com projetos em andamento não podem ser excluídos.`}>Excluir cliente</ActionButton>
            </div>
          )}
        </div>
      </div>
      {p.activities.length === 0 && p.contacts.length === 0 && <EmptyState title="Ficha recém-criada" description="Adicione contatos e registre o primeiro contato comercial para começar o histórico deste cliente." />}
    </div>
  );
}
