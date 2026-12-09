import Link from "next/link";
import { Fragment } from "react";
import { groupBySection } from "@/lib/proposal-totals";
import { and, eq, isNull } from "drizzle-orm";
import { Download, Pencil, FolderPlus, Copy } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { approvals, projects } from "@/server/db/schema";
import { getProposal } from "@/server/modules/proposals";
import { getPolicy } from "@/server/modules/approvals";
import { can } from "@/server/auth/rbac";
import type { Permission } from "@/server/auth/permissions";
import { Badge, ButtonLink, KeyValues, Notice, Panel, Table, td, th } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { PROPOSAL_STATUS, PROPOSAL_TONE, formatBRL, formatDate, formatDateTime, formatPercent, todayISO } from "@/lib/format";
import { acceptAction, cancelAction, duplicateAction, markSentAction, rejectAction, submitForApprovalAction } from "../actions";
import { decideAction } from "../../aprovacoes/actions";
import { DecisionButtons, RejectByClientButton } from "./Buttons";

export const metadata = { title: "Proposta" };

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("proposals.view");
  const { id } = await params;
  const db = getDb();
  const full = await getProposal(db, actor, id);
  const p = full.proposal, t = full.totals;
  const [pending] = p.status === "pending_approval"
    ? await db.select().from(approvals).where(and(eq(approvals.entityType, "proposal"), eq(approvals.entityId, id), eq(approvals.status, "pending")))
    : [];
  const policy = pending ? await getPolicy(db, pending.actionType) : null;
  const canDecide = !!policy && can(actor, policy.approverPermission as Permission);
  const [project] = p.status === "accepted" ? await db.select({ id: projects.id, number: projects.number }).from(projects).where(and(eq(projects.proposalId, id), isNull(projects.deletedAt))) : [];
  const edit = can(actor, "proposals.edit"), send = can(actor, "proposals.send");
  const groups = groupBySection(full.items, t.lines.map((l) => l.total));
  const expired = p.validUntil && p.validUntil < todayISO() && ["draft", "pending_approval", "approved", "sent"].includes(p.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-ink-3"><Link href="/propostas" className="hover:text-ink">Propostas</Link> / #{p.number}</p>
          <h1 className="flex flex-wrap items-center gap-2 text-[26px] font-semibold leading-tight">{p.title}<Badge tone={PROPOSAL_TONE[p.status]}>{PROPOSAL_STATUS[p.status]}</Badge></h1>
          <p className="mt-1 text-sm text-ink-2"><Link href={`/clientes/${full.company.id}`} className="font-semibold text-motion">{full.company.name}</Link>
            {full.contact && ` · A/C ${full.contact.name}`}{full.createdByName && ` · Preparada por ${full.createdByName}${p.createdVia === "jarvis" ? " (com o Jarvis)" : ""}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {["approved", "sent", "accepted"].includes(p.status) && <ButtonLink variant="secondary" href={`/propostas/${id}/pdf`} target="_blank" prefetch={false}><Download size={15} />PDF</ButtonLink>}
          {edit && !["accepted"].includes(p.status) && <ActionButton variant="ghost" action={duplicateAction.bind(null, id)}><Copy size={15} />Nova versão</ActionButton>}
          {edit && p.status === "draft" && <ButtonLink href={`/propostas/${id}/editar`}><Pencil size={15} />Editar</ButtonLink>}
        </div>
      </div>

      {expired && <Notice tone="rec">A validade desta proposta venceu em {formatDate(p.validUntil)}. Gere uma nova versão com validade atualizada antes de enviar.</Notice>}

      <Panel title="Próximo passo">
        {p.status === "draft" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-ink-2">Rascunho. Revise itens e valores e envie para aprovação interna. Sem aprovação, a proposta não pode ir ao cliente.</p>
            {edit && <ActionButton variant="primary" action={submitForApprovalAction.bind(null, id)}>Enviar para aprovação</ActionButton>}
            {edit && <ActionButton variant="ghost" action={cancelAction.bind(null, id)} confirm="Cancelar esta proposta?">Cancelar proposta</ActionButton>}
          </div>
        )}
        {p.status === "pending_approval" && (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">Aguardando aprovação interna{pending ? ` desde ${formatDateTime(pending.createdAt)}` : ""}.{pending?.summary && ` ${pending.summary}.`}</p>
            {pending && canDecide && <DecisionButtons approve={decideAction.bind(null, pending.id, "approve")} reject={decideAction.bind(null, pending.id, "reject")} rejectLabel="Devolver para ajustes" rejectField="O que precisa mudar" />}
            {pending && !canDecide && <p className="text-sm text-ink-3">Quem tem a permissão de aprovar propostas foi avisado na <Link className="font-semibold text-motion" href="/aprovacoes">central de aprovações</Link>.</p>}
          </div>
        )}
        {p.status === "approved" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-ink-2">Aprovada internamente{full.approvedByName && ` por ${full.approvedByName}`} em {formatDateTime(p.approvedAt)}. Baixe o PDF, envie ao cliente e registre o envio aqui.</p>
            {send && <ActionButton variant="primary" action={markSentAction.bind(null, id)}>Registrar envio ao cliente</ActionButton>}
          </div>
        )}
        {p.status === "sent" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-ink-2">Enviada em {formatDateTime(p.sentAt)}. Registre a decisão do cliente quando ela chegar.</p>
            {send && <ActionButton variant="primary" action={acceptAction.bind(null, id)} confirm="Confirmar que o cliente ACEITOU a proposta? A oportunidade será marcada como fechada.">Cliente aceitou</ActionButton>}
            {send && <RejectByClientButton action={rejectAction.bind(null, id)} />}
          </div>
        )}
        {p.status === "accepted" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-ink-2">Aceita pelo cliente em {formatDateTime(p.decidedAt)}.{project ? " O projeto já foi criado." : " Crie o projeto para organizar equipe e tarefas."}</p>
            {project ? <ButtonLink href={`/projetos/${project.id}`}>Abrir projeto #{project.number}</ButtonLink>
              : can(actor, "projects.edit") && <ButtonLink href={`/projetos/novo?proposta=${id}`}><FolderPlus size={15} />Criar projeto</ButtonLink>}
          </div>
        )}
        {p.status === "rejected" && <p className="text-sm text-ink-2">Recusada pelo cliente em {formatDateTime(p.decidedAt)}. Motivo: {p.rejectionReason}</p>}
        {p.status === "cancelled" && <p className="text-sm text-ink-2">Proposta cancelada.</p>}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Itens" padded={false}>
          <Table>
            <thead><tr><th className={th}>Descrição</th><th className={th + " text-right"}>Qtd.</th><th className={th + " text-right"}>Unitário</th><th className={th + " text-right"}>Desconto</th><th className={th + " text-right"}>Total</th>{full.canSeeCosts && <th className={th + " text-right"}>Custo</th>}</tr></thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.section ?? "-"}>
                  {g.section && (
                    <tr><td colSpan={full.canSeeCosts ? 6 : 5} className="border-b border-line bg-canvas/70 px-4 py-2 text-[13px] font-semibold">{g.section}
                      <span className="float-right tabular text-ink-2">{formatBRL(g.subtotalCents)}</span></td></tr>
                  )}
                  {g.indices.map((idx) => { const i = full.items[idx]; return (
                <tr key={i.id}>
                  <td className={td}><span className="font-medium">{i.description}</span>{i.serviceCode && <span className="ml-2 text-xs text-ink-3">{i.serviceCode}</span>}</td>
                  <td className={td + " whitespace-nowrap text-right tabular"}>{Number(i.quantity).toLocaleString("pt-BR")}{i.unit && <span className="text-ink-3"> {i.unit}</span>}</td>
                  <td className={td + " text-right tabular"}>{formatBRL(i.unitPriceCents)}</td>
                  <td className={td + " text-right tabular text-ink-2"}>{i.discountCents ? formatBRL(i.discountCents) : "—"}</td>
                  <td className={td + " text-right font-semibold tabular"}>{formatBRL(t.lines[idx]?.total)}</td>
                  {full.canSeeCosts && <td className={td + " text-right tabular text-ink-2"}>{t.lines[idx]?.cost !== null ? formatBRL(t.lines[idx]?.cost) : "—"}</td>}
                </tr>
                  ); })}
                </Fragment>
              ))}
            </tbody>
          </Table>
        </Panel>
        <div className="space-y-6">
          <section className="rounded-[var(--radius-panel)] bg-studio p-5 text-white">
            <p className="text-[13px] text-studio-ink">Subtotal</p><p className="tabular">{formatBRL(t.subtotalCents)}</p>
            {t.discountCents > 0 && <><p className="mt-2 text-[13px] text-studio-ink">Desconto geral</p><p className="tabular">− {formatBRL(t.discountCents)}</p></>}
            <p className="mt-3 text-[13px] text-studio-ink">Total para o cliente</p>
            <p className="font-display text-[28px] font-semibold tabular">{formatBRL(t.totalCents)}</p>
            {full.canSeeCosts && (
              <p className="mt-3 border-t border-studio-3 pt-3 text-sm">
                <span className="text-studio-ink">Margem estimada: </span>
                {t.marginCents !== null ? <b className="tabular">{formatBRL(t.marginCents)} ({formatPercent(t.marginPct)})</b> : <span className="text-studio-ink">custos incompletos</span>}
                <span className="mt-1 block text-[12px] text-studio-ink">Estimativa da proposta — o realizado vem do financeiro.</span>
              </p>
            )}
          </section>
          <Panel title="Condições">
            <KeyValues items={[
              { label: "Validade", value: formatDate(p.validUntil) },
              { label: "Prazo e entrega", value: p.deliveryTerms },
              { label: "Pagamento", value: p.paymentTerms },
              { label: "Observações", value: p.notes },
            ]} />
            {p.introduction && <p className="mt-4 whitespace-pre-line border-t border-line pt-4 text-sm text-ink-2">{p.introduction}</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
