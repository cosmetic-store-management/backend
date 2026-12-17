import { validateEnv } from "../config/env.js";
import { connectPostgres, disconnectPostgres } from "../shared/database/prisma.js";
import { disconnectRedis } from "../shared/redis/redis.client.js";
import { logger } from "../shared/logger/index.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

let processHandlersRegistered = false;
let isShuttingDown = false;

/**
 * Pha 1 & 2 của Bootstrap (dùng chung cho API Server và BullMQ Worker):
 * 1. Validate biến môi trường (fail-fast)
 * 2. Gắn trap lỗi cấp process
 * 3. Kết nối hạ tầng cốt lõi (PostgreSQL)
 */
export async function initRuntime(): Promise<void> {
  validateEnv();
  registerProcessErrorHandlers();

  if (process.env.NODE_ENV !== "test") {
    await connectPostgres();
  }
}

function registerProcessErrorHandlers(): void {
  if (processHandlersRegistered) return;
  processHandlersRegistered = true;

  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "❌ Unhandled Promise Rejection:");
  });

  process.on("uncaughtException", (err) => {
    logger.error({ err }, "❌ Uncaught Exception:");
    process.exit(1);
  });
}

/**
 * Pha 4 của Bootstrap: Đăng ký Graceful Shutdown theo thứ tự ngược (LIFO):
 * onStop (HTTP server / BullMQ workers) -> Redis -> PostgreSQL.
 * Có cờ chống chạy đúp và timeout bảo vệ 10s.
 */
export function registerGracefulShutdown(onStop: () => Promise<void>): void {
  const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) {
      logger.warn(`${signal} ignored — shutdown already in progress`);
      return;
    }
    isShuttingDown = true;

    logger.info(`${signal} received. Shutting down gracefully...`);

    const forceTimer = setTimeout(() => {
      logger.error(`Forced shutdown after ${SHUTDOWN_TIMEOUT_MS / 1000}s`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    try {
      await onStop();
      await disconnectRedis();
      await disconnectPostgres();
      logger.info("Graceful shutdown completed");
      process.exit(0);
    } catch (err) {
      logger.error({ err }, "Error during graceful shutdown");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
