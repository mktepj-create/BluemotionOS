import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getSetting, SETTING_KEYS } from "@/server/modules/settings";
import { aiStatus } from "@/server/ai/router";
import { allTools, ensureToolsRegistered } from "@/server/ai/tools";
import { AGENTS } from "@/server/ai/agents/definitions";
import { JARVIS_PROMPT_VERSION } from "@/server/ai/jarvis";
import { msConfigured } from "@/server/integrations/microsoft/oauth";
import { Badge, KeyValues, Panel, Table, td, th } from "@/components/ui";
import { Switches } from "./Switches";

export const metadata = { title: "Sistema e IA" };

export default async function SystemSettings() {
  await requirePage("settings.manage");
  ensureToolsRegistered();
  const db = getDb();
  const [aiPaused, autoPaused] = await Promise.all([getSetting<boolean>(db, SETTING_KEYS.aiPaused, false), getSetting<boolean>(db, SETTING_KEYS.automationsPaused, false)]);
  const st = aiStatus();
  const tools = allTools();
  return (
    <div className="space-y-6">
      <Panel title="Interruptores gerais">
        <p className="mb-4 max-w-prose text-sm text-ink-2">Param imediatamente toda execução automatizada, sem precisar de deploy. Ficam registrados na auditoria.</p>
        <Switches aiPaused={aiPaused} automationsPaused={autoPaused || process.env.AUTOMATIONS_PAUSED === "true"} envLocked={process.env.AUTOMATIONS_PAUSED === "true"} />
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Provedor de IA">
          <KeyValues items={[
            { label: "Situação", value: st.available ? <Badge tone="done">Configurado · {st.provider}</Badge> : <Badge tone="pending">{st.reason}</Badge> },
            { label: "Provedor de reserva", value: process.env.AI_FALLBACK_PROVIDER || "nenhum" },
            { label: "Modelo — orquestração (Jarvis)", value: process.env.AI_MODEL_ORCHESTRATOR || "claude-sonnet-5-5" },
            { label: "Modelo — análises estratégicas", value: process.env.AI_MODEL_ANALYSIS || "claude-opus-5-5" },
            { label: "Modelo — tarefas rápidas", value: process.env.AI_MODEL_FAST || "claude-haiku-5-5" },
            { label: "Limite mensal", value: `US$ ${process.env.AI_MONTHLY_BUDGET_USD ?? "150"}` },
            { label: "Versão do prompt do Jarvis", value: JARVIS_PROMPT_VERSION },
          ]} />
          <p className="mt-4 text-xs text-ink-3">Trocar de modelo ou de provedor é só configuração (variáveis de ambiente) — o Jarvis, os agentes e as ferramentas não mudam.</p>
        </Panel>
        <Panel title="Integrações do servidor">
          <KeyValues items={[
            { label: "Microsoft 365 (Entra ID + Graph)", value: msConfigured() ? <Badge tone="done">Configurada</Badge> : <Badge tone="pending">Aguardando registro do app</Badge> },
            { label: "Fila e agendamentos", value: "pg-boss no próprio PostgreSQL (processo worker)" },
            { label: "Ambiente", value: process.env.APP_ENV },
          ]} />
        </Panel>
      </div>
      <Panel title={`Agentes (${AGENTS.length})`} padded={false}>
        <Table>
          <thead><tr><th className={th}>Agente</th><th className={th}>Responsabilidade</th><th className={th}>Ferramentas</th><th className={th}>Versão</th></tr></thead>
          <tbody>{AGENTS.map((a) => (
            <tr key={a.key}><td className={td + " font-semibold"}>{a.name}{!a.available && <Badge className="ml-2">módulo em construção</Badge>}</td><td className={td + " text-ink-2"}>{a.purpose}</td><td className={td + " tabular"}>{a.tools.length}</td><td className={td + " text-ink-3"}>{a.version}</td></tr>
          ))}</tbody>
        </Table>
      </Panel>
      <Panel title={`Ferramentas do Jarvis (${tools.length})`} padded={false}>
        <Table>
          <thead><tr><th className={th}>Ferramenta</th><th className={th}>Domínio</th><th className={th}>Risco</th><th className={th}>Permissões exigidas</th></tr></thead>
          <tbody>{tools.map((t) => (
            <tr key={t.name}><td className={td}><code className="text-[12.5px]">{t.name}</code><span className="block text-[12.5px] text-ink-2">{t.description}</span></td><td className={td + " text-ink-2"}>{t.domain}</td>
              <td className={td}><Badge tone={t.risk === "sensitive" ? "rec" : t.risk === "write" ? "pending" : "neutral"}>{t.risk === "sensitive" ? "sensível · aprovação" : t.risk === "write" ? "altera dados" : "consulta"}</Badge></td>
              <td className={td + " text-[12px] text-ink-3"}>{t.permissions.join(", ")}</td></tr>
          ))}</tbody>
        </Table>
      </Panel>
    </div>
  );
}
