import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { login } from "./helpers";

/**
 * PROCESSO 1 — LEAD ATÉ PROJETO, no navegador, contra o build de produção e um banco exclusivo de teste.
 * Os dados criados aqui são de teste (banco _e2e) e servem apenas como evidência de funcionamento.
 */
const EVID = "evidence/e2e";
fs.mkdirSync(EVID, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `${EVID}/${name}.png`, fullPage: true });
const isoDay = (offset: number) => { const d = new Date(Date.now() - 3 * 3600_000); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const stamp = Date.now().toString(36).slice(-4).toUpperCase();
const CLIENT = `Cliente Teste E2E ${stamp}`;
const OPP = "Cobertura audiovisual e painel de LED para convenção";

test("Processo 1: lead → cliente → oportunidade → proposta → aprovação → fechamento → projeto → tarefas", async ({ page }) => {
  page.on("dialog", (d) => d.accept()); // confirmações nativas (ex.: "Cliente aceitou")

  await test.step("1. Entrar e ver a visão geral vazia, sem números inventados", async () => {
    await login(page);
    await expect(page.getByText("Ainda não há dados de operação")).toBeVisible();
    await shot(page, "01-visao-geral-vazia");
  });

  await test.step("2. Cadastrar o lead e bloquear duplicidade", async () => {
    await page.goto("/clientes/novo");
    await page.getByLabel("Nome da empresa").fill(CLIENT);
    await page.getByLabel("Segmento").fill("Eventos corporativos");
    await page.getByLabel("Origem do lead").fill("Indicação");
    await page.getByLabel("Cidade").fill("Campinas");
    await page.getByLabel("UF").fill("SP");
    await page.getByRole("button", { name: "Cadastrar cliente" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(CLIENT);
    await expect(page.getByText("Lead", { exact: true }).first()).toBeVisible();
    // Mesmo nome com sufixo societário e caixa diferente → recusado
    await page.goto("/clientes/novo");
    await page.getByLabel("Nome da empresa").fill(`${CLIENT.toUpperCase()} LTDA`);
    await page.getByRole("button", { name: "Cadastrar cliente" }).click();
    await expect(page.getByText(/Já existe um cadastro equivalente/)).toBeVisible();
  });

  await test.step("3. Registrar contato e primeiro contato comercial", async () => {
    await page.goto("/clientes");
    await page.getByRole("link", { name: CLIENT }).click();
    await page.locator("summary", { hasText: "Adicionar contato" }).click();
    const contactForm = page.locator("form").filter({ has: page.getByLabel("Base para contato (LGPD)") });
    await contactForm.getByLabel("Nome").fill("Contato Teste");
    await contactForm.getByLabel("Cargo").fill("Marketing");
    await contactForm.getByLabel("E-mail").fill(`contato.${stamp.toLowerCase()}@exemplo.com`);
    await contactForm.getByLabel("Base para contato (LGPD)").fill("Contato comercial iniciado pelo cliente");
    await contactForm.getByRole("button", { name: "Adicionar contato" }).click();
    await expect(page.getByText("Contato adicionado.")).toBeVisible();
    await page.locator('select[name="type"]').selectOption("call");
    await page.getByLabel("Assunto").fill("Primeiro contato — interesse em cobertura do evento");
    await page.getByRole("button", { name: "Registrar" }).click();
    await expect(page.getByText("Primeiro contato — interesse em cobertura do evento").last()).toBeVisible();
  });

  let oppUrl = "";
  await test.step("4. Abrir a oportunidade e avançar no funil", async () => {
    await page.getByRole("link", { name: "Oportunidade" }).click();
    await page.getByLabel("O que o cliente quer").fill(OPP);
    await page.locator('select[name="contactId"]').selectOption({ label: "Contato Teste" });
    await page.getByLabel("Valor estimado (R$)").fill("30.000,00");
    await page.getByLabel("Audiovisual").check();
    await page.getByLabel("Eventos").check();
    await page.getByLabel("Próxima ação", { exact: true }).fill("Agendar reunião de briefing");
    await page.getByLabel("Data da próxima ação").fill(isoDay(2));
    await page.getByRole("button", { name: "Abrir oportunidade" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(OPP);
    oppUrl = page.url();
    await page.getByLabel("Mover para a etapa").selectOption("briefing");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(page.getByText("Etapa: Lead identificado → Briefing")).toBeVisible();
    await page.goto("/comercial");
    await expect(page.getByRole("region", { name: "Briefing" }).getByText(OPP)).toBeVisible();
    await shot(page, "02-funil-comercial");
  });

  let proposalUrl = "";
  await test.step("5. Preparar a proposta com catálogo, custos e margem", async () => {
    await page.goto(oppUrl);
    await page.getByRole("link", { name: "Preparar proposta" }).click();
    await expect(page.getByLabel("Título da proposta")).toHaveValue(OPP);
    await page.getByRole("combobox", { name: /^Do catálogo/ }).first().selectOption({ label: "Blue Flow" });
    await expect(page.getByLabel("Descrição").first()).toHaveValue(/Blue Flow/);
    await expect(page.getByLabel("Unid.").first()).toHaveValue("pacote"); // unidade vem do catálogo
    await page.getByLabel("Seção").first().fill("Audiovisual");
    await page.getByLabel("Valor unit. (R$)").first().fill("12.000,00");
    await page.getByLabel("Custo unit. (R$)").first().fill("7.000,00");
    await page.getByRole("button", { name: "Adicionar item" }).click();
    await page.getByLabel("Seção").nth(1).fill("Estrutura do evento");
    await page.getByLabel("Unid.").nth(1).fill("diária");
    await page.getByLabel("Descrição").nth(1).fill("Painel de LED — locação para o evento");
    await page.getByLabel("Valor unit. (R$)").nth(1).fill("18.000,00");
    await page.getByLabel("Custo unit. (R$)").nth(1).fill("9.500,00");
    await page.getByLabel("Condições de pagamento").fill("50% na aprovação e 50% na entrega");
    await expect(page.getByText("R$ 30.000,00").last()).toBeVisible();
    await expect(page.getByText(/R\$\s16\.500,00 · 45,0%/)).toBeVisible(); // custo 16.500 · margem 13.500 = 45%
    await shot(page, "03-editor-de-proposta");
    await page.getByRole("button", { name: "Criar proposta (rascunho)" }).click();
    await expect(page.getByText("Rascunho", { exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: /Estrutura do evento/ })).toBeVisible(); // itens agrupados por seção
    await expect(page.getByRole("cell", { name: /1 diária/ })).toBeVisible();
    proposalUrl = page.url();
  });

  await test.step("6. Aprovação interna (PDF bloqueado antes, liberado depois)", async () => {
    const id = proposalUrl.split("/").pop();
    expect((await page.request.get(`/propostas/${id}/pdf`)).status()).toBe(409);
    await page.getByRole("button", { name: "Enviar para aprovação" }).click();
    await expect(page.getByText("Aguardando aprovação", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Aprovar", exact: true }).click();
    await page.getByRole("dialog").getByLabel(/Observação/).fill("Margem dentro da meta.");
    await page.getByRole("dialog").getByRole("button", { name: "Aprovar" }).click();
    await expect(page.getByText("Aprovada internamente", { exact: true })).toBeVisible();
    const pdf = await page.request.get(`/propostas/${id}/pdf`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    const body = await pdf.body();
    expect(body.subarray(0, 4).toString()).toBe("%PDF");
    fs.writeFileSync(`${EVID}/proposta-aprovada.pdf`, body);
    await shot(page, "04-proposta-aprovada");
  });

  await test.step("7. Envio, aceite do cliente e fechamento automático da oportunidade", async () => {
    await page.getByRole("button", { name: "Registrar envio ao cliente" }).click();
    await expect(page.getByText("Enviada ao cliente", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cliente aceitou" }).click();
    await expect(page.getByText("Aceita", { exact: true })).toBeVisible();
    await page.goto(oppUrl);
    await expect(page.getByText("Etapa: Briefing → Proposta enviada")).toBeVisible();
    await expect(page.getByText("Etapa: Proposta enviada → Fechado")).toBeVisible();
    await page.getByRole("link", { name: CLIENT }).click();
    await expect(page.getByText("Cliente", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("R$ 30.000,00").first()).toBeVisible(); // total contratado na ficha
  });

  await test.step("8. Criar o projeto a partir da proposta aceita", async () => {
    await page.goto(proposalUrl);
    await page.getByRole("link", { name: "Criar projeto" }).click();
    await expect(page.getByLabel("Nome do projeto")).toHaveValue(OPP);
    await page.locator('select[name="businessLine"]').selectOption("eventos");
    await page.locator('select[name="status"]').selectOption("active");
    await page.getByLabel("Início").fill(isoDay(0));
    await page.getByLabel("Entrega").fill(isoDay(20));
    await page.getByRole("checkbox", { name: "Admin Teste E2E" }).check();
    await page.getByRole("button", { name: "Criar projeto" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(OPP);
    await expect(page.getByText("R$ 30.000,00")).toBeVisible();
  });

  await test.step("9. Organizar as tarefas da equipe", async () => {
    await page.getByLabel("Tarefa").fill("Reservar equipamentos de captação");
    await page.locator('select[name="assigneeId"]').selectOption({ label: "Admin Teste E2E" });
    await page.getByLabel("Prazo").fill(isoDay(-1));
    await page.locator('select[name="priority"]').selectOption("high");
    await page.getByRole("button", { name: "Adicionar tarefa" }).click();
    await expect(page.getByText("Tarefa criada.")).toBeVisible();
    await page.getByLabel("Tarefa").fill("Montagem do painel de LED no local");
    await page.getByLabel("Prazo").fill(isoDay(15));
    await page.getByRole("button", { name: "Adicionar tarefa" }).click();
    await page.reload();
    await expect(page.getByText(/\(atrasada\)/).first()).toBeVisible();
    await page.getByLabel("Situação de Montagem do painel de LED no local").selectOption("doing");
    await page.waitForLoadState("networkidle");
    await shot(page, "05-projeto-e-tarefas");
  });

  await test.step("10. Acompanhar a execução: painel, automação e notificação", async () => {
    await page.goto("/");
    await expect(page.getByText("Reservar equipamentos de captação")).toBeVisible(); // "Precisa de você agora"
    await shot(page, "06-visao-geral-com-dados");
    await page.goto("/automacoes");
    const card = page.locator("section").filter({ has: page.getByText("Tarefas atrasadas", { exact: true }) });
    await card.getByRole("button", { name: "Executar agora" }).click();
    await expect(card.getByText(/Concluída: 1 item/)).toBeVisible();
    await page.goto("/notificacoes");
    await expect(page.getByText(/Reservar equipamentos de captação/).first()).toBeVisible();
    await page.goto("/configuracoes/auditoria?acao=proposal");
    await expect(page.getByText("proposal.approved").first()).toBeVisible();
    await expect(page.getByText("proposal.accepted").first()).toBeVisible();
  });

  await test.step("11. Jarvis sem chave de IA: aviso honesto, sem respostas simuladas", async () => {
    await page.goto("/jarvis");
    await expect(page.getByText(/O Jarvis está desativado/)).toBeVisible();
    await expect(page.getByText(/ANTHROPIC_API_KEY não configurada/)).toBeVisible();
    await shot(page, "07-jarvis-sem-chave");
  });

  await test.step("12. Interface no celular", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await shot(page, "08-celular-visao-geral");
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Comercial" })).toBeVisible();
    await shot(page, "09-celular-menu");
  });
});
