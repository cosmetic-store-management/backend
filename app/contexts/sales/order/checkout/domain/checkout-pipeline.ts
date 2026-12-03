import { badRequest } from "../../../../../shared/errors/httpErrors.js";

export interface CheckoutCalculationInput {
  items: { variantId: string; price: number; quantity: number }[];
  discountAmount: number;
  shippingFee: number;
}

export interface CheckoutCalculationResult {
  subtotal: number;
  totalAmount: number;
}

/**
 * Deep Module (1 file = 1 business):
 * Validate và tính tổng tiền đơn hàng trực tiếp, không qua tầng Pipeline/Step thừa.
 */
export function calculateCheckoutOrder(
  input: CheckoutCalculationInput,
): CheckoutCalculationResult {
  if (!input.items || input.items.length === 0) {
    throw badRequest("Giỏ hàng trống, không thể thanh toán");
  }

  let subtotal = 0;
  for (const item of input.items) {
    if (item.quantity <= 0 || item.price < 0) {
      throw badRequest(`Dữ liệu sản phẩm không hợp lệ (${item.variantId})`);
    }
    subtotal += item.price * item.quantity;
  }

  const totalAmount = Math.max(
    0,
    subtotal - Math.max(0, input.discountAmount) + Math.max(0, input.shippingFee),
  );

  return { subtotal, totalAmount };
}
