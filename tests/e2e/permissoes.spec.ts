import { test, expect } from "@playwright/test";
import { login } from "./helpers";

/** Um colaborador criado pelo administrador não enxerga áreas comerciais, financeiras nem administrativas. */
test("Permissões: colaborador criado pelo admin define a senha e só vê o que pode", async ({ page, browser }) => {
  const tag = Date.now().toString(36);
  const email = `colab.${tag}@teste.bluemotion.local`;
  await login(page);
  await page.goto("/configuracoes/usuarios");
  const form = page.locator("form").filter({ has: page.getByLabel("E-mail corporativo") });
  await form.getByLabel("Nome").fill(`Colaborador Teste ${tag}`);
  await form.getByLabel("E-mail corporativo").fill(email);
  await form.getByLabel("Perfil").selectOption("colaborador");
  await form.getByLabel("Departamento").selectOption("audiovisual");
  await form.getByRole("button", { name: "Criar usuário" }).click();
  const link = (await page.locator("p.font-mono").first().textContent())!.trim();
  expect(link).toMatch(/\/redefinir-senha\/[A-Za-z0-9_-]{20,}/);

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await p2.getByLabel("Nova senha").fill("Colab-Teste-2026");
  await p2.getByLabel("Repita a senha").fill("Colab-Teste-2026");
  await p2.getByRole("button", { name: "Salvar senha" }).click();
  await expect(p2.getByRole("link", { name: "Ir para o login" })).toBeVisible();
  // O link é de uso único
  await p2.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await p2.getByLabel("Nova senha").fill("Outra-Senha-2026");
  await p2.getByLabel("Repita a senha").fill("Outra-Senha-2026");
  await p2.getByRole("button", { name: "Salvar senha" }).click();
  await expect(p2.getByText(/inválido ou expirado/)).toBeVisible();

  await login(p2, email, "Colab-Teste-2026");
  const nav = p2.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav.getByRole("link", { name: "Tarefas" })).toBeVisible();
  for (const hidden of ["Comercial", "Clientes", "Propostas", "Automações"]) await expect(nav.getByRole("link", { name: hidden })).toHaveCount(0);
  for (const url of ["/propostas", "/comercial", "/configuracoes/usuarios", "/configuracoes/auditoria", "/clientes"]) {
    await p2.goto(url);
    await expect(p2.getByText("Você não tem acesso a esta área")).toBeVisible();
  }
  // Sem valores financeiros no painel
  await p2.goto("/");
  await expect(p2.getByText("Contratado")).toHaveCount(0);
  await p2.screenshot({ path: "evidence/e2e/10-colaborador-sem-acesso.png", fullPage: true });
  await ctx.close();
});
