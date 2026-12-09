import Link from "next/link";
import { Bot, User } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listApprovals, getPolicy } from "@/server/modules/approvals";
import { can } from "@/server/auth/rbac";
import type { Permission } from "@/server/auth/permissions";
import { Badge, EmptyState, PageHeader, Panel, Tabs } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { formatBRL, formatDateTime } from "@/lib/format";
import { cancelApprovalAction, decideAction } from "./actions";
import { DecisionButtons } from "../propostas/[id]/Buttons";

export const metadata = { title: "Aprovações" };
const STATUS: Record<string, { label: string; tone: "pending" | "done" | "rec" | "neutral" | "motion" }> = {
  pending: { label: "Aguardando", tone: "pending" }, approved: { label: "Aprovada", tone: "done" }, executed: { label: "Aprovada e executada", tone: "done" },
  rejected: { label: "Rejeitada", tone: "rec" }, failed: { label: "Falhou ao executar", tone: "rec" }, cancelled: { label: "Cancelada", tone: "neutral" },
};
const AGENT: Record<string, string> = { jarvis: "Jarvis", comercial: "Agente Comercial", ceo: "Agente CEO", marketing: "Agente de Marketing", operacoes: "Agente de Operações", financeiro: "Agente Financeiro" };

function entityLink(type: string | null, id: string | null) {
  if (!type || !id) return null;
  const base = { proposal: "/propostas", project: "/projetos", company: "/clientes", opportunity: "/comercial" }[type];
  return base ? `${base}/${id}` : null;
}

export default async function Approvals({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const actor = await requirePage("approvals.view");
  const { aba } = await searchParams;
  const tab = aba === "historico" ? "historico" : "pendentes";
  const db = getDb();
  const [pending, history] = await Promise.all([listApprovals(db, actor, { status: "pending" }), tab === "historico" ? listApprovals(db, actor, { status: "history" }) : Promise.resolve([])]);
  const rows = tab === "pendentes" ? pending : history;
  const perms = new Map<string, boolean>();
  for (const r of rows) if (!perms.has(r.actionType)) perms.set(r.actionType, can(actor, (await getPolicy(db, r.actionType)).approverPermission as Permission));

  return (
    <>
      <PageHeader title="Aprovações" subtitle="Ações que exigem decisão humana: propostas, e-mails externos, convites e ações sensíveis preparadas pelo Jarvis." />
      <Tabs current={tab} items={[{ key: "pendentes", label: "Pendentes", href: "/aprovacoes", count: pending.length }, { key: "historico", label: "Histórico", href: "/aprovacoes?aba=historico" }]} />
      {rows.length === 0 ? <EmptyState title={tab === "pendentes" ? "Nada aguardando decisão" : "Sem histórico ainda"} /> : (
        <div className="space-y-4">
          {rows.map((a) => {
            const link = entityLink(a.entityType, a.entityId);
            const payload = a.payload as Record<string, unknown>;
            const recipients = Array.isArray(a.recipients) ? (a.recipients as string[]) : [];
            return (
              <Panel key={a.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{a.title}<Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge></p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
                      <span className="inline-flex items-center gap-1"><User size={13} />{a.requesterName ?? "Sistema"}</span>
                      {a.preparedByAgent && <span className="inline-flex items-center gap-1"><Bot size={13} />{AGENT[a.preparedByAgent] ?? a.preparedByAgent}</span>}
                      <span>{formatDateTime(a.createdAt)}</span>
                      {link && <Link href={link} className="font-semibold text-motion">Abrir registro</Link>}
                    </p>
                  </div>
                  {a.costCents !== null && <p className="font-display text-lg font-semibold tabular">{formatBRL(a.costCents)}</p>}
                </div>
                {a.summary && <p className="mt-3 text-sm">{a.summary}</p>}
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  {a.consequences && <div><dt className="text-xs font-semibold text-ink-3">Consequência</dt><dd>{a.consequences}</dd></div>}
                  {recipients.length > 0 && <div><dt className="text-xs font-semibold text-ink-3">Destinatários</dt><dd className="break-words">{recipients.join(", ")}</dd></div>}
                  {a.decisionNote && <div><dt className="text-xs font-semibold text-ink-3">Observação da decisão</dt><dd>{a.decisionNote}</dd></div>}
                </dl>
                {payload && Object.keys(payload).length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-semibold text-ink-2">Dados envolvidos</summary>
                    <pre className="mt-2 max-h-72 overflow-auto rounded-[var(--radius-control)] bg-canvas p-3 text-[12px] leading-relaxed">{JSON.stringify(payload, null, 2)}</pre>
                  </details>
                )}
                {a.status === "pending" && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                    {perms.get(a.actionType)
                      ? <DecisionButtons approve={decideAction.bind(null, a.id, "approve")} reject={decideAction.bind(null, a.id, "reject")} />
                      : <span className="text-sm text-ink-3">Você não tem permissão para decidir este tipo de ação.</span>}
                    {a.requestedBy === actor.userId && <ActionButton variant="ghost" action={cancelApprovalAction.bind(null, a.id)} confirm="Cancelar esta solicitação?">Cancelar solicitação</ActionButton>}
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
