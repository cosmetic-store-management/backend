import { badRequest } from "../../../../../shared/errors/httpErrors.js";
import type { PaymentStatus } from "../../models/order.schema.js";

const ALLOWED_PAYMENT_TRANSITIONS = {
  pending: ["paid", "failed", "refund_pending"],
  paid: ["refund_pending", "partially_refunded", "refunded"],
  partially_refunded: ["refund_pending", "refunded"],
  failed: [],
  refund_pending: ["refunded", "failed"],
  refunded: [],
} as const satisfies Record<PaymentStatus, readonly PaymentStatus[]>;

export function canTransitionPaymentStatus(
  from: PaymentStatus,
  to: PaymentStatus,
): boolean {
  const allowed: readonly PaymentStatus[] = ALLOWED_PAYMENT_TRANSITIONS[from];
  return allowed.includes(to);
}

export function assertPaymentStatusTransition(
  from: PaymentStatus,
  to: PaymentStatus,
): void {
  if (from === to) return;
  if (!canTransitionPaymentStatus(from, to)) {
    throw badRequest(
      `Không thể chuyển trạng thái thanh toán từ "${from}" sang "${to}"`,
    );
  }
}

export function getAllowedNextPaymentStatuses(
  current: PaymentStatus,
): readonly PaymentStatus[] {
  return ALLOWED_PAYMENT_TRANSITIONS[current];
}
