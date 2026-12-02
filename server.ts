import "reflect-metadata";
import "dotenv/config";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── [0] Validate env ──────────────────────────────────────────────────────────
import { validateEnv } from "./app/config/env.js";
validateEnv();

import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoSanitize from "express-mongo-sanitize";
import morgan from "morgan";
import compression from "compression";
import { globalLimiter } from "./app/middlewares/rateLimit.middleware.js";

import connectDB from "./app/config/db.js";
import { connectPostgres, disconnectPostgres } from "./app/shared/database/prisma.js";
import { disconnectRedis } from "./app/shared/redis/redis.client.js";
import { prometheusMiddleware, metricsHandler } from "./app/shared/metrics/prometheus.js";
import healthRouter from "./app/config/health.js";
import authRoutes from "./app/contexts/identity/auth/auth.route.js";
import userRoutes from "./app/contexts/identity/user/user.route.js";
import productRoutes from "./app/contexts/catalog/product/product.route.js";
import categoryRoutes from "./app/contexts/catalog/category/category.route.js";
import orderRoutes from "./app/contexts/sales/order/order.route.js";
import brandRoutes from "./app/contexts/catalog/brand/brand.route.js";
import inventoryRoutes from "./app/contexts/catalog/inventory/inventory.route.js";
import reportRoutes from "./app/contexts/shared/report/report.route.js";
import auditLogRoutes from "./app/contexts/identity/audit-log/audit-log.route.js";
import settingRoutes from "./app/contexts/shared/setting/setting.route.js";
import uploadRoutes from "./app/contexts/shared/upload/upload.route.js";
import voucherRoutes from "./app/contexts/sales/voucher/voucher.route.js";
import reviewRoutes from "./app/contexts/engagement/review/review.route.js";

import cartRoutes from "./app/contexts/sales/cart/cart.route.js";
import flashSaleRoutes from "./app/contexts/engagement/marketing/flash-sale.route.js";
import checkoutRoutes from "./app/contexts/sales/order/checkout/checkout.route.js";
import paymentRoutes from "./app/contexts/sales/order/payment/payment.route.js";
import shippingRoutes from "./app/contexts/sales/order/shipping/shipping.route.js";
import transactionRoutes from "./app/contexts/sales/order/transaction/transaction.route.js";
import returnRoutes from "./app/contexts/sales/order/return/return.route.js";
import { errorHandler } from "./app/middlewares/errorHandler.middleware.js";
import passport from "./app/shared/config/passport.js";

const app = express();
const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || "development";
const isDev = NODE_ENV === "development";

app.use(passport.initialize());

// Trust 1 hop proxy (API Gateway) để rate limit dùng IP thật từ X-Forwarded-For
app.set("trust proxy", 1);

if (process.env.NODE_ENV !== "test") {
  if (process.env.DATABASE_URL) {
    await connectPostgres();
  }
  if (process.env.MONGODB_URI) {
    await connectDB(process.env.MONGODB_URI);
  }
}

// ── [1] Logging ───────────────────────────────────────────────────────────────
if (isDev) {
  app.use(morgan("dev"));
} else {
  // Production: structured JSON for log aggregators (Datadog, CloudWatch, etc.)
  app.use(
    morgan((tokens, req, res) => {
      return JSON.stringify({
        ts: tokens.date(req, res, "iso"),
        method: tokens.method(req, res),
        url: tokens.url(req, res),
        status: Number(tokens.status(req, res)),
        ms: Number(tokens["response-time"](req, res)),
        bytes: Number(tokens.res(req, res, "content-length") ?? 0),
        ip: tokens["remote-addr"](req, res),
      });
    }),
  );
}

// ── [2] Security Headers ──────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  }),
);

import { container } from "tsyringe";
import { PaymentController } from "./app/contexts/sales/order/payment/payment.controller.js";

// ── [3] Stripe Webhook ──────────────────────────────
const paymentController = container.resolve(PaymentController);
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  paymentController.stripeWebhook.bind(paymentController),
);

// ── [4] Global Rate Limiter ──────────────────────────────────────
app.use(globalLimiter);
// Body Parser
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

app.use(compression());
app.use(prometheusMiddleware);
app.get("/metrics", metricsHandler);

// ── [5] NoSQL Injection Protection ───────────────────────────────────────────

app.use((req, _res, next) => {
  (["body", "params"] as const).forEach((key) => {
    if (req[key]) req[key] = mongoSanitize.sanitize(req[key]);
  });
  next();
});

// ── [7] Routes ────────────────────────────────────────────────────────────────

app.get("/", (_req, res) => {
  res.json({ success: true, message: "Backend is running", env: NODE_ENV });
});

app.use("/api/health", healthRouter);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/brands", brandRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/audit-logs", auditLogRoutes);
app.use("/api/settings", settingRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/vouchers", voucherRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/flash-sales", flashSaleRoutes);
app.use("/api/cart", cartRoutes);

app.use("/api/checkout", checkoutRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/shipping", shippingRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/returns", returnRoutes);

// ── [8] 404 Handler ───────────────────────────────────────────────────────────
app.use((req, res) => {
  res
    .status(404)
    .json({
      success: false,
      message: `Route ${req.method} ${req.originalUrl} không tồn tại`,
    });
});

// ── [9] Global Error Handler ──────────────────────────────────────────────────
app.use(errorHandler);

import { startOrderCron } from "./app/contexts/sales/order/order.cron.js";
import "./app/contexts/sales/cart/cart.cron.js";
import { startAuditLogArchiverCron } from "./app/contexts/identity/audit-log/audit-log.cron.js";
import { logger } from "./app/shared/logger/index.js";

if (process.env.NODE_ENV !== "test") {
  const server = app.listen(PORT, () => {
    logger.info(`🚀 Server running at http://localhost:${PORT} [${NODE_ENV}]`);
  });

  // Start cron jobs
  startOrderCron();
  startAuditLogArchiverCron();

  // ── [11] Graceful Shutdown ────────────────────────────────────────────────────
  const gracefulShutdown = (signal: string): void => {
    logger.info(`\n${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      logger.info("HTTP server closed");
      try {
        await disconnectRedis();
        await disconnectPostgres();
        const mongoose = (await import("mongoose")).default;
        if (mongoose.connection.readyState !== 0) {
          await mongoose.connection.close();
          logger.info("MongoDB connection closed");
        }
      } catch (err) {
        logger.error({ err: err }, "Error closing database connections:");
      }
      process.exit(0);
    });
    setTimeout(() => {
      logger.error("Forced shutdown after 10s");
      process.exit(1);
    }, 10000);
  };

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

export { app };

// ── [12] Process Error Handlers ───────────────────────────────────────────────
process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "❌ Unhandled Promise Rejection:");
});
process.on("uncaughtException", (err) => {
  logger.error({ err: err }, "❌ Uncaught Exception:");
  process.exit(1);
});
