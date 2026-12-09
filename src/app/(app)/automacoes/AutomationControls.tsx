"use client";
import { useState, useTransition } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui";
import { runAutomationNowAction, toggleAutomationAction } from "./actions";

export function AutomationControls({ automationKey, enabled, canManage }: { automationKey: string; enabled: boolean; canManage: boolean }) {
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!canManage) return <span className="text-sm text-ink-3">{on ? "Ativa" : "Desativada"}</span>;
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <span className="relative inline-flex h-5 w-9 items-center">
            <input type="checkbox" role="switch" checked={on} disabled={pending} className="peer sr-only"
              onChange={(e) => { const v = e.target.checked; setOn(v); start(async () => { const r = await toggleAutomationAction(automationKey, v); if (r && !r.ok) { setOn(!v); setMsg({ ok: false, text: r.message ?? "Falhou" }); } }); }} />
            <span className="absolute inset-0 rounded-full bg-line-strong transition-colors peer-checked:bg-done peer-focus-visible:ring-2 peer-focus-visible:ring-motion" />
            <span className="absolute left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
          </span>
          {on ? "Ativa" : "Desativada"}
        </label>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => { setMsg(null); const r = await runAutomationNowAction(automationKey); setMsg({ ok: !!r?.ok, text: r?.message ?? "" }); })}>
          <Play size={14} />{pending ? "Executando…" : "Executar agora"}
        </Button>
      </div>
      {msg?.text && <p role="status" className={msg.ok ? "text-xs font-medium text-done" : "text-xs font-medium text-rec"}>{msg.text}</p>}
    </div>
  );
}
