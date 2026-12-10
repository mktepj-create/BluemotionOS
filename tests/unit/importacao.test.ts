import { describe, expect, it } from "vitest";
import { cellText, inferBusinessLine, parseDate, parseMoney, parseStatus, splitItems } from "@/lib/project-import/values";
import { detectHeaderRow, pickSheet, suggestMapping } from "@/lib/project-import/mapping";
import { buildPreview, composeDescription, tableFrom, type PreviewContext } from "@/lib/project-import/rows";
import type { Cell } from "@/lib/project-import/types";

describe("importação — valores no padrão brasileiro", () => {
  it("datas", () => {
    expect(parseDate("15/03/2026")).toBe("2026-03-15");
    expect(parseDate("5/3/26")).toBe("2026-03-05");
    expect(parseDate("15-03-2026")).toBe("2026-03-15");
    expect(parseDate("2026-03-15")).toBe("2026-03-15");
    expect(parseDate("15 de março de 2026")).toBe("2026-03-15");
    expect(parseDate("15/mar/2026")).toBe("2026-03-15");
    expect(parseDate({ d: "2026-01-31" })).toBe("2026-01-31");
    expect(parseDate(46096)).toBe("2026-03-15"); // número de série do Excel
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("semana que vem")).toBeNull();
  });
  it("valores em reais", () => {
    expect(parseMoney("R$ 12.500,00")).toBe(1_250_000);
    expect(parseMoney("30.000")).toBe(3_000_000);
    expect(parseMoney("12,5 mil")).toBe(1_250_000);
    expect(parseMoney("8k")).toBe(800_000);
    expect(parseMoney(4500.5)).toBe(450_050);
    expect(parseMoney("a combinar")).toBeNull();
  });
  it("status escrito livremente", () => {
    expect(parseStatus("Em andamento")).toEqual({ status: "active", recognized: true });
    expect(parseStatus("EM PRODUÇÃO")?.status).toBe("active");
    expect(parseStatus("Aguardando cliente")?.status).toBe("on_hold");
    expect(parseStatus("Concluído")?.status).toBe("done");
    expect(parseStatus("Não iniciado")?.status).toBe("planning");
    expect(parseStatus("Pré-produção")?.status).toBe("planning");
    expect(parseStatus("Cancelado")?.status).toBe("cancelled");
    expect(parseStatus("60%")?.status).toBe("active");
    expect(parseStatus("100%")?.status).toBe("done");
    expect(parseStatus("xpto")).toEqual({ status: "active", recognized: false });
    expect(parseStatus("")).toBeNull();
  });
  it("área do projeto pelo texto", () => {
    expect(inferBusinessLine("Cobertura em vídeo do lançamento")).toBe("audiovisual");
    expect(inferBusinessLine("Montagem do stand na feira")).toBe("eventos");
    expect(inferBusinessLine("Gestão de redes sociais e tráfego pago")).toBe("marketing");
    expect(inferBusinessLine("Painel de LED - plano de mídia")).toBe("midia");
    expect(inferBusinessLine("Landing page e totem interativo")).toBe("tecnologia");
    expect(inferBusinessLine("Reunião geral")).toBeNull();
  });
  it("listas de etapas numa célula, com itens já feitos", () => {
    expect(splitItems("1. Roteiro ✓\n2. Gravação\n- Edição (ok); Entrega")).toEqual([
      { title: "Roteiro", done: true }, { title: "Gravação", done: false }, { title: "Edição", done: true }, { title: "Entrega", done: false },
    ]);
    expect(cellText({ d: "2026-03-05" })).toBe("05/03/2026");
  });
});

const ctx: PreviewContext = {
  companies: [
    { id: "c-postos", name: "Postos Jaraguá", normalizedName: "postos jaragua" },
    { id: "c-doctor", name: "Doctor Prime Clínica", normalizedName: "doctor prime clinica" },
  ],
  users: [{ id: "u-ana", name: "Ana Souza", email: "ana@bluemotion.test" }, { id: "u-bruno", name: "Bruno Lima", email: "bruno@bluemotion.test" }],
  projects: [{ id: "p-1", number: 7, name: "Vídeo institucional", companyId: "c-postos" }],
  canFinancial: true, canCreateClients: true,
};
const mctx = { companyNames: new Set(["postos jaragua"]), userNames: new Set(["ana souza", "ana", "bruno lima", "bruno"]) };

