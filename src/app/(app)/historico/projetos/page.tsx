import Link from "next/link";
import { Search } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/auth/rbac";
import { listHistoryProjects } from "@/server/modules/history";
import { Badge, Button, EmptyState, Input, PageHeader, Table, td, th } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { HistoryTabs, Money, pct } from "../shared";

export const metadata = { title: "Histórico — projetos" };

export default async function HistoryProjects({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const actor = await requirePage("finance.view");
  const sp = await searchParams;
  const rows = await listHistoryProjects(getDb(), actor, { q: sp.q });
  const partners = can(actor, "finance.view_partners");
  return (
    <>
      <PageHeader title="Histórico financeiro" subtitle="Cada projeto histórico com o que foi fechado, faturado, recebido e o resultado. Abra o projeto para ver os lançamentos e os custos." />
      <HistoryTabs actor={actor} current="projetos" />
      <form className="mb-4 flex gap-2" role="search">
        <div className="relative"><Search size={16} className="absolute left-3 top-3 text-ink-3" /><Input name="q" defaultValue={sp.q} placeholder="Projeto, cliente ou código (BM-…)" className="w-72 pl-9" /></div>
        <Button variant="secondary" type="submit">Buscar</Button>
      </form>
      {rows.length === 0 ? <EmptyState title="Nenhum projeto histórico encontrado" /> : (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel">
          <Table>
            <thead><tr>
              <th className={th}>Projeto</th><th className={th}>Período</th><th className={th}>Situação no histórico</th>
              <th className={th + " text-right"}>Fechado</th><th className={th + " text-right"}>Recebido</th><th className={th + " text-right"}>Pendente / sem conf.</th>
              <th className={th + " text-right"}>Custos</th><th className={th + " text-right"}>Lucro bruto</th><th className={th + " text-right"}>Margem</th>
              {partners && <><th className={th + " text-right"}>Agnaldo</th><th className={th + " text-right"}>Cristiano</th></>}
            </tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-canvas/60">
                  <td className={td}><Link href={`/projetos/${p.id}`} className="font-semibold hover:text-motion">{p.name}</Link><span className="block text-xs text-ink-3">{p.legacyCode} · <Link href={`/clientes/${p.companyId}`} className="hover:text-motion">{p.companyName}</Link> · {p.contractType}</span></td>
                  <td className={td + " whitespace-nowrap text-ink-2"}>{formatDate(p.startDate, { month: "short", year: "numeric" })}{p.dueDate ? ` – ${formatDate(p.dueDate, { month: "short", year: "numeric" })}` : " – em andamento"}</td>
                  <td className={td}><Badge tone={/recebido$/.test(p.historyStatus ?? "") ? "done" : /pendente|Previsto/.test(p.historyStatus ?? "") ? "pending" : /Estornado/.test(p.historyStatus ?? "") ? "rec" : "neutral"}>{p.historyStatus}</Badge></td>
                  <td className={td + " text-right"}><Money cents={p.fechado} strong /></td>
                  <td className={td + " text-right"}><Money cents={p.recebido} /></td>
                  <td className={td + " text-right text-ink-2"}><Money cents={p.aReceber + p.semConfirmacao + p.previsto} /></td>
                  <td className={td + " text-right"}><Money cents={p.custos} /></td>
                  <td className={td + " text-right"}><Money cents={p.lucroBruto} strong /></td>
                  <td className={td + " text-right tabular"}>{pct(p.margem)}</td>
                  {partners && <><td className={td + " text-right"}><Money cents={p.agnaldo} /></td><td className={td + " text-right"}>{p.cristiano ? <Money cents={p.cristiano} /> : <span className="text-ink-3">—</span>}</td></>}
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="px-5 py-3 text-xs text-ink-3">{rows.length} projetos. "Fechado" inclui os valores previstos de dez/2026; recebido, pendente e lucro seguem os lançamentos com NF.{partners && " A parte do Cristiano só está identificada por linha a partir de jul/2026."}</p>
        </div>
      )}
    </>
  );
}
