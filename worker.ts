import "reflect-metadata";
import "dotenv/config";
import { Worker } from "bullmq";
import { logger } from "./app/shared/logger/index.js";
import {
  connectPostgres,
  disconnectPostgres,
  prisma,
} from "./app/shared/database/prisma.js";
import {
  getBullConnection,
  QUEUE_NAMES,
  type AuditLogJobPayload,
  type EmailJobPayload,
  type OrderPostProcessPayload,
} from "./app/shared/queue/queues.js";

const WORKER_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 5);

async function bootstrapWorker() {
  if (process.env.DATABASE_URL) {
    await connectPostgres();
  }

  const connection = getBullConnection();
  logger.info(
    { concurrency: WORKER_CONCURRENCY, host: connection.host, port: connection.port },
    "⚙️ Cosmetic Shop BullMQ Worker starting...",
  );

  const workers: Worker[] = [];

  // 1. Audit Log Worker (ghi bất đồng bộ vào PostgreSQL qua Prisma)
  workers.push(
    new Worker<AuditLogJobPayload>(
      QUEUE_NAMES.AUDIT_LOG,
      async (job) => {
        const d = job.data;
        await prisma.auditLog.create({
          data: {
            userId: d.userId || null,
            userName: d.userName,
            action: d.action,
            module: d.domain,
            detail: d.description,
            ipAddress: d.ipAddress,
          },
        });
      },
      { connection, concurrency: WORKER_CONCURRENCY },
    ),
  );

  // 2. Email Worker
  workers.push(
    new Worker<EmailJobPayload>(
      QUEUE_NAMES.EMAIL,
      async (job) => {
        logger.info(
          { to: job.data.to, subject: job.data.subject },
          "📧 [EmailWorker] Processed email job",
        );
      },
      { connection, concurrency: WORKER_CONCURRENCY },
    ),
  );

  // 3. Order Post-Process Worker (cập nhật thống kê, thông báo, đồng bộ kho)
  workers.push(
    new Worker<OrderPostProcessPayload>(
      QUEUE_NAMES.ORDER_POST_PROCESS,
      async (job) => {
        logger.info(
          { orderCode: job.data.orderCode },
          "📦 [OrderPostProcessWorker] Completed post-processing",
        );
      },
      { connection, concurrency: WORKER_CONCURRENCY },
    ),
  );

  for (const w of workers) {
    w.on("failed", (job, err) => {
      logger.error({ queue: w.name, jobId: job?.id, err }, "❌ Worker job failed");
    });
  }

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received. Closing BullMQ workers gracefully...`);
    await Promise.all(workers.map((w) => w.close()));
    await disconnectPostgres();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

bootstrapWorker().catch((err) => {
  logger.error({ err }, "❌ Worker failed to start");
  process.exit(1);
});
