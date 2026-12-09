process.env.APP_ENV = "test";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:devpass@localhost:5432/bluemotion_test";
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY_TEST ?? Buffer.alloc(32, 7).toString("base64");
process.env.LOG_LEVEL = "error";
process.env.AI_MONTHLY_BUDGET_USD = "1000";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;
