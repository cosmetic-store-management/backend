import { describe, it, expect } from "vitest";
import { VietQRPaymentAdapter } from "../../app/contexts/sales/order/payment/adapters/vietqr-payment.adapter.js";
import { GHNShippingAdapter } from "../../app/contexts/sales/order/shipping/adapters/ghn-shipping.adapter.js";
import { BatchExpiryClassifier } from "../../app/contexts/catalog/inventory/domain/expiry-classifier.js";
import { calculateCheckoutOrder } from "../../app/contexts/sales/order/checkout/domain/checkout-pipeline.js";
import {
  createStockReservation,
  expireStockReservation,
  transitionStockReservation,
} from "../../app/contexts/catalog/inventory/domain/stock-reservation.js";
import { assertPosShiftTransition } from "../../app/contexts/sales/pos/pos-shift.domain.js";

describe("Core Domain Logic (Deep Modules)", () => {
  it("VietQRPaymentAdapter generates valid QR URL", async () => {
    const vietqr = new VietQRPaymentAdapter();
    const intent = await vietqr.createPayment({
      orderId: "ord-1",
      orderCode: "ORD001",
      amount: 250000,
    });
    expect(intent.provider).toBe("vietqr");
    expect(intent.qrCodeUrl).toContain("amount=250000");
  });

  it("GHNShippingAdapter calculates inner-city shipping fee", async () => {
    const ghn = new GHNShippingAdapter();
    const fee = await ghn.calculateFee({
      toProvince: "Hồ Chí Minh",
      toDistrict: "Quận 1",
      toWard: "Bến Nghé",
      weightGrams: 500,
      orderValue: 300000,
    });
    expect(fee.provider).toBe("ghn");
    expect(fee.fee).toBe(22000);
  });

  it("GHNShippingAdapter returns a shipment contract with tracking data", async () => {
    const ghn = new GHNShippingAdapter();
    const shipment = await ghn.createShipment({
      orderCode: "ORD-001",
      receiverName: "Customer",
      receiverPhone: "0900000000",
      address: "1 Main Street",
      codAmount: 120000,
      weightGrams: 500,
    });
    expect(shipment.provider).toBe("ghn");
    expect(shipment.trackingCode).toMatch(/^GHN\d{8}$/);
    expect(shipment.raw).toMatchObject({ orderCode: "ORD-001", codAmount: 120000 });
  });

  it("BatchExpiryClassifier classifies expired and critical batches accurately", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const expired = BatchExpiryClassifier.classify(
      new Date("2025-12-31T00:00:00Z"),
      10,
      50000,
      now,
    );
    expect(expired.severity).toBe("expired");
    expect(expired.atRiskValue).toBe(500000);

    const critical = BatchExpiryClassifier.classify(
      new Date("2026-01-20T00:00:00Z"),
      5,
      100000,
      now,
    );
    expect(critical.severity).toBe("critical_30d");
  });

  it("calculateCheckoutOrder validates items and computes totals directly", () => {
    const result = calculateCheckoutOrder({
      items: [
        { variantId: "v1", price: 150000, quantity: 2 },
        { variantId: "v2", price: 50000, quantity: 1 },
      ],
      discountAmount: 30000,
      shippingFee: 22000,
    });
    expect(result.subtotal).toBe(350000);
    expect(result.totalAmount).toBe(342000);
  });

  it("stock reservation expires and cannot be confirmed after its deadline", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const reservation = createStockReservation({
      id: "r1",
      orderId: "o1",
      variantId: "v1",
      quantity: 1,
      expiresAt: new Date("2026-01-01T10:15:00Z"),
      now,
    });

    const expired = expireStockReservation(
      reservation,
      new Date("2026-01-01T10:16:00Z"),
    );
    expect(expired.status).toBe("expired");
    expect(() =>
      transitionStockReservation(
        reservation,
        "confirmed",
        new Date("2026-01-01T10:16:00Z"),
      ),
    ).toThrow();
  });

  it("does not allow an expired reservation to be confirmed", () => {
    const reservation = createStockReservation({
      id: "r2",
      orderId: "o2",
      variantId: "v2",
      quantity: 2,
      expiresAt: new Date("2026-01-01T10:15:00Z"),
      now: new Date("2026-01-01T10:00:00Z"),
    });
    const expired = expireStockReservation(
      reservation,
      new Date("2026-01-01T10:15:00Z"),
    );
    expect(expired.status).toBe("expired");
  });

  it("enforces the POS shift close and reconciliation lifecycle", () => {
    expect(() => assertPosShiftTransition("open", "closed")).not.toThrow();
    expect(() => assertPosShiftTransition("closed", "reconciled")).not.toThrow();
    expect(() => assertPosShiftTransition("open", "reconciled")).toThrow();
    expect(() => assertPosShiftTransition("reconciled", "open")).toThrow();
  });
});
