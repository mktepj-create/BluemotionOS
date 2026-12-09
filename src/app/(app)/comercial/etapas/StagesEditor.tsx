"use client";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { ActionForm } from "@/components/forms";
import { Badge, Button, Field, Input, Select } from "@/components/ui";
import { createStageAction, swapStagesAction, updateStageAction } from "../actions";

type S = { id: string; name: string; kind: "open" | "won" | "lost"; position: number; isActive: boolean; defaultProbability: number };

export function StagesEditor({ stages }: { stages: S[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string } | null>) => start(async () => { setError(null); const r = await fn(); if (r && !r.ok) setError(r.message ?? "Falhou"); });
  return (
    <div>
      {error && <p role="alert" className="px-5 pt-3 text-sm font-medium text-rec">{error}</p>}
      <ul>
        {stages.map((s, i) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 last:border-0">
            <span className="flex flex-col">
              <button type="button" aria-label="Subir" disabled={pending || i === 0} onClick={() => run(() => swapStagesAction(s.id, s.position, stages[i - 1].id, stages[i - 1].position))} className="text-ink-3 hover:text-ink disabled:opacity-30"><ArrowUp size={14} /></button>
              <button type="button" aria-label="Descer" disabled={pending || i === stages.length - 1} onClick={() => run(() => swapStagesAction(s.id, s.position, stages[i + 1].id, stages[i + 1].position))} className="text-ink-3 hover:text-ink disabled:opacity-30"><ArrowDown size={14} /></button>
            </span>
            <form className="flex min-w-0 flex-1 flex-wrap items-center gap-2" onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              run(() => updateStageAction(s.id, { name: String(fd.get("name")), defaultProbability: Number(fd.get("p")) }));
            }}>
              <Input name="name" defaultValue={s.name} aria-label="Nome da etapa" className="h-9 min-w-40 flex-1" />
              <Input name="p" type="number" min={0} max={100} defaultValue={s.defaultProbability} aria-label="Probabilidade padrão (%)" className="h-9 w-20" />
              <Button type="submit" variant="secondary" disabled={pending}>Salvar</Button>
            </form>
            <Badge tone={s.kind === "won" ? "done" : s.kind === "lost" ? "rec" : "neutral"}>{s.kind === "won" ? "Ganho" : s.kind === "lost" ? "Perda" : "Aberta"}</Badge>
            <label className="flex items-center gap-1.5 text-sm text-ink-2">
              <input type="checkbox" checked={s.isActive} disabled={pending} onChange={(e) => run(() => updateStageAction(s.id, { isActive: e.target.checked }))} className="accent-[var(--color-motion)]" />Ativa
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NewStageForm() {
  return (
    <ActionForm action={createStageAction} submitLabel="Criar etapa" resetOnSuccess>
      {(e) => (
        <>
          <Field label="Nome" error={e.name}><Input name="name" required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo"><Select name="kind" defaultValue="open"><option value="open">Aberta</option><option value="won">Ganho</option><option value="lost">Perda</option></Select></Field>
            <Field label="Probabilidade (%)" error={e.defaultProbability}><Input name="defaultProbability" type="number" min={0} max={100} defaultValue={20} /></Field>
          </div>
        </>
      )}
    </ActionForm>
  );
}
