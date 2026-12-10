import Link from "next/link";
import { FileUp, Plus, Search } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listProjects } from "@/server/modules/projects";
import { can } from "@/server/auth/rbac";
import { Badge, Button, ButtonLink, EmptyState, Input, PageHeader, Table, Tabs, td, th } from "@/components/ui";
import { BUSINESS_LINES, PROJECT_STATUS, formatBRL, formatDate } from "@/lib/format";

export const metadata = { title: "Projetos" };
const TABS = { abertos: "Em aberto", concluidos: "Concluídos", todos: "Todos" } as const;

export default async function Projects({ searchParams }: { searchParams: Promise<{ aba?: string; q?: string }> }) {
  const actor = await requirePage("projects.view");
  const sp = await searchParams;
  const tab = (sp.aba && sp.aba in TABS ? sp.aba : "abertos") as keyof typeof TABS;
  const rows = await listProjects(getDb(), actor, { status: tab === "abertos" ? "open" : tab === "concluidos" ? "done" : undefined, q: sp.q });
  const money = can(actor, "projects.view_financial");
  return (
    <>
      <PageHeader title="Projetos" subtitle="Cada projeto nasce de um cliente (e, quando houver, da proposta aceita) e concentra equipe, tarefas e prazos."
        actions={<>
          {can(actor, "projects.import") && <ButtonLink variant="secondary" href="/projetos/importar"><FileUp size={16} />Importar planilha</ButtonLink>}
          {can(actor, "projects.edit") && <ButtonLink href="/projetos/novo"><Plus size={16} />Novo projeto</ButtonLink>}
        </>} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Tabs current={tab} items={Object.entries(TABS).map(([k, label]) => ({ key: k, label, href: `/projetos?aba=${k}` }))} />
        <form className="mb-5 flex gap-2" role="search">
          <input type="hidden" name="aba" value={tab} />
          <div className="relative"><Search size={16} className="absolute left-3 top-3 text-ink-3" /><Input name="q" defaultValue={sp.q} placeholder="Projeto ou cliente" className="w-60 pl-9" /></div>
          <Button variant="secondary" type="submit">Buscar</Button>
        </form>
      </div>
      {rows.length === 0 ? (
        <EmptyState title={tab === "abertos" ? "Nenhum projeto em aberto" : "Nenhum projeto encontrado"} description="Projetos podem ser criados a partir de uma proposta aceita ou diretamente para um cliente."
          action={can(actor, "projects.edit") && <ButtonLink href="/projetos/novo">Criar projeto</ButtonLink>} />
      ) : (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel">
          <Table>
            <thead><tr><th className={th}>Projeto</th><th className={th}>Cliente</th><th className={th}>Frente</th><th className={th}>Situação</th><th className={th}>Tarefas</th><th className={th}>Entrega</th>{money && <th className={th + " text-right"}>Contratado</th>}</tr></thead>
            <tbody>
              {rows.map((p) => {
                const total = p.openTasks + p.doneTasks;
                return (
                  <tr key={p.id} className="hover:bg-canvas/60">
                    <td className={td}><Link href={`/projetos/${p.id}`} className="font-semibold hover:text-motion">{p.name}</Link><span className="block text-xs text-ink-3">#{p.number}{p.ownerName && ` · ${p.ownerName}`}</span></td>
                    <td className={td}><Link href={`/clientes/${p.companyId}`} className="text-ink-2 hover:text-motion">{p.companyName}</Link></td>
                    <td className={td + " text-ink-2"}>{BUSINESS_LINES[p.businessLine]}</td>
                    <td className={td}><Badge tone={p.isLate ? "rec" : p.status === "done" ? "done" : p.status === "active" ? "motion" : "neutral"}>{p.isLate ? "Atrasado" : PROJECT_STATUS[p.status]}</Badge></td>
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-20 rounded-full bg-canvas"><span className="block h-1.5 rounded-full bg-done" style={{ width: total ? `${(p.doneTasks / total) * 100}%` : 0 }} /></span>
                        <span className="text-[13px] tabular text-ink-2">{p.doneTasks}/{total}{p.overdueTasks > 0 && <b className="text-rec"> · {p.overdueTasks} atras.</b>}</span>
                      </div>
                    </td>
                    <td className={td + (p.isLate ? " font-semibold text-rec" : " text-ink-2")}>{formatDate(p.dueDate)}</td>
                    {money && <td className={td + " text-right tabular"}>{formatBRL(p.contractedValueCents)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
    </>
  );
}
