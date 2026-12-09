"use client";
import Link from "next/link";
import { Bot, Trash2 } from "lucide-react";
import { ActionForm, ActionButton, SelectAction } from "@/components/forms";
import { Badge, Field, Input, Select, cx } from "@/components/ui";
import { TASK_PRIORITY, TASK_STATUS, formatDate } from "@/lib/format";
import { createTaskAction, deleteTaskAction, updateTaskFieldAction } from "./actions";

export type TaskRow = {
  id: string; title: string; description: string | null; status: string; priority: string; dueDate: string | null; projectId: string | null; projectName: string | null;
  companyName: string | null; assigneeId: string | null; assigneeName: string | null; createdVia: string; isOverdue: boolean;
};

const PRIORITY_TONE: Record<string, "neutral" | "pending" | "rec" | "motion"> = { low: "neutral", medium: "motion", high: "pending", urgent: "rec" };

export function TaskQuickAdd({ projects, users, projectId, canAssign }: { projects: { id: string; name: string }[]; users: { id: string; name: string }[]; projectId?: string; canAssign: boolean }) {
  return (
    <ActionForm action={createTaskAction} submitLabel="Adicionar tarefa" resetOnSuccess className="space-y-3">
      {(e) => (
        <>
          {projectId && <input type="hidden" name="projectId" value={projectId} />}
          <Field label="Tarefa" error={e.title}><Input name="title" required placeholder="Ex.: confirmar locação do painel de LED" aria-invalid={!!e.title} /></Field>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {!projectId && (
              <Field label="Projeto"><Select name="projectId" defaultValue=""><option value="">— avulsa —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            )}
            {canAssign && <Field label="Responsável"><Select name="assigneeId" defaultValue=""><option value="">Sem responsável</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>}
            <Field label="Prazo" error={e.dueDate}><Input name="dueDate" type="date" /></Field>
            <Field label="Prioridade"><Select name="priority" defaultValue="medium">{Object.entries(TASK_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </div>
        </>
      )}
    </ActionForm>
  );
}

export function TaskList({ tasks, users, canAssign, showProject = true }: { tasks: TaskRow[]; users: { id: string; name: string }[]; canAssign: boolean; showProject?: boolean; meId?: string }) {
  return (
    <ul>
      {tasks.map((t) => (
        <li key={t.id} className={cx("flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-3 last:border-0", t.status === "done" && "opacity-60")}>
          <div className="min-w-[200px] flex-1">
            <p className={cx("text-sm font-semibold", t.status === "done" && "line-through")}>
              {t.title}
              {t.createdVia === "jarvis" && <Bot size={13} className="ml-1.5 inline text-motion" aria-label="Criada pelo Jarvis" />}
              {t.createdVia === "automation" && <Badge className="ml-1.5">automação</Badge>}
            </p>
            <p className="text-[13px] text-ink-2">
              {showProject && t.projectId ? <Link href={`/projetos/${t.projectId}`} className="hover:text-motion">{t.projectName}</Link> : showProject ? (t.companyName ?? "Avulsa") : null}
              {t.dueDate && <span className={t.isOverdue ? "font-semibold text-rec" : ""}>{showProject ? " · " : ""}prazo {formatDate(t.dueDate)}{t.isOverdue && " (atrasada)"}</span>}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Badge tone={PRIORITY_TONE[t.priority]}>{TASK_PRIORITY[t.priority]}</Badge>
          {canAssign ? (
            <SelectAction label={`Responsável por ${t.title}`} value={t.assigneeId ?? ""} action={updateTaskFieldAction.bind(null, t.id, "assigneeId")}
              options={[{ value: "", label: "Sem responsável" }, ...users.map((u) => ({ value: u.id, label: u.name }))]} className="h-8 w-40 rounded-[var(--radius-control)] border border-line-strong bg-panel px-2 text-[13px]" />
          ) : <span className="w-32 truncate text-[13px] text-ink-2">{t.assigneeName ?? "Sem responsável"}</span>}
          <SelectAction label={`Situação de ${t.title}`} value={t.status} action={updateTaskFieldAction.bind(null, t.id, "status")}
            options={Object.entries(TASK_STATUS).map(([value, label]) => ({ value, label }))} />
          <ActionButton variant="ghost" className="h-8 px-2" action={deleteTaskAction.bind(null, t.id)} confirm={`Excluir a tarefa "${t.title}"?`}><Trash2 size={15} aria-label="Excluir" /></ActionButton>
          </div>
        </li>
      ))}
    </ul>
  );
}
