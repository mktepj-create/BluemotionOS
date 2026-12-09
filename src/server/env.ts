import { z } from "zod";

const schema = z.object({
  APP_ENV: z.enum(["development", "staging", "production", "test"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),
  ENCRYPTION_KEY: z.string().optional(),
  SESSION_IDLE_HOURS: z.coerce.number().positive().default(8),
  SESSION_MAX_DAYS: z.coerce.number().positive().default(7),
  AI_PRIMARY_PROVIDER: z.enum(["anthropic", "openai"]).default("anthropic"),
  AI_FALLBACK_PROVIDER: z.enum(["anthropic", "openai", ""]).optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_BASE_URL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  AI_MODEL_ORCHESTRATOR: z.string().default("claude-sonnet-5-5"),
  AI_MODEL_ANALYSIS: z.string().default("claude-opus-5-5"),
  AI_MODEL_FAST: z.string().default("claude-haiku-5-5"),
  AI_MODEL_OPENAI_ORCHESTRATOR: z.string().optional(),
  AI_MONTHLY_BUDGET_USD: z.coerce.number().nonnegative().default(150),
  USD_BRL_RATE: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().positive().optional()),
  AI_PRICE_OVERRIDES: z.string().optional(),
  MS_TENANT_ID: z.string().optional(),
  MS_CLIENT_ID: z.string().optional(),
  MS_CLIENT_SECRET: z.string().optional(),
  MS_REDIRECT_URI: z.string().optional(),
  AUTOMATIONS_PAUSED: z.enum(["true", "false"]).default("false"),
  AUTOMATIONS_TIMEZONE: z.string().default("America/Sao_Paulo"),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error"]).default("info"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Configuração inválida: ${msg}`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** Usado em testes para recarregar variáveis alteradas. */
export function resetEnvCache() { cached = null; }

export const isProduction = () => env().APP_ENV === "production";
