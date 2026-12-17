import "reflect-metadata";
import "dotenv/config";
import { Queue, Worker } from "bullmq";
import { initRuntime, registerGracefulShutdown } from "./app/bootstrap/lifecycle.js";
import { logger } from "./app/shared/logger/index.js";
import { prisma } from "./app/shared/database/prisma.js";
import {
  getBullConnection,
  QUEUE_NAMES,
  type AuditLogJobPayload,
  type EmailJobPayload,
  type OrderPostProcessPayload,
} from "./app/shared/queue/queues.js";

const WORKER_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 5);
const UNPAID_ORDER_TIMEOUT_MS = 15 * 60 * 1000;

async function runMaintenanceTick(): Promise<void> {
  const now = new Date();
  const unpaidCutoff = new Date(now.getTime() - UNPAID_ORDER_TIMEOUT_MS);

  const expiredOrders = await prisma.$transaction(async (tx) => {
    const orders = await tx.order.findMany({
      where: {
        channel: "online",
        orderStatus: "pending",
        paymentStatus: "pending",
        paymentMethod: { in: ["stripe", "vietqr", "transfer", "bank"] },
        createdAt: { lt: unpaidCutoff },
      },
      include: { items: true },
    });

    for (const order of orders) {
      for (const item of order.items) {
        await tx.variant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        });

        const allocations: { batchId: string; quantity: number }[] = Array.isArray(item.batchAllocations)
          ? item.batchAllocations.filter(
              (allocation): allocation is { batchId: string; quantity: number } =>
                typeof allocation === "object" &&
                allocation !== null &&
                "batchId" in allocation &&
                "quantity" in allocation,
            )
          : [];
        for (const allocation of allocations) {
          await tx.batch.update({
            where: { id: String(allocation.batchId) },
            data: { remainingQty: { increment: Number(allocation.quantity) } },
          });
        }

        await tx.inventoryTransaction.create({
          data: {
            code: `TXTIMEOUT-${order.code}-${item.variantId}`,
            variantId: item.variantId,
            type: "in",
            qty: item.quantity,
            price: item.costPriceTotal.div(item.quantity),
            creatorId: "system",
          },
        });
      }

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "reserved" },
        data: { status: "released" },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          orderStatus: "cancelled",
          cancelledAt: now,
          cancellationReason: "Auto-cancelled due to payment timeout (15m)",
        },
      });
    }

    return { count: orders.length };
  });

  const [expiredReservations, expiredOtps] = await Promise.all([
    prisma.voucherReservation.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    prisma.otpCode.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
  ]);

  if (
    expiredOrders.count > 0 ||
    expiredReservations.count > 0 ||
    expiredOtps.count > 0
  ) {
    logger.info(
      {
        cancelledOrders: expiredOrders.count,
        deletedReservations: expiredReservations.count,
        deletedOtps: expiredOtps.count,
      },
      "🧹 [MaintenanceWorker] Cleanup completed",
    );
  }
}

async function startWorker(): Promise<void> {
  await initRuntime();

  const connection = getBullConnection();
  logger.info(
    { concurrency: WORKER_CONCURRENCY, host: connection.host, port: connection.port },
    "⚙️ Cosmetic Shop BullMQ Worker starting...",
  );

  // Đăng ký repeatable job mỗi 5 phút trên Redis (chạy đúng 1 lần dù scale nhiều worker)
  const maintenanceQueue = new Queue(QUEUE_NAMES.MAINTENANCE, { connection });
  await maintenanceQueue.upsertJobScheduler(
    "periodic-maintenance",
    { every: 5 * 60 * 1000 },
    { name: "cleanup-expired-records" },
  );

  const workers: Worker[] = [
    // 1. Audit Log Worker (ghi bất đồng bộ vào PostgreSQL qua Prisma)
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

    // 2. Email Worker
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

    // 3. Order Post-Process Worker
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

    // 4. Maintenance Worker (hủy đơn quá hạn 15p + dọn VoucherReservation & OtpCode hết hạn)
    new Worker(
      QUEUE_NAMES.MAINTENANCE,
      async () => {
        await runMaintenanceTick();
      },
      { connection, concurrency: 1 },
    ),
  ];

  for (const w of workers) {
    w.on("failed", (job, err) => {
      logger.error({ queue: w.name, jobId: job?.id, err }, "❌ Worker job failed");
    });
  }

  registerGracefulShutdown(async () => {
    await Promise.all([
      ...workers.map((w) => w.close()),
      maintenanceQueue.close(),
    ]);
    logger.info("BullMQ workers closed");
  });
}

startWorker().catch((err) => {
  logger.error({ err }, "❌ Worker failed to start");
  process.exit(1);
});