describe("importação — reconhecimento das colunas", () => {
  const rows: Cell[][] = [
    ["CONTROLE DE JOBS 2026", null, null],
    [null],
    ["Job", "Cliente/Marca", "Resp.", "Data entrada", "Deadline", "Situação", "Valor (R$)", "O que falta", "Obs"],
    ["Vídeo institucional", "Postos Jaraguá", "Ana", "02/03/2026", "30/03/2026", "Em produção", "R$ 12.000,00", "Aprovar roteiro", "Cliente pediu drone"],
  ];
  it("acha o cabeçalho abaixo do título e liga as colunas pelos nomes", () => {
    expect(detectHeaderRow(rows)).toBe(2);
    const t = tableFrom(rows, 2);
    const map = suggestMapping(t.headers, rows.slice(3), mctx);
    expect(map.map((m) => m.field)).toEqual(["name", "client", "owner", "startDate", "dueDate", "status", "value", "pending", "notes"]);
  });
  it("reconhece pelo conteúdo quando o nome da coluna não ajuda", () => {
    const headers = ["A", "B", "C", "D"];
    const data: Cell[][] = [
      ["Campanha de verão", "Postos Jaraguá", "Bruno", { d: "2026-04-10" }],
      ["Evento de 15 anos", "Postos Jaraguá", "Ana", "12/05/2026"],
    ];
    const map = suggestMapping(headers, data, mctx);
    expect(map.map((m) => [m.field, m.source])).toEqual([["name", "conteudo"], ["client", "conteudo"], ["owner", "conteudo"], ["dueDate", "conteudo"]]);
  });
  it("escolhe a aba com os projetos, não a de resumo", () => {
    expect(pickSheet([
      { name: "Resumo", rows: [["Total de jobs", 20]] },
      { name: "Projetos", rows: [["Projeto", "Cliente", "Prazo"], ["A", "B", "01/02/2026"], ["C", "D", "02/02/2026"]] },
    ])).toBe(1);
  });
});

