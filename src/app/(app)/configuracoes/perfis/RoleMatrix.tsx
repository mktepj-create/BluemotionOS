"use client";
import { useState, useTransition } from "react";
import { Button, FormMessage } from "@/components/ui";
import type { ActionState } from "@/server/web/action";

export function PermissionChecklist({ groups, initial, locked, save, saveLabel = "Salvar permissões" }: {
  groups: { title: string; items: { key: string; label: string }[] }[]; initial: string[]; locked?: boolean;
  save: (perms: string[]) => Promise<ActionState>; saveLabel?: string;
}) {
  const [sel, setSel] = useState(new Set(initial));
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => (
          <fieldset key={g.title}>
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-3">{g.title}</legend>
            {g.items.map((i) => (
              <label key={i.key} className="flex items-start gap-2 py-0.5 text-[13px]">
                <input type="checkbox" className="mt-0.5 accent-[var(--color-motion)]" disabled={locked} checked={sel.has(i.key)}
                  onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(i.key); else n.delete(i.key); return n; })} />
                <span>{i.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {!locked && (
        <div className="mt-4 flex items-center gap-3">
          <Button type="button" disabled={pending} onClick={() => start(async () => setState(await save([...sel])))}>{pending ? "Salvando…" : saveLabel}</Button>
          <FormMessage state={state} />
        </div>
      )}
    </div>
  );
}
