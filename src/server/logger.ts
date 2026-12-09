import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { app: "bluemotion-os", env: process.env.APP_ENV ?? "development" },
  // Nunca registrar segredos, mesmo por engano.
  redact: {
    paths: ["password", "*.password", "token", "*.token", "accessToken", "refreshToken", "*.apiKey", "headers.authorization", "headers.cookie"],
    censor: "[removido]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
