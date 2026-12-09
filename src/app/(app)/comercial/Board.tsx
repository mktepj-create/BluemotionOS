"use client";
import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { CalendarClock, GripVertical } from "lucide-react";
import { cx, Button } from "@/components/ui";
import { formatBRL, formatDate, BUSINESS_LINES } from "@/lib/format";
import { moveOpportunityAction } from "./actions";

export type BoardCard = {
  id: string; number: number; title: string; companyName: string; estimatedValueCents: number | null; probability: number | null;
  nextAction: string | null; nextActionDate: string | null; ownerName: string | null; businessLines: string[]; stageId: string;
};
export type BoardColumn = { stage: { id: string; key: string; name: string; kind: "open" | "won" | "lost" }; items: BoardCard[]; totalCents: number };

export function Board({ columns, today, canEdit }: { columns: BoardColumn[]; today: string; canEdit: boolean }) {
  const [cols, moveLocal] = useOptimistic(columns, (state, m: { id: string; toStageId: string }) => {
    const card = state.flatMap((c) => c.items).find((i) => i.id === m.id);
    if (!card) return state;
    return state.map((c) => {
      const items = c.items.filter((i) => i.id !== m.id);
      if (c.stage.id === m.toStageId) items.unshift({ ...card, stageId: m.toStageId });
      return { ...c, items, totalCents: items.reduce((a, i) => a + (i.estimatedValueCents ?? 0), 0) };
    });
  });
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [lost, setLost] = useState<{ id: string; stageKey: string; stageId: string } | null>(null);
  const [reason, setReason] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  const move = (id: string, stageId: string, reasonText?: string) => {
    const col = cols.find((c) => c.stage.id === stageId);
    const current = cols.find((c) => c.items.some((i) => i.id === id));
    if (!col || !current || current.stage.id === stageId) return;
    if (col.stage.kind === "lost" && !reasonText) { setLost({ id, stageKey: col.stage.key, stageId }); setReason(""); dialog.current?.showModal(); return; }
    setError(null);
    start(async () => {
      moveLocal({ id, toStageId: stageId });
      const r = await moveOpportunityAction(id, col.stage.key, reasonText);
      if (r && !r.ok) setError(r.message ?? "Não foi possível mover.");
    });
  };

  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm font-medium text-rec">{error}</p>}
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex min-w-max gap-3">
          {cols.map((c) => (
            <section key={c.stage.id} aria-label={c.stage.name}
              onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(c.stage.id); } }}
              onDragLeave={() => setOver((o) => (o === c.stage.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/opp"); if (id) move(id, c.stage.id); }}
              className={cx("flex w-[272px] shrink-0 flex-col rounded-[var(--radius-panel)] border bg-canvas/70", over === c.stage.id ? "border-motion bg-motion-soft/60" : "border-line")}>
              <header className="flex items-baseline justify-between gap-2 px-3 pb-2 pt-3">
                <h2 className={cx("text-[13px] font-semibold", c.stage.kind === "won" ? "text-done" : c.stage.kind === "lost" ? "text-rec" : "text-ink")}>{c.stage.name}</h2>
                <span className="text-xs text-ink-3 tabular">{c.items.length}{c.totalCents > 0 && ` · ${formatBRL(c.totalCents)}`}</span>
              </header>
              <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                {c.items.map((i) => {
                  const late = i.nextActionDate && i.nextActionDate < today;
                  return (
                    <li key={i.id} draggable={canEdit} onDragStart={(e) => { e.dataTransfer.setData("text/opp", i.id); e.dataTransfer.effectAllowed = "move"; }}
                      className="group rounded-[var(--radius-control)] border border-line bg-panel p-3 shadow-[0_1px_0_rgba(20,27,45,0.04)] hover:border-line-strong">
                      <div className="flex items-start gap-1.5">
                        {canEdit && <GripVertical size={14} className="mt-0.5 shrink-0 cursor-grab text-ink-3 opacity-0 group-hover:opacity-100" aria-hidden />}
                        <div className="min-w-0 flex-1">
                          <Link href={`/comercial/${i.id}`} className="block text-sm font-semibold leading-snug hover:text-motion">{i.title}</Link>
                          <p className="truncate text-[13px] text-ink-2">{i.companyName}</p>
                        </div>
                      </div>
                      <p className="mt-2 flex items-center justify-between text-[13px]">
                        <span className="font-semibold tabular">{i.estimatedValueCents !== null ? formatBRL(i.estimatedValueCents) : <span className="font-normal text-ink-3">sem valor</span>}</span>
                        {i.probability !== null && c.stage.kind === "open" && <span className="text-ink-3 tabular">{i.probability}%</span>}
                      </p>
                      {i.businessLines.length > 0 && <p className="mt-1 truncate text-[12px] text-ink-3">{i.businessLines.map((b) => BUSINESS_LINES[b] ?? b).join(" · ")}</p>}
                      {i.nextAction && c.stage.kind === "open" && (
                        <p className={cx("mt-2 flex items-start gap-1 text-[12px]", late ? "font-semibold text-rec" : "text-ink-2")}>
                          <CalendarClock size={13} className="mt-px shrink-0" />
                          <span className="min-w-0">{i.nextAction}{i.nextActionDate && ` · ${formatDate(i.nextActionDate, { day: "2-digit", month: "2-digit" })}`}</span>
                        </p>
                      )}
                      {canEdit && (
                        <select aria-label={`Mover ${i.title} para outra etapa`} value={c.stage.id} onChange={(e) => move(i.id, e.target.value)}
                          className="mt-2 h-7 w-full rounded border border-line bg-canvas px-1.5 text-[12px] text-ink-2 md:hidden">
                          {cols.map((o) => <option key={o.stage.id} value={o.stage.id}>{o.stage.name}</option>)}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <dialog ref={dialog} className="m-auto w-[min(92vw,420px)] rounded-[var(--radius-panel)] border border-line bg-panel p-0 shadow-xl">
        <form method="dialog" className="space-y-4 p-5" onSubmit={(e) => {
          e.preventDefault();
          if (!reason.trim() || !lost) return;
          dialog.current?.close();
          move(lost.id, lost.stageId, reason.trim());
          setLost(null);
        }}>
          <h2 className="text-base font-semibold">Por que esta oportunidade foi perdida?</h2>
          <p className="text-sm text-ink-2">O motivo alimenta a análise de conversão (preço, prazo, concorrente, escopo…).</p>
          <textarea required value={reason} onChange={(e) => setReason(e.target.value)} autoFocus
            className="min-h-24 w-full rounded-[var(--radius-control)] border border-line-strong px-3 py-2 text-sm focus:border-motion focus:outline-none focus:ring-2 focus:ring-motion/20" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { dialog.current?.close(); setLost(null); }}>Cancelar</Button>
            <Button type="submit" variant="danger">Marcar como perdida</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
