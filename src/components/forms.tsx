"use client";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button, FormMessage } from "./ui";
import type { ActionState } from "@/server/web/action";

/** Formulário ligado a uma ação de servidor, com mensagens e erros por campo. */
export function ActionForm({ action, children, submitLabel, pendingLabel, resetOnSuccess, className }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>; children: (errors: Record<string, string>) => ReactNode;
  submitLabel: string; pendingLabel?: string; resetOnSuccess?: boolean; className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && resetOnSuccess) ref.current?.reset(); }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className ?? "space-y-4"} noValidate>
      {children(state?.fieldErrors ?? {})}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? pendingLabel ?? "Salvando…" : submitLabel}</Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

/** Botão que executa uma ação com confirmação opcional (ex.: excluir). Mostra o erro ao lado, se houver. */
export function ActionButton({ action, children, confirm, variant = "secondary", className }: {
  action: () => Promise<ActionState>; children: ReactNode; confirm?: string; variant?: "primary" | "secondary" | "ghost" | "danger"; className?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" variant={variant} className={className} disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          start(async () => { const r = await action(); if (r && !r.ok) setError(r.message ?? "Não foi possível concluir."); });
        }}>
        {pending ? "Aguarde…" : children}
      </Button>
      {error && <span role="alert" className="text-xs font-medium text-rec">{error}</span>}
    </span>
  );
}

/**
 * Botão que pede uma justificativa antes de executar (motivo da perda, da recusa, observação da decisão).
 * O texto é enviado à ação de servidor; erros aparecem dentro do diálogo.
 */
export function ReasonButton({ action, children, title, fieldLabel, required = true, variant = "secondary", confirmLabel = "Confirmar", placeholder }: {
  action: (reason: string) => Promise<ActionState>; children: ReactNode; title: string; fieldLabel: string; required?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger"; confirmLabel?: string; placeholder?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button type="button" variant={variant} onClick={() => { setError(null); ref.current?.showModal(); }}>{children}</Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,440px)] rounded-[var(--radius-panel)] border border-line bg-panel p-0 text-ink shadow-xl">
        <form method="dialog" className="space-y-4 p-5" onSubmit={(e) => {
          e.preventDefault();
          if (required && !text.trim()) { setError("Preencha este campo."); return; }
          start(async () => {
            const r = await action(text.trim());
            if (r && !r.ok) setError(r.message ?? "Não foi possível concluir."); else { setText(""); ref.current?.close(); }
          });
        }}>
          <h2 className="text-base font-semibold">{title}</h2>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-ink-2">{fieldLabel}{!required && " (opcional)"}</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} autoFocus
              className="min-h-24 w-full rounded-[var(--radius-control)] border border-line-strong px-3 py-2 text-sm focus:border-motion focus:outline-none focus:ring-2 focus:ring-motion/20" />
          </label>
          {error && <p role="alert" className="text-sm font-medium text-rec">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>Voltar</Button>
            <Button type="submit" variant={variant === "danger" ? "danger" : "primary"} disabled={pending}>{pending ? "Aguarde…" : confirmLabel}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Seletor que executa uma ação ao mudar (ex.: status de tarefa). Volta ao valor anterior se falhar. */
export function SelectAction({ value, options, action, label, className }: {
  value: string; options: { value: string; label: string }[]; action: (v: string) => Promise<ActionState>; label: string; className?: string;
}) {
  const [current, setCurrent] = useState(value);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setCurrent(value), [value]);
  return (
    <span className="inline-flex flex-col">
      <select aria-label={label} value={current} disabled={pending} className={className ?? "h-8 rounded-[var(--radius-control)] border border-line-strong bg-panel px-2 text-[13px] font-medium"}
        onChange={(e) => {
          const prev = current, next = e.target.value;
          setCurrent(next); setError(null);
          start(async () => { const r = await action(next); if (r && !r.ok) { setCurrent(prev); setError(r.message ?? "Falhou"); } });
        }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <span role="alert" className="mt-0.5 text-[11px] font-medium text-rec">{error}</span>}
    </span>
  );
}
