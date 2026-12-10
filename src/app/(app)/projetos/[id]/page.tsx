import Link from "next/link";
import { Pencil, Sparkles } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getProject } from "@/server/modules/projects";
import { getProjectImportOrigin } from "@/server/modules/project-import";
import { getProjectHistory } from "@/server/modules/history";
import { ProjectHistory } from "../../historico/ProjectHistory";
import { listActiveUsersLite } from "@/server/modules/users";
import { can } from "@/server/auth/rbac";
import { Badge, ButtonLink, KeyValues, Panel, Stat } from "@/components/ui";
import { SelectAction } from "@/components/forms";
import { BUSINESS_LINES, PROJECT_STATUS, formatBRL, formatDate, todayISO } from "@/lib/format";
import { TaskList, TaskQuickAdd } from "../../tarefas/TaskComponents";
import { setProjectStatusAction } from "../actions";

export const metadata = { title: "Projeto" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("projects.view");
  const { id } = await params;
  const db = getDb();
  const d = await getProject(db, actor, id);
  const p = d.project;
  const canEdit = can(actor, "projects.edit");
  const canAssign = can(actor, "tasks.view_all") || canEdit;
  const users = canAssign ? await listActiveUsersLite(db) : [];
  const origin = d.project.createdVia === "import" ? await getProjectImportOrigin(db, actor, id) : null;
  const history = d.project.legacyCode ? await getProjectHistory(db, actor, id) : null;
  const open = d.tasks.filter((t) => ["todo", "doing", "review"].includes(t.status));
  const done = d.tasks.filter((t) => t.status === "done");
  const overdue = open.filter((t) => t.isOverdue).length;
  const late = !!p.dueDate && p.dueDate < todayISO() && ["planning", "active", "on_hold"].includes(p.status);
  const ask = encodeURIComponent(`Organize as tarefas do projeto "${p.name}" (${d.company.name}) para esta semana: o que está atrasado, sem responsável e o que priorizar.`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-ink-3"><Link href="/projetos" className="hover:text-ink">Projetos</Link> / #{p.number}</p>
          <h1 className="flex flex-wrap items-center gap-2 text-[26px] font-semibold leading-tight">{p.name}{late && <Badge tone="rec">Prazo vencido</Badge>}</h1>
          <p className="mt-1 text-sm text-ink-2"><Link href={`/clientes/${d.company.id}`} className="font-semibold text-motion">{d.company.name}</Link> · {BUSINESS_LINES[p.businessLine]}{d.ownerName && ` · Responsável: ${d.ownerName}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can(actor, "jarvis.use") && <ButtonLink variant="ghost" href={`/jarvis?q=${ask}`}><Sparkles size={15} />Organizar com o Jarvis</ButtonLink>}
          {canEdit && <SelectAction label="Situação do projeto" value={p.status} action={setProjectStatusAction.bind(null, p.id)} options={Object.entries(PROJECT_STATUS).map(([value, label]) => ({ value, label }))} className="h-9 rounded-[var(--radius-control)] border border-line-strong bg-panel px-2 text-sm font-semibold" />}
          {canEdit && <ButtonLink href={`/projetos/${p.id}/editar`}><Pencil size={15} />Editar</ButtonLink>}
        </div>
      </div>

      <Panel>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-5">
          <Stat label="Tarefas abertas" value={open.length} />
          <Stat label="Atrasadas" value={overdue} tone={overdue ? "rec" : undefined} />
          <Stat label="Concluídas" value={done.length} tone={done.length ? "done" : undefined} />
          <Stat label="Entrega" value={formatDate(p.dueDate)} tone={late ? "rec" : undefined} note={p.startDate ? `início ${formatDate(p.startDate)}` : undefined} />
          {p.contractedValueCents !== null && <Stat label="Valor contratado" value={formatBRL(p.contractedValueCents)} note={history ? "fechado (histórico)" : "previsto (proposta aceita)"} />}
        </div>
      </Panel>

      {history && <ProjectHistory data={history} />}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {can(actor, "tasks.edit") && <Panel title="Nova tarefa"><TaskQuickAdd projects={[]} users={users} projectId={p.id} canAssign={canAssign} /></Panel>}
          <Panel title={`Tarefas (${d.tasks.length})`} padded={false}>
            {d.tasks.length === 0 ? <p className="px-5 py-5 text-sm text-ink-2">Nenhuma tarefa ainda. Divida a entrega em tarefas com responsável e prazo.</p>
              : <TaskList tasks={[...open, ...d.tasks.filter((t) => !["todo", "doing", "review"].includes(t.status))]} users={users} canAssign={canAssign} showProject={false} meId={actor.userId!} />}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Equipe" padded={false}>
            {d.members.length === 0 ? <p className="px-5 py-4 text-sm text-ink-2">Sem equipe definida.</p> : (
              <ul>{d.members.map((m) => <li key={m.userId} className="flex justify-between border-b border-line px-5 py-2.5 text-sm last:border-0"><span>{m.name}</span><span className="text-ink-3">{m.role}</span></li>)}</ul>
            )}
          </Panel>
          <Panel title="Escopo">
            <KeyValues items={[
              { label: "Proposta de origem", value: d.proposal ? <Link className="font-semibold text-motion" href={`/propostas/${d.proposal.id}`}>#{d.proposal.number} {d.proposal.title}</Link> : "Sem proposta vinculada" },
              { label: "Criado em", value: formatDate(p.createdAt) },
              { label: "Concluído em", value: p.completedAt ? formatDate(p.completedAt) : null },
            ]} />
            {p.description && <p className="mt-4 whitespace-pre-line border-t border-line pt-4 text-sm text-ink-2">{p.description}</p>}
          </Panel>
          {origin && (
            <Panel title="Origem: planilha importada">
              <KeyValues items={[
                { label: "Arquivo", value: can(actor, "projects.import") ? <Link className="font-semibold text-motion" href={`/projetos/importar/${origin.importId}`}>{origin.fileName}</Link> : origin.fileName },
                { label: "Linha", value: origin.rowNumber },
                { label: "Importado em", value: origin.at ? formatDate(origin.at) : null },
              ]} />
              <details className="mt-4 border-t border-line pt-3 text-sm">
                <summary className="cursor-pointer font-semibold text-ink-2">Dados originais da planilha</summary>
                <dl className="mt-2 space-y-1.5">
                  {Object.entries(origin.original).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[minmax(0,40%)_1fr] gap-2"><dt className="text-ink-3">{k}</dt><dd className="whitespace-pre-line break-words text-ink-2">{v}</dd></div>
                  ))}
                </dl>
              </details>
            </Panel>
          )}
          {!history && <p className="text-xs text-ink-3">Custos realizados, margem efetiva e reserva de equipamentos entram com os módulos Financeiro e Equipamentos (próximas fases).</p>}
        </div>
      </div>
    </div>
  );
}
