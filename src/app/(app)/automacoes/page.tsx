import { desc, eq } from "drizzle-orm";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { automationRuns, automations } from "@/server/db/schema";
import { areAutomationsPaused } from "@/server/modules/settings";
import { can } from "@/server/auth/rbac";
import { Badge, Notice, PageHeader, Panel } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { AutomationControls } from "./AutomationControls";

export const metadata = { title: "Automações" };
const LEVEL = { 1: "Nível 1 · Consultivo", 2: "Nível 2 · Preparatório", 3: "Nível 3 · Execução autorizada", 4: "Nível 4 · Autonomia supervisionada" } as Record<number, string>;
const RUN_TONE = { success: "done", failed: "rec", skipped: "neutral", running: "motion" } as const;
const RUN_LABEL = { success: "Sucesso", failed: "Falhou", skipped: "Não executada", running: "Executando" } as const;

/** Descreve em português os agendamentos usados pelas automações (cron simples). */
function describeCron(cron: string | null) {
  if (!cron) return "Sem agendamento";
  const [m, h, , , dow] = cron.split(" ");
  const days = dow === "1-5" ? "dias úteis" : dow === "1" ? "segundas-feiras" : dow === "*" ? "todos os dias" : `dias ${dow}`;
  return `${days}, às ${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
}

export default async function Automations() {
  const actor = await requirePage("automations.view");
  const db = getDb();
  const [list, paused] = await Promise.all([db.select().from(automations).orderBy(automations.category, automations.name), areAutomationsPaused(db)]);
  const runs = await db.select({ r: automationRuns, key: automations.key, name: automations.name }).from(automationRuns).innerJoin(automations, eq(automations.id, automationRuns.automationId)).orderBy(desc(automationRuns.startedAt)).limit(30);
  const canManage = can(actor, "automations.manage");
  return (
    <>
      <PageHeader title="Automações" subtitle="Rotinas que trabalham sozinhas, com histórico, responsável e opção de desligar. Nesta versão todas são de nível 1: identificam e avisam, sem alterar dados." />
      {paused && <div className="mb-5"><Notice tone="pending">Todas as automações estão <b>pausadas</b> pelo interruptor geral (Configurações › Sistema).</Notice></div>}
      <div className="space-y-3">
        {list.map((a) => (
          <Panel key={a.id}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 basis-80">
                <p className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-semibold">{a.name}</span><Badge>{a.category}</Badge><Badge tone="motion">{LEVEL[a.autonomyLevel]}</Badge></p>
                <p className="mt-1 text-sm text-ink-2">{a.description}</p>
                <p className="mt-2 text-[13px] text-ink-3">
                  {describeCron(a.scheduleCron)} (horário de Brasília) · Última execução: {a.lastRunAt ? `${formatDateTime(a.lastRunAt)} — ${RUN_LABEL[a.lastStatus ?? "running"]}` : "nunca"}
                </p>
              </div>
              <AutomationControls automationKey={a.key} enabled={a.enabled} canManage={canManage} />
            </div>
          </Panel>
        ))}
      </div>
      <Panel title="Histórico de execuções" padded={false} className="mt-8">
        {runs.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Nenhuma execução registrada. O agendamento roda no processo worker (npm run worker).</p> : (
          <ul>
            {runs.map(({ r, name }) => {
              const res = (r.result ?? {}) as { itens?: number; notificacoes?: number; motivo?: string };
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-2.5 text-sm last:border-0">
                  <span className="w-32 text-ink-3 tabular">{formatDateTime(r.startedAt)}</span>
                  <span className="min-w-0 flex-1 font-medium">{name}</span>
                  <span className="text-[13px] text-ink-2">{r.trigger.startsWith("manual") ? `manual (${r.trigger.split(":")[1] ?? ""})` : r.trigger === "schedule" ? "agendada" : r.trigger}</span>
                  <span className="text-[13px] text-ink-2">{res.motivo ?? (res.itens !== undefined ? `${res.itens} item(ns) · ${res.notificacoes ?? 0} aviso(s)` : r.error ?? "")}</span>
                  <Badge tone={RUN_TONE[r.status]}>{RUN_LABEL[r.status]}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
