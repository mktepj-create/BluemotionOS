import { describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { auditLog, companies, projects } from "@/server/db/schema";
import { createCompany } from "@/server/modules/companies";
import {
  getHistoryOverview, getPartnerHistory, getProjectHistory, importHistory, listHistoryIssues, listHistoryProjects,
  parseHistoryFiles, periodFromYear, undoHistoryImport, updateHistoryIssue, type HistoryFile,
} from "@/server/modules/history";
import { makeUser, uid } from "../helpers";

const enc = (lines: string[]) => new TextEncoder().encode("﻿" + lines.join("\r\n") + "\r\n");

/** Histórico pequeno, no mesmo formato dos CSVs reais (códigos e clientes únicos por teste). */
function fixture(tag: string, n: number) {
  const P = (i: number) => `BM-${n + i}`;
  const files: HistoryFile[] = [
    { name: "bluemotion_projetos.csv", bytes: enc([
      "id_projeto;nome_projeto;cliente;descricao;data_inicio;data_conclusao;criterio_datas;status;categoria_projeto;tipo_contrato;qtd_lancamentos;notas_fiscais;valor_total_fechado;valor_faturado;valor_recebido;valor_pendente;valor_sem_confirmacao_recebimento;custo_total;lucro_bruto;margem_lucro;valor_agnaldo;valor_cristiano;valor_coluna_H_liquido_pre_jul2026;fornecedores_envolvidos;observacoes;origem_informacao",
      `${P(1)};Contrato mensal ${tag};Cliente Recorrente ${tag};Mensal;2025-12-01;;Competência;Ativo — recorrente (dez/2026 previsto);Contrato recorrente;Recorrente mensal;3;100 / 101;7800;5200;2600;2600;0;1040;6760;86.67;2197;1098.5;1170;;;Vendas!linhas 1, 2, 3`,
      `${P(2)};Evento ${tag};Shopping ${tag};Locação;2026-07-01;2026-07-31;Competência;Concluído — recebido;Locação de painel;Evento/ação;1;200;12000;12000;12000;0;0;6824.90;5175.10;43.13;2587.55;2587.55;;Carlos (operação) — NF-e 12;;Vendas!linha 4`,
    ]) },
    { name: "bluemotion_faturamentos.csv", bytes: enc([
      "id_lancamento;id_projeto;competencia;mes_planilha;tipo_lancamento;nota_fiscal;parcela;cliente_original;cliente_padronizado;vencimento;vencimento_original;data_pagamento;status_recebimento;status_original;valor_faturado;descontos_custos;lucro_bruto;valor_agnaldo;valor_cristiano;valor_coluna_H_liquido;rotulo_coluna_H;formula_valor;formula_agnaldo;formula_descontos;formula_coluna_H;observacoes;origem",
      `L-${n}1;${P(1)};2025-12;dez/2025;faturamento;100;;CLIENTE;Cliente;;;;Sem informação;;2600;520;2080;910;;1170;LIQUIDO;;=E1*0.35;=E1*0.2;=E1-F1-G1;;Vendas!linha 1`,
      `L-${n}2;${P(1)};2026-07;jul/2026;faturamento;101;;CLIENTE;Cliente;2026-07-04;;2026-07-06;Recebido;PAGO;2600;520;2080;1287;1098.5;;CRIS;;;;;;Vendas!linha 2`,
      `L-${n}3;${P(1)};2026-12;dez/2026;faturamento;;;CLIENTE;Cliente;;;;Previsto — sem NF registrada;;2600;403;2197;1098.5;1098.5;;CRIS;;;;;;Vendas!linha 3`,
      `L-${n}4;${P(2)};2026-07;jul/2026;faturamento;200;;SHOPPING;Shopping;2026-07-30;;;Recebido;PAGO;12000;6824.90;5175.10;2587.55;2587.55;;CRIS;=U255;=U264/2;=SUM(U256:U263);=U264/2;;Vendas!linha 4`,
      `L-${n}5;${P(2)};2026-12;dez/2026;orcamento;;;SHOPPING;Shopping;;;;Orçamento em análise;;9999;0;9999;0;0;;CRIS;;;;;;Vendas!linha 5`,
    ]) },
    { name: "bluemotion_despesas_ajustes.csv", bytes: enc([
      "id_ajuste;competencia;mes_planilha;descricao_original;categoria;id_projeto_relacionado;valor_total;valor_despesa;pagamento_fixo_agnaldo;impacto_agnaldo;impacto_descontos;impacto_coluna_H;rotulo_coluna_H;sem_valor;observacoes;formula_valor;formula_agnaldo;formula_coluna_H;origem",
      `A-${n}1;2026-07;jul/2026;funcionarios;Folha / funcionários;;;11340;;-5670;;-5670;CRIS;N;;;;;Vendas!linha 9`,
    ]) },
    { name: "bluemotion_socios.csv", bytes: enc([
      "competencia;mes;socio;tipo_registro;descricao;valor;observacao;origem",
      "2026-07;jul/2026;Agnaldo;Participação nos projetos (soma das linhas);Soma;3874.55;;Vendas",
      "2026-07;jul/2026;Agnaldo;Total do mês (planilha);TOTAL;-1795.45;;Vendas!F271",
      "2026-07;jul/2026;Agnaldo;Já pago (planilha);JA PAGOS;100;;Vendas!F272",
      "2026-07;jul/2026;Cristiano;Total do mês (planilha);TOTAL;-1984.95;;Vendas!H271",
    ]) },
    { name: "bluemotion_inconsistencias.csv", bytes: enc([
      "id;gravidade;categoria;descricao;id_projeto;valor_envolvido;origem;status_conferencia",
      `INC-${n}1;Alta;Possível duplicidade;Teste de duplicidade;${P(1)};2600;Vendas!linha 1;Pendente`,
    ]) },
    { name: "bluemotion_folha_salarios.csv", bytes: enc(["competencia;item;valor;aliquota_inss;salario_base_referencia;origem", "2026-01;Fulano;1000;0.0815;900;Salarios!E6"]) },
    { name: "leia-me.csv", bytes: enc(["nome;valor", "x;1"]) },
  ];
  return { files, P };
}

describe("Histórico financeiro (realizado)", () => {
  it("importa, mantém faturado × recebido × previsto separados, protege valores dos sócios e pode ser desfeito", async () => {
    const db = getDb();
    const tag = uid();
    const n = 10000 + Math.floor(Math.random() * 80000);
    const admin = await makeUser("admin");
    const fin = await makeUser("financeiro");
    // cliente já cadastrado é reaproveitado, nunca duplicado
    const existente = await createCompany(db, admin, { name: `Shopping ${tag}`, status: "client" });

    const { files, P } = fixture(tag, n);
    const bundle = parseHistoryFiles(files);
    expect(bundle.files.find((f) => f.name === "leia-me.csv")?.dataset).toBeNull();

    const before = await getHistoryOverview(db, admin, periodFromYear("2026"));
    await expect(importHistory(db, fin, "teste", bundle)).rejects.toThrow(/Permissão necessária/);
    const r = await importHistory(db, admin, `Carga ${tag}`, bundle);
    expect(r).toMatchObject({ projects: 2, billings: 5, adjustments: 1, partnerEntries: 4, issues: 1, referenceRows: 1, companiesCreated: 1, companiesReused: 1 });

    const [p1] = await db.select().from(projects).where(and(eq(projects.legacyCode, P(1)), isNull(projects.deletedAt)));
    const [p2] = await db.select().from(projects).where(and(eq(projects.legacyCode, P(2)), isNull(projects.deletedAt)));
    expect(p1).toMatchObject({ status: "active", createdVia: "import", contractedValueCents: 780000, startDate: "2025-12-01", dueDate: null });
    expect(p2).toMatchObject({ status: "done", companyId: existente.id, businessLine: "eventos", contractedValueCents: 1200000 });

    // panorama de 2026: só NF lançada entra no faturamento; previsto e orçamento ficam fora
    const after = await getHistoryOverview(db, admin, periodFromYear("2026"));
    expect(after.totals.faturado - before.totals.faturado).toBe(260000 + 1200000);
    expect(after.totals.recebido - before.totals.recebido).toBe(1460000);
    expect(after.totals.previsto - before.totals.previsto).toBe(260000);
    expect(after.totals.custos - before.totals.custos).toBe(52000 + 682490);
    expect(after.despesasGerais - before.despesasGerais).toBe(1134000);
    expect(after.totals.cristiano - before.totals.cristiano).toBe(109850 + 258755);
    const all = await getHistoryOverview(db, admin);
    expect(all.monthly.find((m) => m.competence === "2025-12-01")!.semConfirmacao).toBeGreaterThanOrEqual(260000);

    // financeiro vê o histórico, mas não os valores dos sócios
    const finView = await getHistoryOverview(db, fin, periodFromYear("2026"));
    expect(finView.totals.agnaldo).toBe(0);
    expect(finView.canPartners).toBe(false);
    await expect(getPartnerHistory(db, fin)).rejects.toThrow(/Permissão necessária/);
    const ph1 = await getProjectHistory(db, fin, p1.id);
    expect(ph1!.billings.every((b) => b.agnaldoCents === null && b.cristianoCents === null)).toBe(true);
    const col = await makeUser("colaborador");
    expect(await getProjectHistory(db, col, p1.id)).toBeNull();

    // ficha do projeto (admin): lançamentos, fechado com previsto, coluna LÍQUIDO preservada e conferência ligada
    const ph = await getProjectHistory(db, admin, p1.id);
    expect(ph!.fechado).toBe(780000);
    expect(ph!.totals).toMatchObject({ faturado: 520000, recebido: 260000, semConfirmacao: 260000, previsto: 260000 });
    expect(ph!.billings.find((b) => b.code === `L-${n}1`)).toMatchObject({ columnHCents: 117000, columnHLabel: "LIQUIDO", cristianoCents: null, receiptStatus: "sem_informacao" });
    expect(ph!.issues.map((i) => i.code)).toEqual([`INC-${n}1`]);
    const p2h = await getProjectHistory(db, admin, p2.id);
    expect(p2h!.billings.find((b) => b.kind === "orcamento")).toBeTruthy();
    expect(p2h!.totals.faturado).toBe(1200000);
    expect((await listHistoryProjects(db, admin, { q: P(2) }))[0]).toMatchObject({ fechado: 1200000, faturado: 1200000 }); // orçamento em análise não entra no fechado;

    const partners = await getPartnerHistory(db, admin);
    const jul = partners.monthly.find((m) => m.competence === "2026-07-01")!;
    expect(jul.agnaldo.registros.some((e) => e.entryType.startsWith("Já pago"))).toBe(true);

    // conferência registrada com autor e data
    const [issue] = (await listHistoryIssues(db, admin)).filter((i) => i.code === `INC-${n}1`);
    await expect(updateHistoryIssue(db, (await makeUser("colaborador")), issue.id, { status: "checked" })).rejects.toThrow(/Permissão/);
    const upd = await updateHistoryIssue(db, admin, issue.id, { status: "checked", note: "Conferido no extrato" });
    expect(upd).toMatchObject({ status: "checked", resolvedBy: admin.userId });

    // a mesma carga não entra duas vezes
    await expect(importHistory(db, admin, "de novo", parseHistoryFiles(fixture(tag, n).files))).rejects.toThrow(/já foi importado/);

    // desfazer: dados somem dos totais, projetos e o cliente criado saem; o cliente que já existia fica
    const undo = await undoHistoryImport(db, admin, r.id);
    expect(undo).toEqual({ projectsRemoved: 2, companiesRemoved: 1 });
    const back = await getHistoryOverview(db, admin, periodFromYear("2026"));
    expect(back.totals.faturado).toBe(before.totals.faturado);
    const [ex] = await db.select().from(companies).where(eq(companies.id, existente.id));
    expect(ex.deletedAt).toBeNull();
    const [created] = await db.select().from(companies).where(eq(companies.name, `Cliente Recorrente ${tag}`));
    expect(created.deletedAt).not.toBeNull();
    expect(await getProjectHistory(db, admin, p1.id)).toBeNull();
    const logs = await db.select().from(auditLog).where(eq(auditLog.entityId, r.id));
    expect(logs.map((l) => l.action).sort()).toEqual(["history.import", "history.undo"]);

    // depois de desfeito, pode importar de novo
    const again = await importHistory(db, admin, "de novo", parseHistoryFiles(fixture(tag, n).files));
    expect(again.projects).toBe(2);
    await undoHistoryImport(db, admin, again.id);
  });

  it("recusa arquivos incompletos ou incoerentes sem gravar nada", () => {
    const tag = uid();
    const { files } = fixture(tag, 90000);
    expect(() => parseHistoryFiles(files.filter((f) => !f.name.includes("faturamentos")))).toThrow(/Falta o arquivo de faturamentos/);
    const bad = files.map((f) => f.name.includes("faturamentos")
      ? { ...f, bytes: new TextEncoder().encode(new TextDecoder().decode(f.bytes).replace(/BM-90001;2025-12/, "BM-99999;2025-12").replace(";2600;520;2080;910", ";2.6k;520;2080;910")) }
      : f);
    expect(() => parseHistoryFiles(bad)).toThrow(/não está no arquivo de projetos/);
    expect(() => parseHistoryFiles([...files, files[0]])).toThrow(/dois arquivos de "Projetos"/);
    expect(() => parseHistoryFiles([{ name: "x.xlsx", bytes: new Uint8Array([1]) }])).toThrow(/não é um arquivo CSV/);
  });
});
