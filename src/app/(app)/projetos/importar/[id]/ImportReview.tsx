"use client";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Copy, LoaderCircle, Sparkles } from "lucide-react";
import { Badge, Button, Notice, Panel, Stat, cx, td, th } from "@/components/ui";
import { BUSINESS_LINES, PROJECT_STATUS, formatDateTime } from "@/lib/format";
import { IMPORT_FIELDS, FIELD_KEYS } from "@/lib/project-import/fields";
import type { ColumnMap, FieldKey, PreviewRow, RowEdit, RowEdits } from "@/lib/project-import/types";
import type { ImportReview as Review } from "@/server/modules/project-import";
import { discardImportAction, executeImportAction, saveImportDraftAction } from "../actions";

const SOURCE: Record<string, { label: string; tone: "done" | "motion" | "neutral" }> = {
  nome: { label: "Pelo nome da coluna", tone: "done" },
  conteudo: { label: "Pelo conteúdo", tone: "motion" },
  jarvis: { label: "Sugerido pelo Jarvis", tone: "motion" },
  manual: { label: "Escolhido por você", tone: "neutral" },
};
type Filter = "todos" | "prontos" | "problemas" | "duplicados" | "fora";
const ctl = "h-8 rounded-md border border-line bg-panel px-2 text-[13px] focus:border-motion focus:outline-none disabled:bg-canvas";

