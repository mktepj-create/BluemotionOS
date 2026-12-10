import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getPartnerHistory } from "@/server/modules/history";
import { EmptyState, Notice, PageHeader, Panel, Stat, Table, td, th } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { monthLabel } from "@/lib/history/datasets";
import { HistoryTabs, Money, SmallTable } from "../shared";

export const metadata = { title: "Histórico — sócios" };

export default async function HistoryPartners() {
  const actor = await requirePage("finance.view_partners");
  const { monthly } = await getPartnerHistory(getDb(), actor);
  const closed = monthly.filter((m) => m.competence < "2026-12-01");
  const ag = closed.reduce((a, m) => a + (m.agnaldo.totalMes ?? 0), 0);
  const agReimb = closed.reduce((a, m) => a + m.agnaldo.registros.filter((r) => r.entryType.startsWith("Pago pelo sócio") && m.competence !== "2026-06-01").reduce((x, r) => x + (r.amountCents ?? 0), 0), 0);
  const cr = closed.reduce((a, m) => a + (m.cristiano.totalMes ?? 0), 0);
  const colH = monthly.reduce((a, m) => a + m.colunaH, 0);
  return (
    <>
      <PageHeader title="Histórico financeiro" subtitle="Valores de Agnaldo e Cristiano, separados do faturamento e dos custos dos projetos, como registrados na planilha." />
      <HistoryTabs actor={actor} current="socios" />
      {monthly.length === 0 ? <EmptyState title="Sem registros de sócios" description="Importe o arquivo de sócios junto com o histórico." /> : (
        <div className="space-y-6">
          <Panel>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
              <Stat label="Agnaldo — total apurado pela planilha" value={formatBRL(ag + agReimb)} note="até nov/2026, com reembolsos" />
              <Stat label="Cristiano — total identificado" value={formatBRL(cr)} note="jun a nov/2026" />
              <Stat label="Coluna LÍQUIDO (não identificada)" value={formatBRL(colH)} note="set/2025 a mai/2026" />
              <Stat label="Dez/2026 (previsto)" value={formatBRL(monthly.find((m) => m.competence === "2026-12-01")?.agnaldo.totalMes ?? null)} note="para cada sócio" />
            </div>
          </Panel>
          <Notice tone="pending">De set/2025 a mai/2026 a planilha chama a coluna H de "LIQUIDO", sem dizer se é a parte do Cristiano ou o saldo da empresa. Por isso esses valores aparecem separados e não entram no total do Cristiano até a confirmação.</Notice>
          <Panel title="Agnaldo — mês a mês" padded={false}>
            <Table>
              <thead><tr><th className={th}>Mês</th><th className={th + " text-right"}>Participação nos projetos</th><th className={th + " text-right"}>Fixo</th><th className={th + " text-right"}>Ajustes</th><th className={th + " text-right"}>Total da planilha</th><th className={th}>Registros de pagamento e saldo</th></tr></thead>
              <tbody>
                {monthly.map((m) => (
                  <tr key={m.competence}>
                    <td className={td + " font-semibold whitespace-nowrap"}>{monthLabel(m.competence)}{m.competence === "2026-12-01" && <span className="block text-xs font-normal text-ink-3">previsto</span>}</td>
                    <td className={td + " text-right"}>{m.agnaldo.participacao ? <Money cents={m.agnaldo.participacao} /> : "—"}</td>
                    <td className={td + " text-right"}>{m.agnaldo.fixo ? <Money cents={m.agnaldo.fixo} /> : "—"}</td>
                    <td className={td + " text-right"}>{m.agnaldo.ajustes ? <Money cents={m.agnaldo.ajustes} /> : "—"}</td>
                    <td className={td + " text-right"}><Money cents={m.agnaldo.totalMes} strong /></td>
                    <td className={td + " text-[13px] text-ink-2"}>
                      {m.agnaldo.registros.length === 0 ? "—" : (
                        <ul className="space-y-0.5">{m.agnaldo.registros.map((r) => <li key={r.id}>{r.entryType.replace(" (planilha)", "")}: <Money cents={r.amountCents} />{r.description && r.description !== r.entryType ? <span className="text-ink-3"> · {r.description}</span> : null}</li>)}</ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Panel>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Cristiano — mês a mês" padded={false}>
              <SmallTable>
                <thead><tr><th className={th}>Mês</th><th className={th + " text-right"}>Participação</th><th className={th + " text-right"}>Ajustes</th><th className={th + " text-right"}>Total da planilha</th></tr></thead>
                <tbody>
                  {monthly.filter((m) => m.cristiano.totalMes !== null || m.cristiano.participacao).map((m) => (
                    <tr key={m.competence}>
                      <td className={td + " font-semibold"}>{monthLabel(m.competence)}</td>
                      <td className={td + " text-right"}>{m.cristiano.participacao ? <Money cents={m.cristiano.participacao} /> : "—"}</td>
                      <td className={td + " text-right"}>{m.cristiano.ajustes ? <Money cents={m.cristiano.ajustes} /> : "—"}</td>
                      <td className={td + " text-right"}><Money cents={m.cristiano.totalMes} strong /></td>
                    </tr>
                  ))}
                </tbody>
              </SmallTable>
              <p className="px-5 py-3 text-xs text-ink-3">A planilha não registra pagamentos feitos ao Cristiano.</p>
            </Panel>
            <Panel title="Coluna LÍQUIDO (set/2025 a mai/2026)" padded={false}>
              <SmallTable>
                <thead><tr><th className={th}>Mês</th><th className={th + " text-right"}>Soma das linhas e ajustes</th></tr></thead>
                <tbody>
                  {monthly.filter((m) => m.colunaH).map((m) => (
                    <tr key={m.competence}><td className={td + " font-semibold"}>{monthLabel(m.competence)}</td><td className={td + " text-right"}><Money cents={m.colunaH} /></td></tr>
                  ))}
                </tbody>
              </SmallTable>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
