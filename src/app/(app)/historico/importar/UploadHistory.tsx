"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Upload } from "lucide-react";
import { Button, Input, cx } from "@/components/ui";
import { importHistoryAction } from "../actions";

type Result = { projects: number; billings: number; costItems: number; adjustments: number; partnerEntries: number; issues: number; referenceRows: number; companiesCreated: number; companiesReused: number };

/** Envio dos CSVs do histórico (vários de uma vez). A importação só grava se todos os arquivos passarem na conferência. */
export function UploadHistory() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [label, setLabel] = useState("Planilha de vendas set/2025–dez/2026");
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ result: Result; ignored: string[] } | null>(null);
  const [pending, start] = useTransition();
  const add = (list: FileList | null) => {
    if (!list) return;
    setError(null); setDone(null);
    const csv = [...list].filter((f) => /\.(csv|txt)$/i.test(f.name));
    if (csv.length < list.length) setError("Só arquivos .csv são aceitos; os demais foram deixados de fora.");
    setFiles((prev) => [...prev.filter((p) => !csv.some((c) => c.name === p.name)), ...csv]);
  };
  const send = () => {
    const fd = new FormData();
    files.forEach((f) => fd.append("arquivos", f));
    fd.set("rotulo", label);
    start(async () => {
      const r = await importHistoryAction(fd);
      if (r?.ok) { setDone(r.data as never); setFiles([]); router.refresh(); }
      else setError(r?.message ?? "Não foi possível importar.");
    });
  };
  return (
    <div className="space-y-4">
      <div role="button" tabIndex={0} aria-label="Escolher arquivos CSV do histórico"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={cx("flex cursor-pointer flex-col items-center gap-3 rounded-[var(--radius-panel)] border-2 border-dashed px-6 py-10 text-center",
          over ? "border-motion bg-motion-soft" : "border-line-strong bg-panel hover:border-motion/60")}>
        <span className="rounded-full bg-motion-soft p-3 text-motion"><Upload size={24} /></span>
        <p className="text-[15px] font-semibold">Arraste os arquivos CSV para cá ou <span className="text-motion underline underline-offset-2">escolha no computador</span></p>
        <p className="text-sm text-ink-2">Selecione todos de uma vez (bluemotion_projetos.csv, bluemotion_faturamentos.csv e os demais). Projetos e faturamentos são obrigatórios.</p>
        <input ref={input} type="file" multiple accept=".csv,text/csv" className="sr-only" aria-label="Arquivos CSV" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {files.length > 0 && (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel p-4">
          <p className="mb-2 text-sm font-semibold">{files.length} arquivo(s) selecionado(s)</p>
          <ul className="mb-4 grid gap-1 text-[13px] text-ink-2 sm:grid-cols-2">
            {files.map((f) => <li key={f.name} className="flex items-center justify-between gap-2"><span className="truncate">{f.name}</span><button type="button" className="text-xs text-rec" onClick={() => setFiles(files.filter((x) => x !== f))}>remover</button></li>)}
          </ul>
          <label className="mb-3 block text-[13px] font-semibold text-ink-2">Nome desta carga
            <Input value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1 w-full" />
          </label>
          <Button type="button" onClick={send} disabled={pending}>{pending ? <><LoaderCircle size={16} className="animate-spin" />Conferindo e importando…</> : "Importar histórico"}</Button>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-rec/30 bg-rec-soft px-4 py-2.5 text-sm font-medium text-rec">{error}</p>}
      {done && (
        <div role="status" className="rounded-lg border border-done/30 bg-done-soft px-4 py-3 text-sm">
          <p className="font-semibold">Histórico importado.</p>
          <p className="mt-1 text-ink-2">{done.result.projects} projetos, {done.result.billings} lançamentos, {done.result.costItems} itens de custo, {done.result.adjustments} despesas/ajustes, {done.result.partnerEntries} registros de sócios, {done.result.issues} pontos de conferência e {done.result.referenceRows} linhas das abas auxiliares. Clientes: {done.result.companiesCreated} novos e {done.result.companiesReused} já cadastrados.</p>
          {done.ignored.length > 0 && <p className="mt-1 text-ink-2">Arquivos não reconhecidos (ignorados): {done.ignored.join(", ")}.</p>}
        </div>
      )}
    </div>
  );
}
