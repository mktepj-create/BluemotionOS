import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/auth/rbac";
import { listHistoryIssues, listHistoryProjects } from "@/server/modules/history";
import { Badge, EmptyState, PageHeader, Table, Tabs, td, th } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { HistoryTabs, Money } from "../shared";
import { IssueStatus } from "./IssueStatus";

export const metadata = { title: "Histórico — conferência" };
const STATUS = { pending: "Pendente", checked: "Conferido", fixed: "Corrigido", ignored: "Desconsiderado" } as const;
const FILTERS = { pendentes: "pending", todos: undefined, conferidos: "checked", corrigidos: "fixed" } as const;

export default async function HistoryIssues({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const actor = await requirePage("finance.view");
  const sp = await searchParams;
  const filter = (sp.filtro && sp.filtro in FILTERS ? sp.filtro : "pendentes") as keyof typeof FILTERS;
  const db = getDb();
  const [rows, all, projects] = await Promise.all([
    listHistoryIssues(db, actor, { status: FILTERS[filter] }), listHistoryIssues(db, actor), listHistoryProjects(db, actor),
  ]);
  const byCode = new Map(projects.map((p) => [p.legacyCode, p]));
  const canEdit = can(actor, "finance.edit");
  const pending = all.filter((i) => i.status === "pending").length;
  return (
    <>
      <PageHeader title="Histórico financeiro" subtitle="Divergências, possíveis duplicidades e informações ausentes encontradas na planilha. Nada foi ajustado para os números fecharem: confira e registre o resultado aqui." />
      <HistoryTabs actor={actor} current="conferencia" counts={{ issues: pending }} />
      <Tabs current={filter} items={Object.keys(FILTERS).map((k) => ({ key: k, label: k[0].toUpperCase() + k.slice(1), href: `/historico/conferencia?filtro=${k}`, count: k === "pendentes" ? pending : undefined }))} />
      {rows.length === 0 ? <EmptyState title={filter === "pendentes" ? "Nenhum ponto pendente" : "Nada por aqui"} /> : (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel">
          <Table>
            <thead><tr><th className={th}>Ponto</th><th className={th}>O que conferir</th><th className={th}>Projetos</th><th className={th + " text-right"}>Valor envolvido</th><th className={th}>Conferência</th></tr></thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="align-top">
                  <td className={td + " align-top"}>
                    <span className="font-semibold">{i.code}</span>
                    <span className="mt-1 block"><Badge tone={i.severity === "Alta" ? "rec" : i.severity === "Média" ? "pending" : "neutral"}>{i.severity}</Badge></span>
                    <span className="mt-1 block text-xs text-ink-3">{i.category}</span>
                  </td>
                  <td className={td + " max-w-xl align-top text-[13px]"}>{i.description}<span className="mt-1 block text-xs text-ink-3">Origem: {i.source}</span></td>
                  <td className={td + " align-top text-[13px]"}>
                    {(i.projectCodes ?? "").split(",").filter(Boolean).map((c) => {
                      const p = byCode.get(c.trim());
                      return <span key={c} className="block">{p ? <Link href={`/projetos/${p.id}`} className="font-semibold text-motion">{c.trim()}</Link> : c.trim()}</span>;
                    })}
                  </td>
                  <td className={td + " text-right align-top"}>{i.amountCents ? <Money cents={i.amountCents} /> : "—"}</td>
                  <td className={td + " align-top"}>
                    {canEdit ? <IssueStatus id={i.id} status={i.status} note={i.resolutionNote} /> : <Badge>{STATUS[i.status]}</Badge>}
                    {i.resolvedAt && <span className="mt-1 block text-xs text-ink-3">{STATUS[i.status]} por {i.resolvedByName} em {formatDateTime(i.resolvedAt)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </>
  );
}
