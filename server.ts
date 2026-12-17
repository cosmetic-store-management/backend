import "reflect-metadata";
import "dotenv/config";
import type { Server } from "http";
import { createApp } from "./app/bootstrap/app.js";
import { initRuntime, registerGracefulShutdown } from "./app/bootstrap/lifecycle.js";
import { logger } from "./app/shared/logger/index.js";

const PORT = Number(process.env.PORT || 5000);
const NODE_ENV = process.env.NODE_ENV || "development";

function closeHttpServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) return reject(err);
      logger.info("HTTP server closed");
      resolve();
    });
  });
}

async function startServer(): Promise<void> {
  await initRuntime();
  const app = createApp();

  const server = app.listen(PORT, () => {
    logger.info(`🚀 Server running at http://localhost:${PORT} [${NODE_ENV}]`);
  });

  registerGracefulShutdown(() => closeHttpServer(server));
}

if (process.env.NODE_ENV !== "test") {
  startServer().catch((err) => {
    logger.error({ err }, "❌ Server failed to start");
    process.exit(1);
  });
}

export { createApp };
