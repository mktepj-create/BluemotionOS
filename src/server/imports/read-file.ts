import { createHash } from "node:crypto";
import path from "node:path";
import { Worker } from "node:worker_threads";
import Papa from "papaparse";
import { ValidationError } from "../errors";
import type { Cell, SheetData } from "@/lib/project-import/types";

export const IMPORT_LIMITS = { maxBytes: 10 * 1024 * 1024, maxRows: 5000, maxCols: 80, maxSheets: 20, timeoutMs: 20_000 };
export type SpreadsheetFormat = "csv" | "xlsx" | "xls";

/** Formato pelo nome e pela assinatura do arquivo (não confia só na extensão). */
export function detectFormat(fileName: string, bytes: Uint8Array): SpreadsheetFormat | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (ext === "xlsx") return zip ? "xlsx" : null;
  // Sistemas antigos costumam exportar ".xls" que na verdade é HTML/XML; a leitura do Excel entende esses casos.
  if (ext === "xls") return zip ? "xlsx" : "xls";
  if (ext === "csv" || ext === "txt") return zip || ole ? null : "csv";
  return null;
}

/** Texto do CSV: UTF-8 (com ou sem BOM), UTF-16 do "Texto Unicode" do Excel ou Windows-1252 (Excel brasileiro). */
export function decodeText(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), encoding: "utf-16be" };
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start)), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), encoding: "windows-1252" };
  }
}

function countOutsideQuotes(line: string, d: string) {
  let n = 0, quoted = false;
  for (const ch of line) { if (ch === '"') quoted = !quoted; else if (ch === d && !quoted) n++; }
  return n;
}

/** Separador do CSV: o que aparece em todas as linhas (o Excel brasileiro usa ";"; outros sistemas, "," ou tab). */
export function guessDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  let best = { d: ",", score: -1 };
  for (const d of [";", ",", "\t", "|"]) {
    const counts = lines.map((l) => countOutsideQuotes(l, d));
    const total = counts.reduce((a, b) => a + b, 0);
    const score = total === 0 ? -1 : Math.min(...counts) > 0 ? 1_000_000 + Math.min(...counts) * 1000 + total : total;
    if (score > best.score) best = { d, score };
  }
  return best.d;
}

function readCsv(bytes: Uint8Array): SheetData[] {
  const { text } = decodeText(bytes);
  const parsed = Papa.parse<string[]>(text, { delimiter: guessDelimiter(text), skipEmptyLines: false, preview: IMPORT_LIMITS.maxRows + 1 });
  const rows: Cell[][] = parsed.data.map((r) => {
    const cells = r.slice(0, IMPORT_LIMITS.maxCols).map((c) => { const t = String(c ?? "").trim(); return t ? t.slice(0, 5000) : null; });
    let last = cells.length - 1;
    while (last >= 0 && cells[last] === null) last--;
    return cells.slice(0, last + 1);
  });
  while (rows.length && rows[rows.length - 1].length === 0) rows.pop(); // quebra de linha no fim do arquivo
  return [{ name: "CSV", rows }];
}

function workerPath() {
  // Em `next start` e nos testes o diretório atual é a raiz do projeto; no servidor "standalone" da imagem
  // Docker, é a pasta do standalone, para onde o build copia este arquivo (ver outputFileTracingIncludes).
  return path.join(process.cwd(), "src", "server", "imports", "xlsx-worker.cjs");
}

function readExcel(bytes: Uint8Array): Promise<SheetData[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath(), {
      workerData: { buf: bytes, maxRows: IMPORT_LIMITS.maxRows, maxCols: IMPORT_LIMITS.maxCols, maxSheets: IMPORT_LIMITS.maxSheets },
      resourceLimits: { maxOldGenerationSizeMb: 384, maxYoungGenerationSizeMb: 64 },
    });
    const timer = setTimeout(() => { void worker.terminate(); reject(new ValidationError("A planilha demorou demais para ser lida. Tente salvar de novo no Excel ou dividir o arquivo.")); }, IMPORT_LIMITS.timeoutMs);
    worker.once("message", (m: { ok: boolean; sheets?: SheetData[]; error?: string }) => {
      clearTimeout(timer); void worker.terminate();
      if (m.ok && m.sheets) resolve(m.sheets);
      else reject(new ValidationError("Não foi possível ler a planilha. Confira se o arquivo abre no Excel e não está protegido por senha."));
    });
    worker.once("error", () => { clearTimeout(timer); reject(new ValidationError("Não foi possível ler a planilha (arquivo grande demais ou corrompido).")); });
  });
}

export type ReadResult = { format: SpreadsheetFormat; sheets: SheetData[]; hash: string; size: number };

/** Lê o arquivo enviado e devolve as abas com as linhas (no mesmo número de linha do Excel). */
export async function readSpreadsheet(fileName: string, bytes: Uint8Array): Promise<ReadResult> {
  if (bytes.byteLength === 0) throw new ValidationError("O arquivo está vazio.");
  if (bytes.byteLength > IMPORT_LIMITS.maxBytes) throw new ValidationError("O arquivo passa de 10 MB. Divida a planilha ou remova abas que não são de projetos.");
  const format = detectFormat(fileName, bytes);
  if (!format) throw new ValidationError("Formato não aceito. Envie um arquivo .csv, .xlsx ou .xls.");
  const sheets = format === "csv" ? readCsv(bytes) : await readExcel(bytes);
  if (!sheets.some((s) => s.rows.some((r) => r.some((c) => c !== null && c !== "")))) throw new ValidationError("Não encontrei dados na planilha.");
  const hash = createHash("sha256").update(bytes).digest("hex");
  return { format, sheets, hash, size: bytes.byteLength };
}
