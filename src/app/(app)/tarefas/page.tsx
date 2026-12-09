import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listProjects, listTasks, workloadByPerson } from "@/server/modules/projects";
import { listActiveUsersLite } from "@/server/modules/users";
import { can } from "@/server/auth/rbac";
import { EmptyState, PageHeader, Panel, Tabs } from "@/components/ui";
import { TaskList, TaskQuickAdd } from "./TaskComponents";

export const metadata = { title: "Tarefas" };
const SCOPES = { minhas: "Minhas", todas: "Todas", atrasadas: "Atrasadas", sem_responsavel: "Sem responsável", concluidas: "Concluídas" } as const;

export default async function Tasks({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const actor = await requirePage("tasks.view");
  const { aba } = await searchParams;
  const tab = (aba && aba in SCOPES ? aba : "minhas") as keyof typeof SCOPES;
  const db = getDb();
  const all = can(actor, "tasks.view_all");
  const canAssign = all || can(actor, "projects.edit");
  const scope = tab === "minhas" ? "mine" : tab === "atrasadas" ? "overdue" : tab === "sem_responsavel" ? "unassigned" : undefined;
  const [tasks, users, projects, workload] = await Promise.all([
    listTasks(db, actor, { scope, includeDone: tab === "concluidas" }).then((r) => (tab === "concluidas" ? r.filter((t) => t.status === "done").slice(0, 100) : r)),
    canAssign ? listActiveUsersLite(db) : Promise.resolve([]),
    can(actor, "projects.view") ? listProjects(db, actor, { status: "open" }) : Promise.resolve([]),
    all ? workloadByPerson(db, actor) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title="Tarefas" subtitle={all ? "Toda a equipe. Os indicadores medem entregas e prazos — não monitoram pessoas." : "Suas tarefas e as dos projetos em que você participa."} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-6">
          <Panel title="Nova tarefa"><TaskQuickAdd projects={projects.map((p) => ({ id: p.id, name: `${p.companyName} — ${p.name}` }))} users={users} canAssign={canAssign} /></Panel>
          <div>
            <Tabs current={tab} items={Object.entries(SCOPES).map(([k, label]) => ({ key: k, label, href: `/tarefas?aba=${k}` }))} />
            {tasks.length === 0 ? <EmptyState title={tab === "atrasadas" ? "Nenhuma tarefa atrasada" : "Nada por aqui"} /> : (
              <Panel padded={false}><TaskList tasks={tasks} users={users} canAssign={canAssign} meId={actor.userId!} /></Panel>
            )}
          </div>
        </div>
        {all && (
          <Panel title="Carga por pessoa" padded={false}>
            <ul>
              {workload.filter((w) => w.open > 0).map((w) => (
                <li key={w.userId} className="flex items-center justify-between gap-2 border-b border-line px-5 py-2.5 text-sm last:border-0">
                  <span className="truncate">{w.name}</span>
                  <span className="shrink-0 tabular text-ink-2">{w.open} abertas{w.overdue > 0 && <b className="text-rec"> · {w.overdue} atrasadas</b>}</span>
                </li>
              ))}
              {workload.every((w) => w.open === 0) && <li className="px-5 py-4 text-sm text-ink-2">Sem tarefas abertas atribuídas.</li>}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}
