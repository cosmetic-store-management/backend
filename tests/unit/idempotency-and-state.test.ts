import { describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import {
  idempotencyMiddleware,
  clearIdempotencyCache,
} from "../../app/middlewares/idempotency.middleware.js";
import {
  assertOrderStatusTransition,
  canTransitionOrderStatus,
} from "../../app/contexts/sales/order/domain/order-state-machine.js";
import {
  assertPaymentStatusTransition,
  canTransitionPaymentStatus,
} from "../../app/contexts/sales/order/payment/domain/payment-state-machine.js";

describe("Idempotency Middleware", () => {
  beforeEach(() => {
    clearIdempotencyCache();
  });

  it("should replay cached response when same Idempotency-Key is sent twice", async () => {
    const app = express();
    app.use(express.json());
    let executionCount = 0;

    app.post("/test-checkout", idempotencyMiddleware(), (_req, res) => {
      executionCount += 1;
      res.status(201).json({ success: true, orderNumber: executionCount });
    });

    const key = "idem-test-001";
    const first = await request(app)
      .post("/test-checkout")
      .set("Idempotency-Key", key)
      .send({});

    const second = await request(app)
      .post("/test-checkout")
      .set("Idempotency-Key", key)
      .send({});

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers["x-idempotent-replayed"]).toBe("true");
    expect(second.body.orderNumber).toBe(1);
    expect(executionCount).toBe(1);
  });

  it("should reject missing Idempotency-Key when required=true", async () => {
    const app = express();
    app.post("/strict", idempotencyMiddleware({ required: true }), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const res = await request(app).post("/strict");
    expect(res.status).toBe(400);
  });
});

describe("GoF OrderStateMachine", () => {
  it("allows valid transitions", () => {
    expect(canTransitionOrderStatus("pending", "processing")).toBe(true);
    expect(canTransitionOrderStatus("processing", "shipping")).toBe(true);
    expect(canTransitionOrderStatus("shipping", "completed")).toBe(true);
    expect(canTransitionOrderStatus("shipping", "delivery_failed")).toBe(true);
    expect(canTransitionOrderStatus("delivery_failed", "shipping")).toBe(true);
    expect(canTransitionOrderStatus("delivery_failed", "cancelled")).toBe(true);
    expect(canTransitionOrderStatus("completed", "return_pending")).toBe(true);
  });

  it("blocks invalid transitions and throws badRequest", () => {
    expect(canTransitionOrderStatus("cancelled", "completed")).toBe(false);
    expect(canTransitionOrderStatus("returned", "processing")).toBe(false);
    expect(canTransitionOrderStatus("delivery_failed", "completed")).toBe(false);
    expect(() => assertOrderStatusTransition("cancelled", "completed")).toThrow();
  });
});

describe("PaymentStateMachine", () => {
  it("allows payment and refund lifecycle transitions", () => {
    expect(canTransitionPaymentStatus("pending", "paid")).toBe(true);
    expect(canTransitionPaymentStatus("paid", "refund_pending")).toBe(true);
    expect(canTransitionPaymentStatus("refund_pending", "refunded")).toBe(true);
  });

  it("rejects a second charge after a payment has failed", () => {
    expect(canTransitionPaymentStatus("failed", "paid")).toBe(false);
    expect(() => assertPaymentStatusTransition("refunded", "paid")).toThrow();
  });
});
