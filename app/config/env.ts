import { logger } from "../shared/logger/index.js";

const REQUIRED_VARS = ["JWT_SECRET", "CORS_ORIGIN"] as const;

export function validateEnv(): void {
  const missing: string[] = REQUIRED_VARS.filter((key) => !process.env[key]);

  if (!process.env.DATABASE_URL && !process.env.MONGODB_URI) {
    missing.push("DATABASE_URL (or legacy MONGODB_URI)");
  }

  if (missing.length > 0) {
    logger.error(`❌ Missing required env vars: ${missing.join(", ")}`);
    process.exit(1);
  }

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    logger.warn("⚠️ SMTP_USER/SMTP_PASS not set — email sending will be skipped/logged only");
  }

  logger.info("✅ Env variables OK");
}
