import Link from "next/link";
import { Badge, Panel, Stat, Table, td, th } from "@/components/ui";
import { formatBRL, formatDate } from "@/lib/format";
import { RECEIPT_STATUS, monthLabel, type ReceiptStatus } from "@/lib/history/datasets";
import type { getProjectHistory } from "@/server/modules/history";
import { Money, RECEIPT_TONE, pct } from "./shared";

type Data = NonNullable<Awaited<ReturnType<typeof getProjectHistory>>>;

/** Bloco da ficha do projeto com o histórico realizado (lançamentos, recebimento, custos e sócios). */
export function ProjectHistory({ data }: { data: Data }) {
  const { meta, totals: s, billings, costs, issues, canPartners } = data;
  const tables = [...new Set(costs.map((c) => c.tableCode))];
  return (
    <Panel title={<span>Histórico financeiro realizado <span className="font-normal text-ink-3">· {meta.legacyCode}</span></span>}
      action={<Link href="/historico/projetos" className="text-sm font-semibold text-motion">Ver todos</Link>}>
      <div className="grid grid-cols-2 gap-5 md:grid-cols-6">
        <Stat label="Fechado" value={formatBRL(data.fechado)} note={s.previsto ? `inclui ${formatBRL(s.previsto)} previsto` : undefined} />
        <Stat label="Recebido" value={formatBRL(s.recebido)} tone="done" />
        <Stat label="A receber" value={formatBRL(s.aReceber)} tone={s.aReceber ? "pending" : undefined} />
        <Stat label="Sem confirmação" value={formatBRL(s.semConfirmacao)} />
        <Stat label="Custos e descontos" value={formatBRL(s.custos)} />
        <Stat label="Lucro bruto" value={formatBRL(s.lucroBruto)} note={`margem ${pct(s.margem)}`} />
      </div>
      <p className="mt-3 text-sm text-ink-2">{meta.historyStatus} · {meta.contractType} · {meta.category}</p>
      {meta.suppliers && <p className="mt-1 text-sm text-ink-2">Fornecedores: {meta.suppliers}</p>}
      {issues.length > 0 && (
        <div className="mt-4 rounded-[var(--radius-control)] border border-pending/30 bg-pending-soft px-4 py-3 text-sm">
          <p className="font-semibold">Pontos de conferência deste projeto</p>
          <ul className="mt-1 space-y-1">{issues.map((i) => <li key={i.id}><b>{i.code}</b> ({i.severity}{i.status !== "pending" ? ", conferido" : ""}): {i.description}</li>)}</ul>
          <Link href="/historico/conferencia" className="mt-1 inline-block font-semibold text-motion">Abrir conferência</Link>
        </div>
      )}
      <div className="-mx-5 mt-5 border-t border-line">
        <Table>
          <thead><tr>
            <th className={th}>Mês</th><th className={th}>NF</th><th className={th}>Recebimento</th><th className={th + " text-right"}>Valor</th><th className={th + " text-right"}>Descontos/custos</th><th className={th + " text-right"}>Lucro bruto</th>
            {canPartners && <><th className={th + " text-right"}>Agnaldo</th><th className={th + " text-right"}>Cristiano / LÍQUIDO</th></>}
          </tr></thead>
          <tbody>
            {billings.map((b) => (
              <tr key={b.id} className={b.kind === "orcamento" ? "text-ink-3" : undefined}>
                <td className={td + " whitespace-nowrap font-semibold"}>{monthLabel(b.competence)}<span className="block text-xs font-normal text-ink-3">{b.code}</span></td>
                <td className={td + " text-[13px]"}>{b.invoiceNumber ?? "—"}{b.installment && <span className="block text-xs text-ink-3">parcela {b.installment}</span>}</td>
                <td className={td}>
                  <Badge tone={RECEIPT_TONE[b.receiptStatus] ?? "neutral"}>{RECEIPT_STATUS[b.receiptStatus as ReceiptStatus] ?? b.receiptStatus}</Badge>
                  {(b.paidOn || b.dueDate) && <span className="block text-xs text-ink-3">{b.paidOn ? `pago ${formatDate(b.paidOn)}` : `vence ${formatDate(b.dueDate)}`}</span>}
                </td>
                <td className={td + " text-right"}><Money cents={b.amountCents} strong /></td>
                <td className={td + " text-right"}><Money cents={b.deductionsCents} /></td>
                <td className={td + " text-right"}><Money cents={b.grossProfitCents} /></td>
                {canPartners && <>
                  <td className={td + " text-right"}>{b.agnaldoCents !== null ? <Money cents={b.agnaldoCents} /> : "—"}</td>
                  <td className={td + " text-right"}>{b.cristianoCents !== null ? <Money cents={b.cristianoCents} /> : b.columnHCents !== null ? <><Money cents={b.columnHCents} /><span className="block text-xs text-ink-3">{b.columnHLabel}</span></> : "—"}</td>
                </>}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      {billings.some((b) => b.notes) && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-ink-2">Observações e origem dos lançamentos</summary>
          <ul className="mt-2 space-y-1.5 text-[13px] text-ink-2">{billings.map((b) => <li key={b.id}><b>{b.code}</b> ({b.source}){b.notes ? `: ${b.notes}` : ""}</li>)}</ul>
        </details>
      )}
      {tables.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-ink-2">Tabelas de custo operacional ({tables.length})</summary>
          {tables.map((tc) => {
            const items = costs.filter((c) => c.tableCode === tc);
            return (
              <div key={tc} className="mt-3 rounded-[var(--radius-control)] border border-line">
                <p className="border-b border-line bg-canvas/60 px-3 py-2 text-[13px] font-semibold">{items[0].tableTitle} · {monthLabel(items[0].competence)}</p>
                <ul>{items.map((c) => (
                  <li key={c.id} className="flex justify-between gap-3 border-b border-line px-3 py-1.5 text-[13px] last:border-0">
                    <span>{c.item || c.itemType}{c.costCategory && <span className="text-ink-3"> · {c.costCategory}</span>}{c.supplier && <span className="text-ink-3"> · {c.supplier}</span>}{c.paidByPartner && <span className="text-pending"> · pago pelo Agnaldo</span>}{c.originalNote && <span className="block text-xs text-ink-3">{c.originalNote}</span>}</span>
                    <span className={c.itemType.startsWith("Receita") || c.itemType === "Resultado da tabela" ? "font-semibold" : undefined}>{c.amountCents !== null ? <Money cents={c.amountCents} /> : c.valueText}{c.itemType === "Resultado da tabela" && <span className="block text-right text-xs text-ink-3">resultado</span>}</span>
                  </li>
                ))}</ul>
              </div>
            );
          })}
        </details>
      )}
      <p className="mt-4 text-xs text-ink-3">Origem: {meta.source}. {meta.datesCriterion}.</p>
    </Panel>
  );
}
