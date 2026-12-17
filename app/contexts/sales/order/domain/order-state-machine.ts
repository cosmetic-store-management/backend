import { badRequest } from "../../../../shared/errors/httpErrors.js";
import type { OrderStatus } from "../models/order.schema.js";

/**
 * GoF State Pattern — Explicit Order State Transition Table.
 * Pure domain logic: O(1) lookup, strict TypeScript (0 `any`), zero DB/HTTP coupling.
 */
const ALLOWED_ORDER_TRANSITIONS = {
  pending: ["processing", "cancelled"],
  processing: ["shipping", "completed", "cancelled"],
  shipping: ["completed", "delivery_failed", "cancelled"],
  delivery_failed: ["shipping", "cancelled"],
  completed: ["return_pending", "returned"],
  return_pending: ["returned", "completed"],
  cancelled: [],
  returned: [],
} as const satisfies Record<OrderStatus, readonly OrderStatus[]>;

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  const allowed: readonly OrderStatus[] = ALLOWED_ORDER_TRANSITIONS[from];
  return allowed.includes(to);
}

export function assertOrderStatusTransition(
  from: OrderStatus,
  to: OrderStatus,
): void {
  if (from === to) return;
  if (!canTransitionOrderStatus(from, to)) {
    throw badRequest(
      `Không thể chuyển trạng thái đơn hàng từ "${from}" sang "${to}"`,
    );
  }
}

export function getAllowedNextOrderStatuses(
  current: OrderStatus,
): readonly OrderStatus[] {
  return ALLOWED_ORDER_TRANSITIONS[current];
}
