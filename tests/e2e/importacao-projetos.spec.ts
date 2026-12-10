import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as XLSX from "xlsx";
import { login } from "./helpers";

const EVID = "evidence/e2e";
const shot = (page: Page, name: string) => page.screenshot({ path: `${EVID}/${name}.png`, fullPage: true });
const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;

/** Planilha "do jeito que a equipe usa": título, colunas com nomes próprios, datas do Excel, status livres. */
function planilha(u: string) {
  const ws = XLSX.utils.aoa_to_sheet([
    ["JOBS EM ANDAMENTO — DEZEMBRO"],
    [],
    ["Job", "Cliente/Marca", "Entrada", "Entrega", "Status atual", "Valor", "Etapas", "Observações gerais", "Código interno"],
    [`Reels de fim de ano ${u}`, `Sucão ${u}`, null, null, "Em edição", "R$ 6.500,00", "Roteiro ✓; Gravação ✓; Edição", "Cliente quer 3 versões", "J-101"],
    [`Cobertura da convenção ${u}`, `Sucão ${u}`, null, null, "Aguardando cliente", 18000, "Briefing; Credenciamento", null, "J-102"],
    [`Landing page Black Friday ${u}`, null, null, null, "não iniciado", "a combinar", null, null, "J-103"],
    [`Campanha cancelada ${u}`, `Sucão ${u}`, null, null, "Cancelado", null, null, null, "J-104"],
  ]);
  ws["C4"] = { t: "n", v: serial(2026, 12, 1), z: "dd/mm/yyyy" }; ws["D4"] = { t: "n", v: serial(2026, 12, 20), z: "dd/mm/yyyy" };
  ws["C5"] = { t: "n", v: serial(2026, 11, 10), z: "dd/mm/yyyy" }; ws["D5"] = { t: "n", v: serial(2027, 1, 15), z: "dd/mm/yyyy" };
  ws["D6"] = { t: "s", v: "05/01/2027" };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Jobs");
  const dir = mkdtempSync(path.join(tmpdir(), "bm-imp-"));
  const file = path.join(dir, `Controle de Jobs ${u}.xlsx`);
  writeFileSync(file, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  return file;
}

test("importar projetos de uma planilha Excel: conferência, correção, importação, resultado e histórico", async ({ page }) => {
  const u = Date.now().toString().slice(-5);
  await login(page);

  // Seção própria no menu e atalho na tela de Projetos.
  await page.getByRole("link", { name: "Projetos", exact: true }).click();
  await expect(page.getByRole("link", { name: "Importar planilha" })).toBeVisible();
  await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Importar projetos" }).click();
  await expect(page.getByRole("heading", { name: "Importar projetos" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Importar projetos" })).toHaveAttribute("aria-current", "page");
  await shot(page, "importacao-01-envio");

  // Envio pelo seletor de arquivos → tela de conferência (nada importado ainda).
  await page.getByLabel("Arquivo da planilha").setInputFiles(planilha(u));
  await expect(page.getByRole("heading", { name: "Conferir importação" })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/projetos\/importar\/[0-9a-f-]{36}$/);

  // Colunas reconhecidas mesmo com nomes diferentes; a coluna sem correspondência fica para decidir.
  await expect(page.getByLabel("Campo para a coluna Job")).toHaveValue("name");
  await expect(page.getByLabel("Campo para a coluna Cliente/Marca")).toHaveValue("client");
  await expect(page.getByLabel("Campo para a coluna Entrada")).toHaveValue("startDate");
  await expect(page.getByLabel("Campo para a coluna Entrega")).toHaveValue("dueDate");
  await expect(page.getByLabel("Campo para a coluna Status atual")).toHaveValue("status");
  await expect(page.getByLabel("Campo para a coluna Etapas")).toHaveValue("activities");
  await expect(page.getByLabel("Campo para a coluna Código interno")).toHaveValue("");

  // A linha sem cliente precisa de correção; status escritos livremente viram status do sistema.
  const linha = (n: number) => page.locator(`tr[data-linha="${n}"]`);
  await expect(linha(6)).toContainText("Precisa de correção");
  await expect(linha(6)).toContainText("Falta o cliente");
  await expect(page.getByLabel("Status da linha 4")).toHaveValue("active");
  await expect(page.getByLabel("Status da linha 5")).toHaveValue("on_hold");
  await expect(page.getByLabel("Status da linha 6")).toHaveValue("planning");
  await expect(page.getByLabel("Prazo da linha 4")).toHaveValue("2026-12-20");
  await expect(page.getByLabel("Área da linha 5")).toHaveValue("eventos");
  await shot(page, "importacao-02-conferencia");

  // Correções: cliente da linha 6, a linha 7 fica de fora e o "Código interno" vai para observações.
  await page.getByLabel("Cliente da linha 6").fill(`Sucão ${u}`);
  await expect(linha(6)).toContainText("Pronto");
  await page.getByLabel("Importar a linha 7").uncheck();
  await expect(linha(7)).toContainText("Fora da importação");
  await page.getByLabel("Campo para a coluna Código interno").selectOption("notes");
  await expect(page.getByText("Escolhido por você")).toBeVisible();

  // Detalhes da linha: etapas viram tarefas (as feitas já marcadas) e os dados originais ficam visíveis.
  await page.getByRole("button", { name: "Detalhes da linha 4" }).click();
  await expect(page.getByText("Etapas e pendências (viram tarefas)")).toBeVisible();
  await expect(page.getByText("Código interno: J-101").first()).toBeVisible();
  await shot(page, "importacao-03-correcoes");

  // Confirmação e importação.
  await page.getByRole("button", { name: "Importar 3 projeto(s)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("3 projeto(s) serão criados");
  await expect(dialog).toContainText("1 cliente(s) novo(s)");
  await expect(dialog).toContainText("5 tarefa(s)");
  await expect(dialog).toContainText("Nenhum projeto ou cliente existente será alterado");
  await dialog.getByRole("button", { name: "Confirmar importação" }).click();

  await expect(page.getByRole("heading", { name: "Resultado da importação" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("tr[data-linha]")).toHaveCount(4);
  await expect(page.locator('tr[data-linha="7"]')).toContainText("Desmarcada na conferência");
  await expect(page.locator('tr[data-linha="4"]')).toContainText("Importado");
  await shot(page, "importacao-04-resultado");

  // Ficha do projeto: status, tarefas, descrição e origem com os dados originais.
  await page.locator('tr[data-linha="4"]').getByRole("link").click();
  await expect(page.getByRole("heading", { name: new RegExp(`Reels de fim de ano ${u}`) })).toBeVisible();
  await expect(page.getByText("Origem: planilha importada")).toBeVisible();
  await page.getByText("Dados originais da planilha").click();
  await expect(page.locator("details").getByText("J-101")).toBeVisible();
  await expect(page.getByText("Cliente quer 3 versões").first()).toBeVisible();
  await expect(page.getByText("Edição", { exact: true })).toBeVisible();
  await shot(page, "importacao-05-projeto");

  // Aparece em Projetos e no histórico.
  await page.goto("/projetos");
  await expect(page.getByRole("link", { name: `Cobertura da convenção ${u}` })).toBeVisible();
  await page.goto("/projetos/importar");
  const hist = page.locator("tr", { hasText: `Controle de Jobs ${u}.xlsx` });
  await expect(hist).toContainText("Concluída");
  await expect(hist).toContainText("Admin");
  await shot(page, "importacao-06-historico");
});

test("arrastar e soltar um CSV abre a conferência; descartar não importa nada", async ({ page }) => {
  const u = Date.now().toString().slice(-5);
  await login(page);
  await page.goto("/projetos/importar");
  await page.evaluate((name) => {
    const dt = new DataTransfer();
    dt.items.add(new File([`Projeto;Cliente\r\nEvento teste ${name};Cliente arrastado ${name}\r\n`], `arrastado-${name}.csv`, { type: "text/csv" }));
    const zone = document.querySelector('[aria-label="Enviar planilha de projetos"]')!;
    zone.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true }));
    zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true }));
  }, u);
  await expect(page.getByRole("heading", { name: "Conferir importação" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Projeto da linha 2")).toHaveValue(`Evento teste ${u}`);
  await page.getByRole("button", { name: "Descartar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByRole("heading", { name: "Importar projetos" })).toBeVisible();
  await expect(page.locator("tr", { hasText: `arrastado-${u}.csv` })).toContainText("Descartada");
  await page.goto("/projetos?aba=todos");
  await expect(page.getByText(`Evento teste ${u}`)).toHaveCount(0);
});

test("conferência no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto("/projetos/importar");
  await page.getByLabel("Arquivo da planilha").setInputFiles(planilha(Date.now().toString().slice(-5)));
  await expect(page.getByRole("heading", { name: "Conferir importação" })).toBeVisible({ timeout: 30_000 });
  await shot(page, "importacao-07-celular");
  await page.getByRole("button", { name: "Descartar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByRole("heading", { name: "Importar projetos" })).toBeVisible();
});
