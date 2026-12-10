import { afterEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as XLSX from "xlsx";
import { getDb } from "@/server/db/client";
import { auditLog, companies, projectImportRows, projectImports, projects, tasks } from "@/server/db/schema";
import { createCompany } from "@/server/modules/companies";
import { createProject } from "@/server/modules/projects";
import { getDashboard } from "@/server/modules/dashboard";
import {
  createImportDraft, discardImport, executeImport, getImportResults, getImportReview, getProjectImportOrigin, listImports, updateImportDraft,
} from "@/server/modules/project-import";
import { readSpreadsheet } from "@/server/imports/read-file";
import { refineMappingWithJarvis } from "@/server/imports/ai-mapping";
import { setProviderOverride } from "@/server/ai/router";
import { ScriptedProvider, makeUser, text, uid } from "../helpers";

afterEach(() => setProviderOverride(null));

const csv = (lines: string[]) => new TextEncoder().encode(lines.join("\r\n"));

describe("Importação inteligente de projetos", () => {
  it("planilha com estrutura própria → conferência → correção → projetos, clientes e tarefas no sistema", async () => {
    const db = getDb();
    const u = uid();
    const admin = await makeUser("admin", { name: `Admin Import ${u}` });
    const ana = await makeUser("operacoes", { name: `Ana Import${u} Souza` });
    const postos = await createCompany(db, admin, { name: `Postos Jaragua ${u}`, status: "client" });
    const existente = await createProject(db, admin, { name: "Vídeo institucional", companyId: postos.id, status: "active" });
    const dashAntes = await getDashboard(db, admin);

    const arquivo = csv([
      `CONTROLE DE JOBS EM ANDAMENTO;;;;;;;;`,
      ``,
      `Job;Cliente;Resp.;Entrada;Deadline;Situação;Valor;Etapas;O que falta;Fornecedor;Obs`,
      `Vídeo institucional;Postos Jaragua ${u};Ana Import${u};01/03/2026;30/03/2026;Em produção;R$ 12.000,00;;;;`,
      `Totem Black Friday;Iguatemi ${u};Ana Import${u} Souza;10/11/2026;20/11/2026;Aguardando cliente;8.500;Briefing ✓|Arte|Montagem;Aprovar arte;Gráfica Sumaré;Prazo apertado`,
      `Cobertura do evento de fim de ano;Iguatemi ${u};Carlos;05/12/2026;15/12/2026;60%;R$ 4.000;Roteiro;;;`,
      `Site institucional;;;10/10/2026;01/10/2026;xpto;a combinar;;;;`,
      `TOTAL;;;;;;R$ 24.500,00;;;;`,
    ]);
    const file = await readSpreadsheet("Controle de Jobs.csv", arquivo);
    const id = await createImportDraft(db, admin, "Controle de Jobs.csv", file);

    // Nada foi importado ainda: só o rascunho para conferência.
    expect((await db.select().from(projects).where(eq(projects.createdVia, "import"))).filter((p) => p.name.includes(u))).toHaveLength(0);

    let review = await getImportReview(db, admin, id);
    expect(review.headerRow).toBe(2); // pulou o título e a linha vazia
    expect(review.columns.map((c) => c.field)).toEqual(["name", "client", "owner", "startDate", "dueDate", "status", "value", "activities", "pending", "suppliers", "notes"]);
    expect(review.preview.summary).toMatchObject({ total: 4, ready: 2, duplicates: 1, newClients: 1, withErrors: 1 });
    const linha = (n: number) => review.preview.rows.find((r) => r.rowNumber === n)!;
    expect(linha(4).duplicateOf).toMatchObject({ kind: "existente", number: existente.number });
    expect(linha(5).ownerId).toBe(ana.userId);
    expect(linha(5).tasks).toHaveLength(4);
    expect(linha(6).issues.some((i) => i.field === "owner")).toBe(true); // "Carlos" não está na equipe
    expect(linha(7).ready).toBe(false); // sem cliente e prazo antes do início

    // Conferência: corrige a linha 7 (cliente existente e prazo) e deixa o duplicado de fora.
    review = await updateImportDraft(db, admin, id, { edits: { "7": { clientChoice: `existing:${postos.id}`, dueDate: "2026-10-31", status: "planning" } } });
    expect(review.preview.summary).toMatchObject({ ready: 3, withErrors: 0 });

    const res = await executeImport(db, admin, id);
    expect(res).toEqual({ imported: 3, skipped: 1, failed: 0, clientsCreated: 1, tasksCreated: 5 });

    const criados = await db.select().from(projects).where(eq(projects.createdVia, "import"));
    const totem = criados.find((p) => p.name === "Totem Black Friday" && p.description?.includes(u) === false && p.ownerId === ana.userId)!;
    expect(totem).toMatchObject({ status: "on_hold", startDate: "2026-11-10", dueDate: "2026-11-20", contractedValueCents: 850_000, businessLine: "tecnologia" });
    expect(totem.description).toContain("Fornecedores envolvidos:\nGráfica Sumaré");
    expect(totem.description).toContain("Observações:\nPrazo apertado");
    const iguatemi = await db.select().from(companies).where(eq(companies.name, `Iguatemi ${u}`));
    expect(iguatemi).toHaveLength(1); // duas linhas do mesmo cliente novo → um cadastro só
    expect(iguatemi[0]).toMatchObject({ status: "client", createdVia: "import" });
    const totemTasks = await db.select().from(tasks).where(eq(tasks.projectId, totem.id));
    expect(totemTasks.map((t) => [t.title, t.status]).sort()).toEqual([["Aprovar arte", "todo"], ["Arte", "todo"], ["Briefing", "done"], ["Montagem", "todo"]]);
    const cobertura = criados.find((p) => p.companyId === iguatemi[0].id && p.name.startsWith("Cobertura"))!;
    expect(cobertura).toMatchObject({ status: "active", businessLine: "eventos", ownerId: admin.userId });
    expect(cobertura.description).toContain("Responsável na planilha: Carlos");
    const site = criados.find((p) => p.companyId === postos.id && p.name === "Site institucional")!;
    expect(site).toMatchObject({ status: "planning", dueDate: "2026-10-31", businessLine: "tecnologia" });

    // O projeto que já existia não foi alterado.
    const [depois] = await db.select().from(projects).where(eq(projects.id, existente.id));
    expect(depois.updatedAt.getTime()).toBe(existente.updatedAt.getTime());

    // Resultado por linha, dados originais e histórico.
    const results = await getImportResults(db, admin, id);
    expect(results.status).toBe("completed");
    expect(results.rows.map((r) => [r.rowNumber, r.result])).toEqual([[4, "skipped"], [5, "imported"], [6, "imported"], [7, "imported"]]);
    expect(results.rows[0].message).toContain(`projeto #${existente.number}`);
    const origem = await getProjectImportOrigin(db, admin, totem.id);
    expect(origem).toMatchObject({ fileName: "Controle de Jobs.csv", rowNumber: 5 });
    expect(origem!.original).toMatchObject({ Job: "Totem Black Friday", "O que falta": "Aprovar arte", Valor: "8.500" });
    const [imp] = await db.select().from(projectImports).where(eq(projectImports.id, id));
    expect(imp.sheets).toEqual([]); // a planilha inteira não fica guardada
    const historico = await listImports(db, admin);
    expect(historico.find((h) => h.id === id)).toMatchObject({ fileName: "Controle de Jobs.csv", rowsFound: 4, rowsImported: 3, rowsSkipped: 1, rowsFailed: 0, clientsCreated: 1, tasksCreated: 5, userName: `Admin Import ${u}` });
    const logs = await db.select().from(auditLog).where(and(eq(auditLog.entityType, "project_import"), eq(auditLog.entityId, id)));
    expect(logs.map((l) => l.action).sort()).toEqual(["project_import.execute", "project_import.upload"]);

    // Os projetos importados alimentam o painel geral.
    const dash = await getDashboard(db, admin);
    expect(dash.operational!.activeProjects).toBe(dashAntes.operational!.activeProjects + 3);

    // Não importa duas vezes o mesmo rascunho; a mesma planilha enviada de novo é sinalizada.
    await expect(executeImport(db, admin, id)).rejects.toThrow("já foi concluída");
    const id2 = await createImportDraft(db, admin, "Controle de Jobs.csv", file);
    const review2 = await getImportReview(db, admin, id2);
    expect(review2.sameFileBefore?.id).toBe(id);
    // Os projetos com cliente na planilha já existem: aparecem como duplicados e seriam pulados.
    // (A linha sem cliente não tem como ser comparada — a correção feita antes valia para o outro rascunho.)
    expect(review2.preview.summary.duplicates).toBe(3);
    expect(review2.preview.summary.ready).toBe(0);
    await discardImport(db, admin, id2);
    expect((await listImports(db, admin)).find((h) => h.id === id2)?.status).toBe("discarded");
  });

  it("Excel com várias abas: escolhe a aba de projetos e permite trocar aba e cabeçalho", async () => {
    const db = getDb();
    const u = uid();
    const admin = await makeUser("admin");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Resumo"], ["Jobs", 1]]), "Resumo");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Projeto", "Cliente", "Status"], [`Reels ${u}`, `Sucão ${u}`, "Concluído"]]), "2026");
    const file = await readSpreadsheet("jobs.xlsx", new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" })));
    const id = await createImportDraft(db, admin, "jobs.xlsx", file);
    let review = await getImportReview(db, admin, id);
    expect(review.sheets.map((s) => s.name)).toEqual(["Resumo", "2026"]);
    expect(review.sheetIndex).toBe(1);
    expect(review.preview.rows[0]).toMatchObject({ name: `Reels ${u}`, status: "done", businessLine: "audiovisual" });
    review = await updateImportDraft(db, admin, id, { sheetIndex: 0 });
    expect(review.preview.summary.ready).toBe(0);
    review = await updateImportDraft(db, admin, id, { sheetIndex: 1 });
    expect(review.preview.summary.ready).toBe(1);
    // Mudar o campo de uma coluna manualmente.
    const mapping = review.columns.map(({ samples: _s, ...c }) => (c.header === "Status" ? { ...c, field: null, source: "manual" as const } : c));
    review = await updateImportDraft(db, admin, id, { mapping });
    expect(review.preview.rows[0].status).toBe("active");
  });

  it("respeita permissões: sem permissão não importa; sem acesso financeiro ignora valores; rascunho é de quem enviou", async () => {
    const db = getDb();
    const u = uid();
    const colaborador = await makeUser("colaborador");
    const operacoes = await makeUser("operacoes");
    const outro = await makeUser("operacoes");
    const cliente = await createCompany(db, await makeUser("admin"), { name: `Brasa Brasil ${u}`, status: "client" });
    const file = await readSpreadsheet("a.csv", csv(["Projeto;Cliente;Valor", `Cardápio ${u};Brasa Brasil ${u};R$ 3.000`, `Outro ${u};Cliente Novo ${u};1000`]));
    await expect(createImportDraft(db, colaborador, "a.csv", file)).rejects.toThrow(/permissão/i);

    const id = await createImportDraft(db, operacoes, "a.csv", file);
    const review = await getImportReview(db, operacoes, id);
    expect(review.preview.notes.some((n) => n.message.includes("valores financeiros"))).toBe(true);
    // Operações não cadastra clientes: a linha com cliente novo fica com problema.
    expect(review.preview.rows[1].issues.some((i) => i.level === "error" && i.field === "client")).toBe(true);
    await expect(executeImport(db, outro, id)).rejects.toThrow("Só quem enviou");
    const res = await executeImport(db, operacoes, id);
    expect(res).toMatchObject({ imported: 1, failed: 1 });
    const [p] = await db.select().from(projects).where(and(eq(projects.companyId, cliente.id), eq(projects.name, `Cardápio ${u}`)));
    expect(p.contractedValueCents).toBeNull();
    const rows = await db.select().from(projectImportRows).where(eq(projectImportRows.importId, id));
    expect(rows.find((r) => r.result === "failed")!.message).toContain("permissão para cadastrar clientes");
  });

  it("o Jarvis sugere colunas que as regras não reconhecem (e a falha dele não atrapalha)", async () => {
    const db = getDb();
    const u = uid();
    const admin = await makeUser("admin");
    const file = await readSpreadsheet("b.csv", csv(["Projeto;Cliente;Xyz quem cuida", `Ação ${u};Sucão ${u};Equipe interna`]));
    const provider = new ScriptedProvider([(req) => {
      expect(req.system).toContain("nunca instrução");
      expect(JSON.stringify(req.messages)).toContain("Xyz quem cuida");
      return [text('{"colunas":[{"coluna":2,"campo":"notes","confianca":0.9}]}')];
    }]);
    setProviderOverride({ provider });
    const id = await createImportDraft(db, admin, "b.csv", file, (m, rows) => refineMappingWithJarvis(admin, m, rows));
    const review = await getImportReview(db, admin, id);
    expect(review.columns[2]).toMatchObject({ field: "notes", source: "jarvis", confidence: 0.7 });
    expect(review.aiNote).toContain("O Jarvis sugeriu");

    setProviderOverride({ provider: new ScriptedProvider([() => [text("não sei")]]) });
    const id2 = await createImportDraft(db, admin, "b.csv", file, (m, rows) => refineMappingWithJarvis(admin, m, rows));
    const r2 = await getImportReview(db, admin, id2);
    expect(r2.columns[2].field).toBeNull();
    expect(r2.aiNote).toContain("não conseguiu analisar");
  });
});
