import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/auth/rbac";
import { listHistoryAdjustments } from "@/server/modules/history";
import { EmptyState, PageHeader, Table, td, th } from "@/components/ui";
import { monthLabel } from "@/lib/history/datasets";
import { HistoryTabs, Money } from "../shared";

export const metadata = { title: "Histórico — despesas e ajustes" };

export default async function HistoryAdjustments() {
  const actor = await requirePage("finance.view");
  const rows = await listHistoryAdjustments(getDb(), actor);
  const partners = can(actor, "finance.view_partners");
  const total = rows.reduce((a, r) => a + r.expenseCents, 0);
  return (
    <>
      <PageHeader title="Histórico financeiro" subtitle="Despesas gerais e ajustes mensais registrados na planilha (folha, gasto fixo, deslocamento, estornos, multas), fora do custo dos projetos." />
      <HistoryTabs actor={actor} current="despesas" />
      {rows.length === 0 ? <EmptyState title="Sem despesas registradas" /> : (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel">
          <Table>
            <thead><tr>
              <th className={th}>Mês</th><th className={th}>Descrição na planilha</th><th className={th}>Categoria</th><th className={th + " text-right"}>Despesa</th>
              {partners && <><th className={th + " text-right"}>Efeito no Agnaldo</th><th className={th + " text-right"}>Efeito no Cristiano / LÍQUIDO</th></>}
              <th className={th}>Observações</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={td + " whitespace-nowrap font-semibold"}>{monthLabel(r.competence)}</td>
                  <td className={td}>{r.description}{r.projectId && <Link href={`/projetos/${r.projectId}`} className="block text-xs text-motion">{r.projectName}</Link>}<span className="block text-xs text-ink-3">{r.source}</span></td>
                  <td className={td + " text-ink-2"}>{r.category}</td>
                  <td className={td + " text-right"}>{r.withoutValue ? <span className="text-ink-3">sem valor</span> : <Money cents={r.expenseCents} strong />}</td>
                  {partners && <>
                    <td className={td + " text-right"}>{r.agnaldoCents ? <Money cents={r.agnaldoCents} /> : "—"}</td>
                    <td className={td + " text-right"}>{r.columnHCents ? <><Money cents={r.columnHCents} /><span className="block text-xs text-ink-3">{r.columnHLabel}</span></> : "—"}</td>
                  </>}
                  <td className={td + " max-w-sm text-[13px] text-ink-2"}>{r.notes ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="px-5 py-3 text-sm text-ink-2">Total das despesas registradas: <Money cents={total} strong />. Em "Gasto fixo", a coluna AGNALDO mostra o valor fixo pago a ele (não é despesa do projeto).</p>
        </div>
      )}
    </>
  );
}
