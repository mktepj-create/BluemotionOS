import { defineConfig, devices } from "@playwright/test";

/**
 * Testes ponta a ponta no navegador contra o build de produção (next start) e um banco exclusivo de teste.
 * Rodar: npm run test:e2e   (prepara o banco _e2e, sobe o servidor na porta 3100 e executa os cenários)
 */
const PORT = 3100;
const DB = process.env.E2E_DATABASE_URL ?? "postgres://postgres:devpass@localhost:5432/bluemotion_e2e";

export default defineConfig({
  testDir: "tests/e2e",
  testIgnore: ["voz/**"], // a conversa por voz roda em config própria (playwright.voz.config.ts)
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { outputFolder: "evidence/e2e/relatorio", open: "never" }]],
  outputDir: "test-results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(process.env.PW_CHROME_PATH ? { launchOptions: { executablePath: process.env.PW_CHROME_PATH } } : {}),
  },
  projects: [
    // O Processo 1 começa conferindo a visão geral vazia (sem números inventados): roda primeiro, com o banco limpo.
    { name: "desktop", testIgnore: ["voz/**", "importacao-*.spec.ts"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "importacao", testMatch: ["importacao-*.spec.ts"], dependencies: ["desktop"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: DB, APP_ENV: "development", APP_URL: `http://localhost:${PORT}`, LOG_LEVEL: "warn", ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", MS_CLIENT_ID: "" },
  },
});
