import { logger } from "../shared/logger/index.js";

const REQUIRED_VARS = ["DATABASE_URL", "JWT_SECRET", "CORS_ORIGIN"] as const;

export function validateEnv(): void {
  const missing = REQUIRED_VARS.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    logger.error(`❌ Missing required env vars: ${missing.join(", ")}`);
    process.exit(1);
  }

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    logger.warn(
      "⚠️ SMTP_USER/SMTP_PASS not set — email sending will be skipped/logged only",
    );
  }

  logger.info("✅ Env variables OK (PostgreSQL + Prisma)");
}
