import { badRequest } from "../../../../shared/errors/httpErrors.js";

export type StockReservationStatus = "reserved" | "confirmed" | "released" | "expired";

export interface StockReservation {
  id: string;
  orderId: string;
  variantId: string;
  quantity: number;
  expiresAt: Date;
  status: StockReservationStatus;
}

/** Pure rules for the temporary stock hold created during checkout. */
export function createStockReservation(input: {
  id: string;
  orderId: string;
  variantId: string;
  quantity: number;
  expiresAt: Date;
  now?: Date;
}): StockReservation {
  const now = input.now ?? new Date();
  if (input.quantity <= 0) throw badRequest("Số lượng giữ tồn kho phải lớn hơn 0");
  if (input.expiresAt.getTime() <= now.getTime()) {
    throw badRequest("Thời hạn giữ tồn kho phải nằm trong tương lai");
  }
  return { ...input, status: "reserved" };
}

export function transitionStockReservation(
  reservation: StockReservation,
  to: Exclude<StockReservationStatus, "reserved">,
  now: Date = new Date(),
): StockReservation {
  if (reservation.status !== "reserved") {
    throw badRequest(`Reservation đã ở trạng thái ${reservation.status}`);
  }
  if (to === "confirmed" && reservation.expiresAt.getTime() <= now.getTime()) {
    throw badRequest("Reservation đã hết hạn");
  }
  return { ...reservation, status: to };
}

export function expireStockReservation(
  reservation: StockReservation,
  now: Date = new Date(),
): StockReservation {
  if (reservation.status !== "reserved") return reservation;
  if (reservation.expiresAt.getTime() > now.getTime()) return reservation;
  return { ...reservation, status: "expired" };
}
