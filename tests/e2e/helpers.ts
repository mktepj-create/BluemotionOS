import { expect, type Page } from "@playwright/test";

export const ADMIN = { email: "admin.e2e@teste.bluemotion.local", password: process.env.E2E_ADMIN_PASSWORD ?? "Teste-E2E-2026" };

export async function login(page: Page, email = ADMIN.email, password = ADMIN.password) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/(Bom dia|Boa tarde|Boa noite)/);
}
