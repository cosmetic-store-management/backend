import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import { container } from "tsyringe";

import { globalLimiter } from "../middlewares/rate-limit.middleware.js";
import { errorHandler } from "../middlewares/error-handler.middleware.js";
import passport from "../shared/config/passport.js";
import healthRouter from "../config/health.js";

import authRoutes from "../contexts/identity/auth/auth.route.js";
import userRoutes from "../contexts/identity/user/user.route.js";
import auditLogRoutes from "../contexts/identity/audit-log/audit-log.route.js";

import productRoutes from "../contexts/catalog/product/product.route.js";
import categoryRoutes from "../contexts/catalog/category/category.route.js";
import brandRoutes from "../contexts/catalog/brand/brand.route.js";
import inventoryRoutes from "../contexts/catalog/inventory/inventory.route.js";

import orderRoutes from "../contexts/sales/order/order.route.js";
import voucherRoutes from "../contexts/sales/voucher/voucher.route.js";
import cartRoutes from "../contexts/sales/cart/cart.route.js";
import checkoutRoutes from "../contexts/sales/order/checkout/checkout.route.js";
import paymentRoutes from "../contexts/sales/order/payment/payment.route.js";
import shippingRoutes from "../contexts/sales/order/shipping/shipping.route.js";
import transactionRoutes from "../contexts/sales/order/transaction/transaction.route.js";
import returnRoutes from "../contexts/sales/order/return/return.route.js";
import posShiftRoutes from "../contexts/sales/pos/pos-shift.route.js";
import { PaymentController } from "../contexts/sales/order/payment/payment.controller.js";

import reviewRoutes from "../contexts/engagement/review/review.route.js";
import flashSaleRoutes from "../contexts/engagement/marketing/flash-sale.route.js";

import reportRoutes from "../contexts/shared/report/report.route.js";
import settingRoutes from "../contexts/shared/setting/setting.route.js";
import uploadRoutes from "../contexts/shared/upload/upload.route.js";
import bootstrapRoutes from "../contexts/shared/bootstrap/bootstrap.route.js";

/**
 * Pha 3 của Bootstrap: Dựng Express App thuần bộ nhớ (không I/O, không listen).
 * Có thể gọi trực tiếp trong integration test mà không gây side-effect.
 */
export function createApp(): Express {
  const app = express();
  const nodeEnv = process.env.NODE_ENV || "development";
  const isDev = nodeEnv === "development";

  app.use(passport.initialize());

  // Trust 1 hop proxy (Nginx / API Gateway) để rate limit dùng IP thật từ X-Forwarded-For
  app.set("trust proxy", 1);

  // ── [1] Logging ─────────────────────────────────────────────────────────────
  if (isDev) {
    app.use(morgan("dev"));
  } else if (nodeEnv !== "test") {
    app.use(
      morgan((tokens, req, res) =>
        JSON.stringify({
          ts: tokens.date(req, res, "iso"),
          method: tokens.method(req, res),
          url: tokens.url(req, res),
          status: Number(tokens.status(req, res)),
          ms: Number(tokens["response-time"](req, res)),
          bytes: Number(tokens.res(req, res, "content-length") ?? 0),
          ip: tokens["remote-addr"](req, res),
        }),
      ),
    );
  }

  // ── [2] Security Headers & CORS ─────────────────────────────────────────────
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

  // ── [3] Stripe Webhook (phải đặt trước express.json để giữ raw body) ────────
  const paymentController = container.resolve(PaymentController);
  app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json" }),
    paymentController.stripeWebhook.bind(paymentController),
  );

  // ── [4] Rate Limit, Body Parser & Compression ───────────────────────────────
  app.use(globalLimiter);
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));
  app.use(compression());

  // ── [5] Routes ──────────────────────────────────────────────────────────────
  app.get("/", (_req, res) => {
    res.json({ success: true, message: "Backend is running", env: nodeEnv });
  });

  app.use("/api/health", healthRouter);
  app.use("/api/bootstrap", bootstrapRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/audit-logs", auditLogRoutes);

  app.use("/api/products", productRoutes);
  app.use("/api/categories", categoryRoutes);
  app.use("/api/brands", brandRoutes);
  app.use("/api/inventory", inventoryRoutes);

  app.use("/api/orders", orderRoutes);
  app.use("/api/vouchers", voucherRoutes);
  app.use("/api/cart", cartRoutes);
  app.use("/api/checkout", checkoutRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/shipping", shippingRoutes);
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/returns", returnRoutes);

  app.use("/api/reviews", reviewRoutes);
  app.use("/api/flash-sales", flashSaleRoutes);
  app.use("/api/pos-shifts", posShiftRoutes);

  app.use("/api/reports", reportRoutes);
  app.use("/api/settings", settingRoutes);
  app.use("/api/upload", uploadRoutes);

  // ── [6] 404 & Global Error Handler ──────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      message: `Route ${req.method} ${req.originalUrl} không tồn tại`,
    });
  });

  app.use(errorHandler);

  return app;
}
