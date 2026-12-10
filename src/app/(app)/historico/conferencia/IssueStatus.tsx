"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { updateIssueAction } from "../actions";

const OPTIONS = [
  { value: "pending", label: "Pendente" },
  { value: "checked", label: "Conferido — está correto" },
  { value: "fixed", label: "Corrigido" },
  { value: "ignored", label: "Desconsiderado" },
];

/** Registra a conferência de um ponto: situação e observação de quem conferiu. */
export function IssueStatus({ id, status, note }: { id: string; status: string; note: string | null }) {
  const [s, setS] = useState(status);
  const [n, setN] = useState(note ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dirty = s !== status || n !== (note ?? "");
  return (
    <form className="flex min-w-56 flex-col gap-1.5" onSubmit={(e) => {
      e.preventDefault();
      setMsg(null);
      start(async () => { const r = await updateIssueAction(id, s, n); setMsg(r && !r.ok ? { ok: false, text: r.message ?? "Falhou" } : { ok: true, text: "Salvo" }); });
    }}>
      <select aria-label="Situação da conferência" value={s} onChange={(e) => setS(e.target.value)} className="h-8 rounded-[var(--radius-control)] border border-line-strong bg-panel px-2 text-[13px] font-medium">
        {OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <textarea aria-label="Observação" value={n} onChange={(e) => setN(e.target.value)} placeholder="O que foi verificado (opcional)" rows={2}
        className="rounded-[var(--radius-control)] border border-line-strong px-2 py-1 text-[13px] focus:border-motion focus:outline-none" />
      {dirty && <Button type="submit" variant="secondary" disabled={pending} className="h-8 self-start px-3 text-[13px]">{pending ? "Salvando…" : "Salvar"}</Button>}
      {msg && <span role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-xs text-done" : "text-xs text-rec"}>{msg.text}</span>}
    </form>
  );
}
