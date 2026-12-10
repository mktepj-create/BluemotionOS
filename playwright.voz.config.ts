import { defineConfig, devices } from "@playwright/test";

/**
 * Teste da conversa por voz do Jarvis no navegador (microfone e alto-falante simulados).
 * A IA é substituída por um servidor local que imita a Messages API — nenhum custo, nenhuma chave real.
 * Rodar: npm run test:e2e:voz
 */
const PORT = 3101;
const MOCK = 3199;
const DB = process.env.E2E_DATABASE_URL ?? "postgres://postgres:devpass@localhost:5432/bluemotion_e2e";

export default defineConfig({
  testDir: "tests/e2e/voz",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results/voz",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    screenshot: "only-on-failure",
    ...(process.env.PW_CHROME_PATH ? { launchOptions: { executablePath: process.env.PW_CHROME_PATH } } : {}),
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } }],
  webServer: [
    { command: `node tests/e2e/voz/mock-anthropic.mjs`, url: `http://localhost:${MOCK}`, reuseExistingServer: false, env: { MOCK_ANTHROPIC_PORT: String(MOCK) } },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { DATABASE_URL: DB, APP_ENV: "development", APP_URL: `http://localhost:${PORT}`, LOG_LEVEL: "warn",
        ANTHROPIC_API_KEY: "teste-local", ANTHROPIC_BASE_URL: `http://localhost:${MOCK}`, OPENAI_API_KEY: "", MS_CLIENT_ID: "" },
    },
  ],
});
