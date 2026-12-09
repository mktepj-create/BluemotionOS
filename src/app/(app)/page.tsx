import Link from "next/link";
import { AlertTriangle, Clock, ShieldCheck, TrendingDown, CalendarClock, Sparkles } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getAttentionItems, getDashboard, type Period } from "@/server/modules/dashboard";
import { can } from "@/server/auth/rbac";
import { Panel, Stat, cx, ButtonLink, Notice } from "@/components/ui";
import { formatBRL, formatPercent, BUSINESS_LINES } from "@/lib/format";

export const metadata = { title: "Visão geral" };

const PERIODS: { key: Period; label: string }[] = [
  { key: "7d", label: "7 dias" }, { key: "30d", label: "30 dias" }, { key: "90d", label: "90 dias" }, { key: "month", label: "Este mês" }, { key: "year", label: "Este ano" },
];
const KIND_ICON = { task_overdue: AlertTriangle, proposal_no_reply: Clock, next_action_due: CalendarClock, stale_opportunity: TrendingDown, approval_pending: ShieldCheck } as const;

function greeting() {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const actor = await requirePage("dashboard.view");
  const sp = await searchParams;
  const period = (PERIODS.find((p) => p.key === sp.periodo)?.key ?? "30d") as Period;
  const db = getDb();
  const [d, attention] = await Promise.all([getDashboard(db, actor, period), getAttentionItems(db, actor)]);
  const firstName = actor.name.split(" ")[0];
  const todayRaw = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
  const today = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1);
  const maxFunnel = Math.max(1, ...(d.commercial?.funnel.map((f) => f.n) ?? [1]));
  const empty = (d.commercial?.openOpportunities ?? 0) === 0 && (d.operational?.activeProjects ?? 0) === 0 && d.tasks.open === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-ink-3">{today}</p>
          <h1 className="text-[28px] font-semibold leading-tight">{greeting()}, {firstName}.</h1>
        </div>
        <nav aria-label="Período" className="flex max-w-full overflow-x-auto rounded-full border border-line bg-panel p-1 text-[13px]">
          {PERIODS.map((p) => (
            <Link key={p.key} href={`/?periodo=${p.key}`} aria-current={p.key === period ? "true" : undefined}
              className={cx("whitespace-nowrap rounded-full px-3 py-1 font-semibold", p.key === period ? "bg-studio text-white" : "text-ink-2 hover:text-ink")}>{p.label}</Link>
          ))}
        </nav>
      </div>

      {empty && (
        <Notice>
          Ainda não há dados de operação. Comece cadastrando um cliente em <Link className="font-semibold text-motion" href="/clientes/novo">Clientes</Link>
          {can(actor, "crm.edit") && <> ou abrindo uma oportunidade em <Link className="font-semibold text-motion" href="/comercial">Comercial</Link></>}. Todos os indicadores abaixo são calculados a partir do que for registrado no sistema.
        </Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title="Precisa de você agora" padded={false}
            action={can(actor, "jarvis.use") ? <ButtonLink variant="ghost" href={`/jarvis?q=${encodeURIComponent("Analise a operação de hoje e me diga as 3 prioridades, com a origem dos dados.")}`}><Sparkles size={15} />Pedir análise ao Jarvis</ButtonLink> : null}>
            {attention.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-2">Nada pendente: sem tarefas atrasadas, propostas paradas ou aprovações aguardando.</p>
            ) : (
              <ul>
                {attention.map((a, i) => {
                  const Icon = KIND_ICON[a.kind as keyof typeof KIND_ICON] ?? AlertTriangle;
                  return (
                    <li key={i} className="border-b border-line last:border-0">
                      <Link href={a.href} className="flex items-start gap-3 px-5 py-3 hover:bg-canvas">
                        <span className={cx("mt-0.5 rounded-md p-1.5", a.severity === "high" ? "bg-rec-soft text-rec" : a.severity === "medium" ? "bg-pending-soft text-pending" : "bg-canvas text-ink-3")}><Icon size={15} /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{a.title}</span>
                          <span className="block text-[13px] text-ink-2">{a.detail}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {d.commercial && (
            <Panel title="Funil comercial" action={<Link href="/comercial" className="text-sm font-semibold text-motion">Abrir funil</Link>}>
              <ol className="space-y-2.5">
                {d.commercial.funnel.map((f) => (
                  <li key={f.name} className="grid grid-cols-[minmax(110px,170px)_1fr_auto] items-center gap-3 text-sm">
                    <span className="truncate text-ink-2">{f.name}</span>
                    <span className="h-2 rounded-full bg-canvas"><span className="block h-2 rounded-full bg-motion" style={{ width: `${(f.n / maxFunnel) * 100}%`, minWidth: f.n ? 6 : 0 }} /></span>
                    <span className="text-right tabular sm:w-32"><b className="font-semibold">{f.n}</b>{f.value !== null && f.n > 0 && <span className="hidden text-ink-3 sm:inline"> · {formatBRL(f.value)}</span>}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>

        <div className="space-y-6">
          {d.commercial && (
            <Panel title="Comercial">
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                <Stat label="Leads" value={d.commercial.leads} />
                <Stat label="Oportunidades abertas" value={d.commercial.openOpportunities} note={d.commercial.pipelineValueCents !== null ? formatBRL(d.commercial.pipelineValueCents) : undefined} />
                <Stat label="Negócios fechados" value={d.commercial.wonCount} note={d.commercial.wonValueCents !== null ? formatBRL(d.commercial.wonValueCents) : "no período"} tone={d.commercial.wonCount ? "done" : undefined} />
                <Stat label="Taxa de conversão" value={formatPercent(d.commercial.conversionRate, 0)} note={`${d.commercial.wonCount} ganhos · ${d.commercial.lostCount} perdidos`} />
                <Stat label="Propostas enviadas" value={d.commercial.proposalsSent} note="no período" />
                {d.commercial.forecastCents !== null && <Stat label="Previsão ponderada" value={formatBRL(d.commercial.forecastCents)} note="valor × probabilidade" />}
              </div>
            </Panel>
          )}
          {d.financial && (
            <Panel title="Contratado">
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                <Stat label="Propostas aceitas" value={formatBRL(d.financial.contractedCents)} note={`${d.financial.contractedCount} no período`} />
                <Stat label="Aguardando cliente" value={formatBRL(d.financial.awaitingResponseCents)} note={`${d.financial.awaitingResponseCount} proposta(s)`} tone={d.financial.awaitingResponseCount ? "pending" : undefined} />
              </div>
              <p className="mt-4 text-xs text-ink-3">Faturamento, contas e fluxo de caixa realizados dependem da integração com o sistema financeiro atual (pendente).</p>
            </Panel>
          )}
          <Panel title="Operação">
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              {d.operational && <Stat label="Projetos ativos" value={d.operational.activeProjects} note={d.operational.activeByLine.map((l) => `${BUSINESS_LINES[l.line]} ${l.n}`).join(" · ") || undefined} />}
              {d.operational && <Stat label="Projetos com prazo vencido" value={d.operational.lateProjects} tone={d.operational.lateProjects ? "rec" : undefined} />}
              <Stat label="Tarefas atrasadas" value={d.tasks.overdue} tone={d.tasks.overdue ? "rec" : undefined} note={`${d.tasks.open} abertas · ${d.tasks.dueToday} para hoje`} />
              <Stat label="Sem responsável" value={d.tasks.unassigned} tone={d.tasks.unassigned ? "pending" : undefined} note={`${d.tasks.doneInPeriod} concluídas no período`} />
            </div>
          </Panel>
          {d.clients && (
            <Panel title="Clientes">
              <div className="grid grid-cols-3 gap-4">
                <Stat label="Ativos" value={d.clients.active} />
                <Stat label="Inativos" value={d.clients.inactive} />
                <Stat label="Estratégicos" value={d.clients.strategic} />
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
