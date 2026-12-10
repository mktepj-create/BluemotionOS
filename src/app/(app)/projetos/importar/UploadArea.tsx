"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, LoaderCircle, Upload } from "lucide-react";
import { cx } from "@/components/ui";
import { uploadImportAction } from "./actions";

const ACCEPT = [".csv", ".xlsx", ".xls"];
const MAX = 10 * 1024 * 1024;

/** Área de envio: arrastar e soltar ou escolher no computador. Ao enviar, abre a conferência. */
export function UploadArea() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (f: File | undefined) => {
    if (!f || pending) return;
    setError(null);
    const ext = `.${f.name.split(".").pop()?.toLowerCase()}`;
    if (!ACCEPT.includes(ext)) { setError("Formato não aceito. Envie um arquivo .csv, .xlsx ou .xls."); return; }
    if (f.size > MAX) { setError("O arquivo passa de 10 MB. Divida a planilha ou remova abas que não são de projetos."); return; }
    setFile(f.name);
    const fd = new FormData();
    fd.set("arquivo", f);
    start(async () => {
      const r = await uploadImportAction(fd);
      if (r?.ok && r.data?.id) router.push(`/projetos/importar/${r.data.id as string}`);
      else { setError(r?.message ?? "Não foi possível ler o arquivo."); setFile(null); }
    });
  };

  return (
    <div>
      <div
        role="button" tabIndex={0} aria-label="Enviar planilha de projetos"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files?.[0]); }}
        className={cx("flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[var(--radius-panel)] border-2 border-dashed px-6 py-12 text-center transition-colors",
          over ? "border-motion bg-motion-soft" : "border-line-strong bg-panel hover:border-motion/60 hover:bg-canvas")}>
        {pending ? <LoaderCircle size={34} className="animate-spin text-motion" /> : <span className="rounded-full bg-motion-soft p-3 text-motion"><Upload size={26} /></span>}
        {pending ? (
          <div><p className="font-semibold">Lendo {file}…</p><p className="text-sm text-ink-2">Reconhecendo colunas, clientes, responsáveis e status.</p></div>
        ) : (
          <div>
            <p className="text-[15px] font-semibold">Arraste a planilha para cá ou <span className="text-motion underline underline-offset-2">escolha no computador</span></p>
            <p className="mt-1 text-sm text-ink-2">CSV, Excel (.xlsx) ou Excel antigo (.xls) · até 10 MB</p>
          </div>
        )}
        <input ref={input} type="file" name="arquivo" accept={ACCEPT.join(",")} className="sr-only" aria-label="Arquivo da planilha" onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg border border-rec/30 bg-rec-soft px-4 py-2.5 text-sm font-medium text-rec">{error}</p>}
      <ul className="mt-4 grid gap-2 text-[13px] text-ink-2 sm:grid-cols-3">
        <li className="flex gap-2"><FileSpreadsheet size={16} className="mt-0.5 shrink-0 text-motion" />Pode ser a planilha que vocês já usam: as colunas são reconhecidas mesmo com nomes diferentes.</li>
        <li className="flex gap-2"><FileSpreadsheet size={16} className="mt-0.5 shrink-0 text-motion" />Nada é gravado antes da sua conferência. Você revisa e corrige tudo na próxima tela.</li>
        <li className="flex gap-2"><FileSpreadsheet size={16} className="mt-0.5 shrink-0 text-motion" />Projetos e clientes que já existem são identificados e nunca são sobrescritos.</li>
      </ul>
    </div>
  );
}
