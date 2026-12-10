"use strict";
/**
 * Leitura de .xlsx/.xls numa thread isolada (worker_threads), com limite de tempo e de memória
 * definidos por quem cria a thread. A biblioteca de planilhas roda aqui dentro, e não no servidor
 * principal: um arquivo malformado ou malicioso não alcança os objetos do servidor (cada thread tem
 * o próprio ambiente JavaScript) e, se travar, a thread é encerrada.
 * Devolve só dados simples: texto, número, booleano, null ou { d: "AAAA-MM-DD" } para datas.
 */
const { parentPort, workerData } = require("node:worker_threads");
const XLSX = require("xlsx");

const { buf, maxRows, maxCols, maxSheets } = workerData;
const pad = (n) => String(n).padStart(2, "0");

function cellValue(cell) {
  if (!cell || cell.t === "z" || cell.t === "e" || cell.v === undefined || cell.v === null) return null;
  if (cell.t === "n" && cell.z && XLSX.SSF.is_date(cell.z)) {
    const d = XLSX.SSF.parse_date_code(cell.v);
    return d && d.y ? { d: `${d.y}-${pad(d.m)}-${pad(d.d)}` } : cell.v;
  }
  if (cell.t === "d" && cell.v instanceof Date && !Number.isNaN(cell.v.getTime())) {
    return { d: `${cell.v.getUTCFullYear()}-${pad(cell.v.getUTCMonth() + 1)}-${pad(cell.v.getUTCDate())}` };
  }
  if (cell.t === "n") return Number.isFinite(cell.v) ? cell.v : null;
  if (cell.t === "b") return Boolean(cell.v);
  const s = String(cell.v);
  return s.length > 5000 ? s.slice(0, 5000) : s;
}

try {
  const wb = XLSX.read(Buffer.from(buf), {
    type: "buffer", cellNF: true, cellDates: false, cellHTML: false, cellFormula: false, cellStyles: false,
    sheetRows: maxRows + 1, bookVBA: false, bookFiles: false,
  });
  const sheets = [];
  for (const name of wb.SheetNames.slice(0, maxSheets)) {
    const ws = wb.Sheets[name];
    const rows = [];
    if (ws && ws["!ref"]) {
      const range = XLSX.utils.decode_range(ws["!ref"]);
      const lastRow = Math.min(range.e.r, maxRows);
      const lastCol = Math.min(range.e.c, range.s.c + maxCols - 1);
      // A partir da linha 1 da planilha: o índice do array é o número da linha - 1 (o mesmo que o Excel mostra).
      for (let r = 0; r <= lastRow; r++) {
        const row = [];
        let last = -1;
        for (let c = range.s.c; c <= lastCol; c++) {
          const v = r < range.s.r ? null : cellValue(ws[XLSX.utils.encode_cell({ r, c })]);
          row.push(v);
          if (v !== null && v !== "") last = row.length - 1;
        }
        rows.push(row.slice(0, last + 1));
      }
    }
    sheets.push({ name: String(name).slice(0, 100), rows });
  }
  parentPort.postMessage({ ok: true, sheets });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.message) || e).slice(0, 300) });
}
