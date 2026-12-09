import { and, desc, gte, sql, eq } from "drizzle-orm";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { aiUsage, users } from "@/server/db/schema";
import { Panel, Stat, Table, td, th } from "@/components/ui";

export const metadata = { title: "Custos de IA" };
const usd = (micros: number | null) => (micros === null ? "—" : `US$ ${(micros / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);

export default async function AiCosts() {
  await requirePage("jarvis.view_costs");
  const db = getDb();
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const since = gte(aiUsage.createdAt, start);
  const agg = { calls: sql<number>`count(*)::int`, failures: sql<number>`count(*) filter (where not ${aiUsage.ok})::int`, inTok: sql<number>`coalesce(sum(${aiUsage.inputTokens}),0)::bigint`,
    outTok: sql<number>`coalesce(sum(${aiUsage.outputTokens}),0)::bigint`, micros: sql<number>`coalesce(sum(${aiUsage.costUsdMicros}),0)::bigint`, unknown: sql<number>`count(*) filter (where ${aiUsage.ok} and ${aiUsage.costUsdMicros} is null)::int`,
    latency: sql<number>`coalesce(avg(${aiUsage.latencyMs}) filter (where ${aiUsage.ok}),0)::int` };
  const [[total], byAgent, byModel, byUser] = await Promise.all([
    db.select(agg).from(aiUsage).where(since),
    db.select({ k: aiUsage.agentKey, ...agg }).from(aiUsage).where(since).groupBy(aiUsage.agentKey).orderBy(desc(sql`6`)),
    db.select({ k: aiUsage.model, ...agg }).from(aiUsage).where(since).groupBy(aiUsage.model).orderBy(desc(sql`6`)),
    db.select({ k: users.name, ...agg }).from(aiUsage).leftJoin(users, eq(users.id, aiUsage.userId)).where(and(since)).groupBy(users.name).orderBy(desc(sql`6`)),
  ]);
  const budget = Number(process.env.AI_MONTHLY_BUDGET_USD ?? 150);
  const rate = Number(process.env.USD_BRL_RATE) || null;
  const spent = Number(total.micros) / 1_000_000;
  const table = (rows: typeof byAgent, label: string) => (
    <Table>
      <thead><tr><th className={th}>{label}</th><th className={th + " text-right"}>Chamadas</th><th className={th + " text-right"}>Falhas</th><th className={th + " text-right"}>Tokens (entrada/saída)</th><th className={th + " text-right"}>Custo</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={String(r.k)}><td className={td}>{r.k ?? "—"}</td><td className={td + " text-right tabular"}>{r.calls}</td><td className={td + " text-right tabular"}>{r.failures}</td><td className={td + " text-right tabular"}>{Number(r.inTok).toLocaleString("pt-BR")} / {Number(r.outTok).toLocaleString("pt-BR")}</td><td className={td + " text-right tabular"}>{usd(Number(r.micros))}</td></tr>)}</tbody>
    </Table>
  );
  return (
    <div className="space-y-6">
      <Panel>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-5">
          <Stat label="Gasto no mês" value={usd(Number(total.micros))} note={rate ? `≈ ${(spent * rate).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} (cotação configurada)` : "defina USD_BRL_RATE para ver em reais"} />
          <Stat label="Limite mensal" value={`US$ ${budget}`} note={budget > 0 ? `${Math.min(100, (spent / budget) * 100).toFixed(1)}% usado` : "sem limite"} tone={budget > 0 && spent / budget > 0.8 ? "rec" : undefined} />
          <Stat label="Chamadas ao modelo" value={total.calls} note={`${total.failures} falha(s)`} />
          <Stat label="Latência média" value={`${(total.latency / 1000).toFixed(1)} s`} />
          <Stat label="Sem preço cadastrado" value={total.unknown} note="configure AI_PRICE_OVERRIDES" tone={total.unknown ? "pending" : undefined} />
        </div>
        <p className="mt-4 text-xs text-ink-3">Custo calculado com a tabela de preços oficial do provedor registrada no código (src/server/ai/pricing.ts). Ao atingir o limite, o Jarvis para de chamar o modelo até o mês seguinte ou até o limite ser ajustado.</p>
      </Panel>
      {total.calls === 0 ? <p className="text-sm text-ink-2">Nenhum uso de IA registrado neste mês.</p> : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Por agente" padded={false}>{table(byAgent, "Agente")}</Panel>
          <Panel title="Por modelo" padded={false}>{table(byModel, "Modelo")}</Panel>
          <Panel title="Por pessoa" padded={false}>{table(byUser, "Pessoa")}</Panel>
        </div>
      )}
    </div>
  );
}
