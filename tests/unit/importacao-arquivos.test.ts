import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { decodeText, detectFormat, readSpreadsheet } from "@/server/imports/read-file";

// Como o Excel grava datas: número de dias desde 30/12/1899, com formato de data na célula.
const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
const dateCell = (y: number, m: number, d: number) => ({ t: "n", v: serial(y, m, d), z: "dd/mm/yyyy" }) as XLSX.CellObject;

function workbook(bookType: "xlsx" | "biff8") {
  const titulo = [["Controle de jobs — Bluemotion"], []];
  const dados = [
    ["Projeto", "Cliente", "Prazo", "Valor"],
    ["Vídeo institucional", "Postos Jaraguá", "__d1", 12000],
    ["Totem Black Friday", "Iguatemi Campinas", "__d2", 8500.5],
  ];
  const ws = XLSX.utils.aoa_to_sheet([...titulo, ...dados]);
  ws["C4"] = dateCell(2026, 3, 30);
  ws["C5"] = dateCell(2026, 11, 20);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Resumo"], ["Total", 2]]), "Resumo");
  XLSX.utils.book_append_sheet(wb, ws, "Jobs");
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType }));
}

describe("importação — leitura dos arquivos", () => {
  it("lê .xlsx numa thread isolada, com datas reais e números de linha do Excel", async () => {
    const r = await readSpreadsheet("jobs.xlsx", workbook("xlsx"));
    expect(r.format).toBe("xlsx");
    expect(r.sheets.map((s) => s.name)).toEqual(["Resumo", "Jobs"]);
    const jobs = r.sheets[1].rows;
    expect(jobs[0]).toEqual(["Controle de jobs — Bluemotion"]);
    expect(jobs[1]).toEqual([]);
    expect(jobs[2]).toEqual(["Projeto", "Cliente", "Prazo", "Valor"]);
    expect(jobs[3]).toEqual(["Vídeo institucional", "Postos Jaraguá", { d: "2026-03-30" }, 12000]);
    expect(jobs[4][3]).toBe(8500.5);
    expect(r.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("lê .xls (Excel 97-2003)", async () => {
    const r = await readSpreadsheet("jobs.xls", workbook("biff8"));
    expect(r.format).toBe("xls");
    expect(r.sheets[1].rows[3]).toEqual(["Vídeo institucional", "Postos Jaraguá", { d: "2026-03-30" }, 12000]);
  });

  it("lê CSV do Excel brasileiro: separador ; e acentos em Windows-1252", async () => {
    const latin1 = new Uint8Array([...("Projeto;Cliente;Situação\r\nCampanha de verão;Postos Jaraguá;Em produção\r\n;;\r\nTotem;\"Iguatemi; Campinas\";Pausado\r\n")].map((ch) => ch.charCodeAt(0)));
    expect(decodeText(latin1).encoding).toBe("windows-1252");
    const r = await readSpreadsheet("jobs.csv", latin1);
    expect(r.sheets[0].rows).toEqual([
      ["Projeto", "Cliente", "Situação"],
      ["Campanha de verão", "Postos Jaraguá", "Em produção"],
      [],
      ["Totem", "Iguatemi; Campinas", "Pausado"],
    ]);
  });

  it("CSV curto com ; (uma linha de dados e quebra de linha no fim) e separadores dentro de aspas", async () => {
    const r = await readSpreadsheet("a.csv", new TextEncoder().encode("Projeto;Cliente\r\nEvento teste;Cliente, com vírgula\r\n"));
    expect(r.sheets[0].rows).toEqual([["Projeto", "Cliente"], ["Evento teste", "Cliente, com vírgula"]]);
    const t = await readSpreadsheet("b.csv", new TextEncoder().encode("Projeto\tCliente\nA\tB\n"));
    expect(t.sheets[0].rows[1]).toEqual(["A", "B"]);
    const c = await readSpreadsheet("c.csv", new TextEncoder().encode('Projeto,Cliente\n"Ação; especial",Sucão\n'));
    expect(c.sheets[0].rows[1]).toEqual(["Ação; especial", "Sucão"]);
  });

  it("CSV em UTF-8 com BOM e vírgula", async () => {
    const bytes = new TextEncoder().encode("﻿Projeto,Cliente\nAção de verão,Sucão\n");
    const r = await readSpreadsheet("a.csv", bytes);
    expect(r.sheets[0].rows[1]).toEqual(["Ação de verão", "Sucão"]);
  });

  it("recusa formatos errados, arquivos vazios e planilhas corrompidas sem derrubar o servidor", async () => {
    expect(detectFormat("foto.png", new Uint8Array([1, 2, 3]))).toBeNull();
    expect(detectFormat("falso.xlsx", new TextEncoder().encode("isto não é um zip"))).toBeNull();
    await expect(readSpreadsheet("vazio.csv", new Uint8Array())).rejects.toThrow("vazio");
    await expect(readSpreadsheet("x.pdf", new Uint8Array([37, 80, 68, 70]))).rejects.toThrow("Formato não aceito");
    const corrompido = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(200).fill(7)]);
    await expect(readSpreadsheet("quebrado.xlsx", corrompido)).rejects.toThrow("Não foi possível ler a planilha");
    await expect(readSpreadsheet("grande.csv", new Uint8Array(10 * 1024 * 1024 + 1))).rejects.toThrow("10 MB");
  });
});