export function ImportReview({ initial }: { initial: Review }) {
  const router = useRouter();
  const [review, setReview] = useState(initial);
  const [mapping, setMapping] = useState<ColumnMap[]>(initial.columns.map(({ samples: _s, ...c }) => c));
  const [edits, setEdits] = useState<RowEdits>(initial.edits);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("todos");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState<null | "import" | "discard">(null);
  const [running, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { preview, options } = review;
  const canEdit = options.canEdit;

  /** Salva no servidor (com pequena espera para agrupar digitação) e recebe a pré-visualização recalculada. */
  const persist = (payload: Record<string, unknown>, delay = 450) => {
    if (timer.current) clearTimeout(timer.current);
    setSaving(true);
    timer.current = setTimeout(async () => {
      const n = ++seq.current;
      const r = await saveImportDraftAction(review.id, payload);
      if (n !== seq.current) return; // chegou uma resposta mais nova
      setSaving(false);
      if (!r?.ok) { setError(r?.message ?? "Não foi possível salvar a conferência."); return; }
      setError(null);
      const next = r.data!.review as Review;
      setReview(next);
      if ("sheetIndex" in payload || "headerRow" in payload) { setMapping(next.columns.map(({ samples: _s, ...c }) => c)); setEdits(next.edits); }
    }, delay);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const setField = (column: number, field: FieldKey | null) => {
    const next = mapping.map((m) => {
      if (m.column === column) return { ...m, field, source: "manual" as const, confidence: 1 };
      if (field && !IMPORT_FIELDS[field].multi && m.field === field) return { ...m, field: null, source: "manual" as const, confidence: 1 };
      return m;
    });
    setMapping(next);
    persist({ mapping: next, edits }, 0);
  };
  const editRow = (rowNumber: number, patch: RowEdit, delay = 450) => {
    const next = { ...edits, [rowNumber]: { ...edits[rowNumber], ...patch } };
    setEdits(next);
    persist({ mapping, edits: next }, delay);
  };
  const val = <K extends keyof RowEdit>(r: PreviewRow, k: K, fallback: RowEdit[K]) => (edits[r.rowNumber]?.[k] ?? fallback) as NonNullable<RowEdit[K]>;

  const rows = preview.rows.filter((r) =>
    filter === "todos" ? true : filter === "prontos" ? r.ready : filter === "problemas" ? r.include && r.issues.some((i) => i.level === "error")
      : filter === "duplicados" ? !!r.duplicateOf : !r.include);
  const counts: Record<Filter, number> = {
    todos: preview.summary.total, prontos: preview.summary.ready, problemas: preview.summary.withErrors,
    duplicados: preview.summary.duplicates, fora: preview.summary.excluded,
  };

  const execute = () => start(async () => {
    const r = await executeImportAction(review.id);
    dialog.current?.close(); setConfirming(null);
    if (!r?.ok) { setError(r?.message ?? "A importação não foi concluída."); return; }
    router.refresh();
  });
  const discard = () => start(async () => {
    const r = await discardImportAction(review.id);
    if (r?.ok) router.push("/projetos/importar"); else setError(r?.message ?? "Não foi possível descartar.");
  });

  return (
    <div className="pb-28">
      {review.sameFileBefore && (
        <Notice tone="pending">Esta mesma planilha já foi importada em {formatDateTime(review.sameFileBefore.at)} por {review.sameFileBefore.by}. Projetos que já existem aparecem como duplicados e são pulados.</Notice>
      )}
      {review.aiNote && <div className="mt-3"><Notice tone="motion"><span className="inline-flex items-center gap-1.5"><Sparkles size={14} />{review.aiNote}</span></Notice></div>}
      {!canEdit && <div className="mt-3"><Notice tone="pending">Somente quem enviou a planilha pode conferir e importar.</Notice></div>}

      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Projetos identificados" value={preview.summary.total} />
        <Stat label="Prontos para importar" value={preview.summary.ready} tone="done" />
        <Stat label="Com problemas" value={preview.summary.withErrors} tone={preview.summary.withErrors ? "rec" : undefined} />
        <Stat label="Duplicados" value={preview.summary.duplicates} tone={preview.summary.duplicates ? "pending" : undefined} />
        <Stat label="Clientes novos" value={preview.summary.newClients} />
        <Stat label="Tarefas a criar" value={preview.summary.tasks} />
      </div>

      {(review.sheets.length > 1 || review.headerOptions.length > 1) && (
        <div className="mt-6 flex flex-wrap items-end gap-4 rounded-[var(--radius-panel)] border border-line bg-panel px-5 py-4">
          {review.sheets.length > 1 && (
            <label className="text-[13px] font-semibold text-ink-2">Aba da planilha
              <select aria-label="Aba da planilha" disabled={!canEdit} value={review.sheetIndex} onChange={(e) => persist({ sheetIndex: Number(e.target.value) }, 0)} className={cx(ctl, "mt-1 block min-w-48")}>
                {review.sheets.map((s, i) => <option key={i} value={i}>{s.name} ({s.rows} linhas)</option>)}
              </select>
            </label>
          )}
          <label className="min-w-0 flex-1 text-[13px] font-semibold text-ink-2">Linha do cabeçalho (nomes das colunas)
            <select aria-label="Linha do cabeçalho" disabled={!canEdit} value={review.headerRow} onChange={(e) => persist({ headerRow: Number(e.target.value) }, 0)} className={cx(ctl, "mt-1 block w-full max-w-[34rem]")}>
              {review.headerOptions.map((o) => <option key={o.index} value={o.index}>Linha {o.index + 1}: {o.text}</option>)}
            </select>
          </label>
        </div>
      )}

      <Panel className="mt-6" title="Correspondência das colunas" padded={false}
        action={saving ? <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-3"><LoaderCircle size={14} className="animate-spin" />Atualizando…</span> : null}>
        {preview.notes.length > 0 && (
          <ul className="space-y-1.5 border-b border-line px-5 py-3">
            {preview.notes.map((n, i) => <li key={i} className={cx("flex gap-2 text-[13px]", n.level === "error" ? "font-semibold text-rec" : "text-pending")}><CircleAlert size={15} className="mt-0.5 shrink-0" />{n.message}</li>)}
          </ul>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className={th + " text-left"}>Coluna da planilha</th><th className={th + " text-left"}>Exemplos</th><th className={th + " text-left"}>Campo no sistema</th><th className={th + " text-left"}>Reconhecimento</th></tr></thead>
            <tbody>
              {review.columns.map((c) => {
                const m = mapping.find((x) => x.column === c.column) ?? c;
                return (
                  <tr key={c.column}>
                    <td className={td + " font-semibold"}>{c.header}</td>
                    <td className={td + " max-w-[22rem] text-[13px] text-ink-2"}><span className="line-clamp-2">{c.samples.join(" · ") || "—"}</span></td>
                    <td className={td}>
                      <select aria-label={`Campo para a coluna ${c.header}`} disabled={!canEdit} value={m.field ?? ""} onChange={(e) => setField(c.column, (e.target.value || null) as FieldKey | null)} className={cx(ctl, "min-w-52")}>
                        <option value="">— Ignorar esta coluna —</option>
                        {FIELD_KEYS.map((k) => (
                          <option key={k} value={k} disabled={IMPORT_FIELDS[k].financial && !options.canFinancial}>
                            {IMPORT_FIELDS[k].label}{IMPORT_FIELDS[k].required ? " *" : ""}{IMPORT_FIELDS[k].financial && !options.canFinancial ? " (sem permissão)" : ""}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={td}>{m.field && m.source ? <Badge tone={SOURCE[m.source].tone}>{SOURCE[m.source].label}</Badge> : <Badge tone="pending">Não reconhecida</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-xs text-ink-3">* Obrigatório. Colunas ignoradas continuam guardadas nos dados originais de cada projeto importado.</p>
      </Panel>

      <Panel className="mt-6" title="Projetos encontrados" padded={false}>
        <div className="flex flex-wrap gap-1.5 border-b border-line px-5 py-3" role="tablist" aria-label="Filtrar linhas">
          {([["todos", "Todos"], ["prontos", "Prontos"], ["problemas", "Com problemas"], ["duplicados", "Duplicados"], ["fora", "Fora da importação"]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
              className={cx("rounded-full px-3 py-1 text-[13px] font-semibold", filter === k ? "bg-studio text-white" : "bg-canvas text-ink-2 hover:text-ink")}>
              {label} <span className="tabular opacity-70">{counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] text-sm">
            <thead><tr>
              <th className={th + " w-10"}><span className="sr-only">Importar</span></th><th className={th + " text-left"}>Linha</th>
              <th className={th + " text-left"}>Projeto *</th><th className={th + " text-left"}>Cliente *</th><th className={th + " text-left"}>Responsável</th>
              <th className={th + " text-left"}>Início</th><th className={th + " text-left"}>Prazo</th><th className={th + " text-left"}>Status</th><th className={th + " text-left"}>Área</th>
              {options.canFinancial && <th className={th + " text-left"}>Valor</th>}
              <th className={th + " text-left"}>Situação</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={11} className="px-5 py-6 text-center text-ink-2">Nenhuma linha neste filtro.</td></tr>}
              {rows.map((r) => {
                const errors = r.issues.filter((i) => i.level === "error");
                const warnings = r.issues.filter((i) => i.level === "warning");
                const expanded = open.has(r.rowNumber);
                const dis = !canEdit;
                return (
                  <Fragment key={r.rowNumber}>
                    <tr data-linha={r.rowNumber} className={cx(!r.include && "opacity-55", errors.length && r.include ? "bg-rec-soft/40" : "")}>
                      <td className={td}><input type="checkbox" aria-label={`Importar a linha ${r.rowNumber}`} disabled={dis} checked={val(r, "include", r.include)} onChange={(e) => editRow(r.rowNumber, { include: e.target.checked }, 0)} className="size-4 accent-[var(--color-motion)]" /></td>
                      <td className={td}>
                        <button type="button" onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(r.rowNumber)) n.delete(r.rowNumber); else n.add(r.rowNumber); return n; })}
                          className="inline-flex items-center gap-1 font-semibold tabular text-ink-2 hover:text-motion" aria-expanded={expanded} aria-label={`Detalhes da linha ${r.rowNumber}`}>
                          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{r.rowNumber}
                        </button>
                      </td>
                      <td className={td}><input aria-label={`Projeto da linha ${r.rowNumber}`} disabled={dis} value={val(r, "name", r.name)} onChange={(e) => editRow(r.rowNumber, { name: e.target.value })} className={cx(ctl, "w-56", errors.some((x) => x.field === "name") && "border-rec")} /></td>
                      <td className={td}>
                        <input aria-label={`Cliente da linha ${r.rowNumber}`} list="bm-clientes" disabled={dis} value={val(r, "client", r.clientName)}
                          onChange={(e) => editRow(r.rowNumber, { client: e.target.value, clientChoice: undefined })} className={cx(ctl, "w-48", errors.some((x) => x.field === "client") && "border-rec")} />
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-[12px]">
                          {r.client?.mode === "existing" && <Badge tone="done">Já cadastrado</Badge>}
                          {r.client?.mode === "new" && <Badge tone="motion">Cliente novo</Badge>}
                          {r.client?.mode === "new" && !dis && r.client.similar.map((s) => (
                            <button key={s.id} type="button" onClick={() => editRow(r.rowNumber, { clientChoice: `existing:${s.id}`, client: s.name }, 0)} className="rounded border border-line px-1.5 py-px text-ink-2 hover:border-motion hover:text-motion">Usar “{s.name}”</button>
                          ))}
                          {r.client?.mode === "new" && r.client.similar.length > 0 && edits[r.rowNumber]?.clientChoice !== "new" && !dis && (
                            <button type="button" onClick={() => editRow(r.rowNumber, { clientChoice: "new" }, 0)} className="rounded border border-line px-1.5 py-px text-ink-2 hover:border-motion hover:text-motion">É outro cliente</button>
                          )}
                        </div>
                      </td>
                      <td className={td}>
                        <select aria-label={`Responsável da linha ${r.rowNumber}`} disabled={dis} value={val(r, "ownerId", r.ownerId ?? "")} onChange={(e) => editRow(r.rowNumber, { ownerId: e.target.value }, 0)} className={cx(ctl, "w-40")}>
                          <option value="">{r.ownerName && !r.ownerId ? `“${r.ownerName}” → você` : "Quem importar"}</option>
                          {options.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      </td>
                      <td className={td}><input type="date" aria-label={`Início da linha ${r.rowNumber}`} disabled={dis} value={val(r, "startDate", r.startDate ?? "")} onChange={(e) => editRow(r.rowNumber, { startDate: e.target.value })} className={cx(ctl, "w-36")} /></td>
                      <td className={td}><input type="date" aria-label={`Prazo da linha ${r.rowNumber}`} disabled={dis} value={val(r, "dueDate", r.dueDate ?? "")} onChange={(e) => editRow(r.rowNumber, { dueDate: e.target.value })} className={cx(ctl, "w-36", errors.some((x) => x.field === "dueDate") && "border-rec")} /></td>
                      <td className={td}>
                        <select aria-label={`Status da linha ${r.rowNumber}`} disabled={dis} value={val(r, "status", r.status)} onChange={(e) => editRow(r.rowNumber, { status: e.target.value as RowEdit["status"] }, 0)} className={cx(ctl, "w-36")}>
                          {Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                        {r.statusRaw && <span className="mt-1 block text-[11.5px] text-ink-3">Planilha: {r.statusRaw}</span>}
                      </td>
                      <td className={td}>
                        <select aria-label={`Área da linha ${r.rowNumber}`} disabled={dis} value={val(r, "businessLine", r.businessLine)} onChange={(e) => editRow(r.rowNumber, { businessLine: e.target.value as RowEdit["businessLine"] }, 0)} className={cx(ctl, "w-32")}>
                          {Object.entries(BUSINESS_LINES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      </td>
                      {options.canFinancial && (
                        <td className={td}>
                          <input aria-label={`Valor da linha ${r.rowNumber}`} disabled={dis} value={val(r, "value", r.valueCents === null ? "" : (r.valueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }))}
                            onChange={(e) => editRow(r.rowNumber, { value: e.target.value })} className={cx(ctl, "w-28 text-right tabular")} />
                        </td>
                      )}
                      <td className={td + " min-w-64"}>
                        {!r.include ? <Badge>Fora da importação</Badge>
                          : errors.length ? <Badge tone="rec">Precisa de correção</Badge>
                          : r.duplicateOf && r.duplicateAction === "skip" ? <Badge tone="pending">Duplicado: será pulado</Badge>
                          : <Badge tone="done">Pronto</Badge>}
                        {r.tasks.length > 0 && <span className="ml-1.5 text-[12px] text-ink-3">{r.tasks.length} tarefa(s)</span>}
                        <ul className="mt-1.5 space-y-1">
                          {[...errors, ...warnings].map((i, k) => (
                            <li key={k} className={cx("flex gap-1.5 text-[12px] leading-snug", i.level === "error" ? "font-semibold text-rec" : "text-ink-2")}>
                              {i.level === "error" ? <CircleAlert size={13} className="mt-0.5 shrink-0" /> : <AlertTriangle size={13} className="mt-0.5 shrink-0 text-pending" />}{i.message}
                            </li>
                          ))}
                        </ul>
                        {r.duplicateOf && !dis && (
                          <select aria-label={`O que fazer com o duplicado da linha ${r.rowNumber}`} value={r.duplicateAction} onChange={(e) => editRow(r.rowNumber, { duplicate: e.target.value as "skip" | "create" }, 0)} className={cx(ctl, "mt-1.5 w-full")}>
                            <option value="skip">Pular (não altera o que já existe)</option>
                            <option value="create">Criar outro projeto mesmo assim</option>
                          </select>
                        )}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-canvas/50">
                        <td />
                        <td colSpan={options.canFinancial ? 10 : 9} className="px-4 pb-4 pt-2">
                          <div className="grid gap-4 text-[13px] md:grid-cols-2 xl:grid-cols-4">
                            <Block title="Descrição / escopo">{r.description}</Block>
                            <Block title="Etapas e pendências (viram tarefas)">
                              {r.tasks.length > 0 && <ul className="space-y-0.5">{r.tasks.map((t, i) => <li key={i} className="flex gap-1.5">{t.done ? <CheckCircle2 size={14} className="mt-0.5 text-done" /> : <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ink-3" />}{t.title}{t.kind === "pendencia" && <span className="text-ink-3">(pendência)</span>}</li>)}</ul>}
                            </Block>
                            <Block title="Fornecedores e observações">{[r.suppliers && `Fornecedores: ${r.suppliers}`, r.notes].filter(Boolean).join("\n\n") || null}</Block>
                            <Block title="Dados originais da linha">
                              <dl className="space-y-0.5">{Object.entries(r.original).map(([k, v]) => <div key={k}><dt className="inline text-ink-3">{k}: </dt><dd className="inline break-words">{v}</dd></div>)}</dl>
                            </Block>
                          </div>
                          {r.duplicateOf?.kind === "existente" && <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-ink-2"><Copy size={13} />Já cadastrado: <a className="font-semibold text-motion" href={`/projetos/${r.duplicateOf.projectId}`} target="_blank" rel="noreferrer">projeto #{r.duplicateOf.number} — {r.duplicateOf.name}</a></p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <datalist id="bm-clientes">{options.companies.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      </Panel>

      {canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-panel/95 backdrop-blur lg:left-60">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-6 py-3.5">
            <p className="text-[13.5px] text-ink-2">
              <b className="text-ink">{preview.summary.ready} projeto(s)</b> prontos · {preview.summary.newClients} cliente(s) novo(s) · {preview.summary.tasks} tarefa(s)
              {error && <span role="alert" className="ml-3 font-semibold text-rec">{error}</span>}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" type="button" disabled={running} onClick={() => { setConfirming("discard"); dialog.current?.showModal(); }}>Descartar</Button>
              <Button type="button" disabled={saving || running || preview.summary.ready === 0} onClick={() => { setConfirming("import"); dialog.current?.showModal(); }}>
                Importar {preview.summary.ready} projeto(s)
              </Button>
            </div>
          </div>
        </div>
      )}

      <dialog ref={dialog} onClose={() => setConfirming(null)} className="m-auto w-[min(32rem,92vw)] rounded-[var(--radius-panel)] border border-line bg-panel p-0 backdrop:bg-studio/50">
        {confirming === "discard" && (
          <div className="p-6">
            <h2 className="text-lg font-semibold">Descartar esta importação?</h2>
            <p className="mt-3 text-sm text-ink-2">Nada será importado e a planilha lida será apagada do sistema. O registro fica no histórico como descartado.</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" type="button" disabled={running} onClick={() => dialog.current?.close()}>Voltar</Button>
              <Button variant="danger" type="button" disabled={running} onClick={discard}>Descartar</Button>
            </div>
          </div>
        )}
        {confirming === "import" && (
          <div className="p-6">
            <h2 className="text-lg font-semibold">Confirmar importação</h2>
            <ul className="mt-3 space-y-1.5 text-sm text-ink-2">
              <li>• <b className="text-ink">{preview.summary.ready}</b> projeto(s) serão criados, com status, prazos e responsáveis conferidos.</li>
              <li>• <b className="text-ink">{preview.summary.newClients}</b> cliente(s) novo(s) serão cadastrados.</li>
              <li>• <b className="text-ink">{preview.summary.tasks}</b> tarefa(s) serão criadas a partir das etapas e pendências.</li>
              <li>• Linhas com problema, desmarcadas ou duplicadas ficam de fora e aparecem no resultado.</li>
              <li>• Nenhum projeto ou cliente existente será alterado.</li>
            </ul>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" type="button" disabled={running} onClick={() => dialog.current?.close()}>Voltar</Button>
              <Button type="button" disabled={running} onClick={execute}>{running ? <><LoaderCircle size={16} className="animate-spin" />Importando…</> : "Confirmar importação"}</Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-ink-3">{title}</p>
      <div className="whitespace-pre-line text-ink-2">{children || <span className="text-ink-3">—</span>}</div>
    </div>
  );
}