describe("importação — pré-visualização", () => {
  const rows: Cell[][] = [
    ["Projeto", "Cliente", "Responsável", "Início", "Prazo", "Status", "Valor", "Etapas", "Fornecedores", "Obs"],
    ["Vídeo institucional", "Postos Jaraguá", "Ana Souza", "01/03/2026", "30/03/2026", "Em andamento", "12000", "Roteiro ✓; Gravação", null, null],
    ["Totem Black Friday", "Iguatemi Campinas", "Carlos", "10/11/2026", "20/11/2026", "Aguardando aprovação", "R$ 8.500", null, "Gráfica Sumaré", "Prazo apertado"],
    ["Totem Black Friday", "Iguatemi Campinas", null, null, null, null, null, null, null, null],
    ["Site", "", null, "10/10/2026", "01/10/2026", "xpto", "a combinar", null, null, null],
    ["Total", null, null, null, null, null, "20500", null, null, null],
    ["Campanha", "Doctor Prime Clinica", null, null, null, "Pausado", null, null, null, null],
  ];
  const t = tableFrom(rows, 0);
  const map = suggestMapping(t.headers, rows.slice(1), mctx);

  it("cada linha vira um projeto, com cliente, responsável, status, tarefas e problemas", () => {
    const p = buildPreview(t, map, {}, ctx);
    expect(p.rows.map((r) => r.rowNumber)).toEqual([2, 3, 4, 5, 7]); // a linha de total foi ignorada
    const [video, totem, totemRep, site, campanha] = p.rows;

    expect(video.client).toEqual({ mode: "existing", companyId: "c-postos", companyName: "Postos Jaraguá" });
    expect(video.ownerId).toBe("u-ana");
    expect(video.duplicateOf).toMatchObject({ kind: "existente", number: 7 });
    expect(video.ready).toBe(false); // duplicado é pulado por padrão
    expect(video.tasks).toEqual([{ title: "Roteiro", done: true, kind: "etapa" }, { title: "Gravação", done: false, kind: "etapa" }]);
    expect(video.valueCents).toBe(1_200_000);

    expect(totem.client).toMatchObject({ mode: "new" });
    expect(totem.status).toBe("on_hold");
    expect(totem.ownerId).toBeNull();
    expect(totem.issues.map((i) => i.field)).toContain("owner");
    expect(totem.ready).toBe(true);
    expect(composeDescription(totem, "jobs.xlsx")).toContain("Fornecedores envolvidos:\nGráfica Sumaré");
    expect(composeDescription(totem, "jobs.xlsx")).toContain("Responsável na planilha: Carlos");

    expect(totemRep.duplicateOf).toEqual({ kind: "planilha", rowNumber: 3 });
    expect(totemRep.ready).toBe(false);

    expect(site.issues.filter((i) => i.level === "error").map((i) => i.message)).toEqual(["Falta o cliente", "O prazo de entrega está antes da data de início"]);
    expect(site.issues.some((i) => i.message.includes('Status "xpto"'))).toBe(true);
    expect(site.issues.some((i) => i.message.includes('Valor "a combinar"'))).toBe(true);

    expect(campanha.client).toMatchObject({ mode: "existing", companyId: "c-doctor" });
    expect(campanha.status).toBe("on_hold");

    expect(p.summary).toMatchObject({ total: 5, ready: 2, duplicates: 2, newClients: 1, withErrors: 1 });
  });

  it("aplica as correções da conferência: nome, cliente existente, datas, duplicado e exclusão", () => {
    const p = buildPreview(t, map, {
      "2": { duplicate: "create" },
      "5": { client: "Postos Jaraguá", dueDate: "2026-10-31", status: "planning" },
      "7": { include: false },
    }, ctx);
    const byRow = Object.fromEntries(p.rows.map((r) => [r.rowNumber, r]));
    expect(byRow[2].ready).toBe(true);
    expect(byRow[5].client).toMatchObject({ mode: "existing", companyId: "c-postos" });
    expect(byRow[5].ready).toBe(true);
    expect(byRow[5].status).toBe("planning");
    expect(byRow[7].ready).toBe(false);
    expect(p.summary.excluded).toBe(1);
  });

  it("sem permissão financeira, ignora valores; sem permissão de cadastrar cliente, exige cliente existente", () => {
    const p = buildPreview(t, map, {}, { ...ctx, canFinancial: false, canCreateClients: false });
    expect(p.rows.every((r) => r.valueCents === null)).toBe(true);
    expect(p.notes.some((n) => n.message.includes("valores financeiros"))).toBe(true);
    expect(p.rows.find((r) => r.rowNumber === 3)!.issues.some((i) => i.level === "error" && i.field === "client")).toBe(true);
  });

  it("avisa quando falta coluna obrigatória", () => {
    const p = buildPreview(t, map.map((m) => (m.field === "client" ? { ...m, field: null } : m)), {}, ctx);
    expect(p.notes[0].message).toContain('"Cliente"');
  });

  it("cliente parecido com um já cadastrado gera aviso para conferir", () => {
    const p = buildPreview(tableFrom([["Projeto", "Cliente"], ["Reels", "Doctor Prime"]], 0), [
      { column: 0, header: "Projeto", field: "name", source: "nome", confidence: 1 },
      { column: 1, header: "Cliente", field: "client", source: "nome", confidence: 1 },
    ], {}, ctx);
    expect(p.rows[0].client).toEqual({ mode: "new", similar: [{ id: "c-doctor", name: "Doctor Prime Clínica" }] });
    expect(p.rows[0].issues[0].message).toContain("Parecido com cliente já cadastrado: Doctor Prime Clínica");
  });
});
