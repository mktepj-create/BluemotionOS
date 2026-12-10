import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/auth/rbac";
import { getHistoryOverview, periodFromYear } from "@/server/modules/history";
import { ButtonLink, EmptyState, Notice, PageHeader, Panel, Stat, Table, td, th } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { monthLabel } from "@/lib/history/datasets";
import { HistoryTabs, Money, SmallTable, YearFilter, pct } from "./shared";

export const metadata = { title: "Histórico financeiro" };


export default async function HistoryOverview({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const actor = await requirePage("finance.view");
  const sp = await searchParams;
  const db = getDb();
  const probe = await getHistoryOverview(db, actor);
  const year = sp.ano ?? (probe.years.includes("2026") ? "2026" : probe.years.at(-1) ?? "todos");
  const period = periodFromYear(year === "todos" ? null : year);
  const o = year === "todos" ? probe : await getHistoryOverview(db, actor, period);

  const header = (
    <PageHeader title="Histórico financeiro"
      subtitle="Projetos realizados, faturamento, recebimentos, custos e resultado, importados da planilha de vendas. Valores realizados — separados do valor contratado (previsto) dos projetos." />
  );
  if (!probe.hasData) {
    return (
      <>
        {header}
        <HistoryTabs actor={actor} current="panorama" />
        <EmptyState title="Nenhum histórico importado ainda"
          description="Envie os arquivos CSV gerados a partir da planilha de vendas (projetos, faturamentos, custos, sócios e inconsistências). Tudo é conferido antes de gravar e pode ser desfeito."
          action={can(actor, "finance.edit") && <ButtonLink href="/historico/importar">Importar histórico</ButtonLink>} />
      </>
    );
  }
  const t = o.totals;
  const max = Math.max(...o.monthly.map((m) => m.faturado), 1);
  const top = o.projects.slice(0, 5);
  const bottom = [...o.projects].reverse().slice(0, 5);
  return (
    <>
      {header}
      <HistoryTabs actor={actor} current="panorama" counts={{ issues: o.issues.pending }} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <YearFilter years={probe.years} current={year} base="/historico" />
        {o.range && <p className="text-sm text-ink-3">Dados de {monthLabel(o.range.from)} a {monthLabel(o.range.to)}</p>}
      </div>
      {o.issues.high > 0 && (
        <div className="mb-5"><Notice tone="pending"><b>{o.issues.high} pontos de gravidade alta</b> aguardam conferência (possíveis duplicidades, erros de fórmula e estornos). Os números abaixo estão como na planilha, sem ajustes. <Link href="/historico/conferencia" className="font-semibold text-motion underline">Ver conferência</Link></Notice></div>
      )}

      <Panel>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
          <Stat label="Faturamento (com NF)" value={formatBRL(t.faturado)} note={`${t.lancamentos} lançamentos`} />
          <Stat label="Recebido (confirmado)" value={formatBRL(t.recebido)} tone="done" />
          <Stat label="A receber" value={formatBRL(t.aReceber)} tone={t.aReceber ? "pending" : undefined} />
          <Stat label="Sem confirmação de recebimento" value={formatBRL(t.semConfirmacao)} note="status vazio na planilha" />
          <Stat label="Custos e descontos dos projetos" value={formatBRL(t.custos)} />
          <Stat label="Lucro bruto dos projetos" value={formatBRL(t.lucroBruto)} note={`margem ${pct(t.margem)}`} />
          <Stat label="Despesas gerais registradas" value={formatBRL(o.despesasGerais)} note="folha, fixos, KM, estornos…" />
          <Stat label="Projetos · clientes · ticket médio" value={`${t.projetos} · ${t.clientes}`} note={`ticket médio ${formatBRL(o.ticketMedio)}`} />
        </div>
        {t.previsto > 0 && <p className="mt-4 border-t border-line pt-3 text-sm text-ink-2">Além disso, {formatBRL(t.previsto)} estão previstos sem NF (fora do faturamento).</p>}
        <p className="mt-3 text-xs text-ink-3">Lucro bruto = faturamento − coluna DESCONTOS (impostos da NF e custos operacionais). Não é saldo de caixa. As despesas gerais estão à parte.</p>
      </Panel>

      <div className="mt-6 space-y-6">
        <Panel title="Evolução mês a mês" padded={false}>
          <Table>
            <thead><tr>
              <th className={th}>Mês</th><th className={th}>Faturado</th><th className={th + " text-right"}>Recebido</th><th className={th + " text-right"}>A receber / sem conf.</th>
              <th className={th + " text-right"}>Custos</th><th className={th + " text-right"}>Lucro bruto</th><th className={th + " text-right"}>Margem</th><th className={th + " text-right"}>Despesas gerais</th>
            </tr></thead>
            <tbody>
              {o.monthly.map((m) => (
                <tr key={m.competence}>
                  <td className={td + " font-semibold whitespace-nowrap"}>{monthLabel(m.competence)}</td>
                  <td className={td}>
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-24 shrink-0 rounded-full bg-canvas"><span className="block h-2 rounded-full bg-motion" style={{ width: `${(m.faturado / max) * 100}%` }} /></span>
                      <Money cents={m.faturado} strong />
                    </div>
                  </td>
                  <td className={td + " text-right"}><Money cents={m.recebido} /></td>
                  <td className={td + " text-right text-ink-2"}><Money cents={m.aReceber + m.semConfirmacao} /></td>
                  <td className={td + " text-right"}><Money cents={m.custos} /></td>
                  <td className={td + " text-right"}><Money cents={m.lucroBruto} strong /></td>
                  <td className={td + " text-right tabular"}>{pct(m.margem)}</td>
                  <td className={td + " text-right text-ink-2"}><Money cents={m.despesas} /></td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Clientes com maior volume" padded={false}>
            <SmallTable>
              <thead><tr><th className={th}>Cliente</th><th className={th + " text-right"}>Faturado</th><th className={th + " text-right"}>Recebido</th><th className={th + " text-right"}>Lucro bruto</th><th className={th + " text-right"}>Margem</th></tr></thead>
              <tbody>
                {o.clients.slice(0, 10).map((c) => (
                  <tr key={c.id}>
                    <td className={td}><Link href={`/clientes/${c.id}`} className="font-semibold hover:text-motion">{c.name}</Link><span className="block text-xs text-ink-3">{c.projects} projeto(s)</span></td>
                    <td className={td + " text-right"}><Money cents={c.faturado} /></td>
                    <td className={td + " text-right"}><Money cents={c.recebido} /></td>
                    <td className={td + " text-right"}><Money cents={c.lucroBruto} /></td>
                    <td className={td + " text-right tabular"}>{pct(c.margem)}</td>
                  </tr>
                ))}
              </tbody>
            </SmallTable>
            <p className="px-5 py-3 text-xs text-ink-3">{o.clients.length} clientes com faturamento no período.</p>
          </Panel>
          <Panel title="Despesas gerais por categoria" padded={false}>
            <ul>{o.expenseByCategory.map((e) => <li key={e.category} className="flex justify-between border-b border-line px-5 py-2.5 text-sm last:border-0"><span>{e.category}</span><Money cents={e.cents} /></li>)}</ul>
          </Panel>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {[{ title: "Projetos de maior valor", rows: top }, { title: "Projetos de menor valor", rows: bottom }].map((b) => (
          <Panel key={b.title} title={b.title} padded={false}>
            <SmallTable>
              <thead><tr><th className={th}>Projeto</th><th className={th + " text-right"}>Faturado</th><th className={th + " text-right"}>Margem</th></tr></thead>
              <tbody>
                {b.rows.map((p) => (
                  <tr key={p.id}>
                    <td className={td}><Link href={`/projetos/${p.id}`} className="font-semibold hover:text-motion">{p.name}</Link><span className="block text-xs text-ink-3">{p.code} · {p.companyName}</span></td>
                    <td className={td + " text-right"}><Money cents={p.faturado} /></td>
                    <td className={td + " text-right tabular"}>{pct(p.margem)}</td>
                  </tr>
                ))}
              </tbody>
            </SmallTable>
          </Panel>
        ))}
      </div>
    </>
  );
}
