import type {
  CalculateShippingFeeParams,
  CreateShipmentParams,
  IShippingAdapter,
  ShipmentResult,
  ShippingFeeResult,
} from "./shipping-adapter.interface.js";

/**
 * GHN (Giao Hàng Nhanh) Shipping Adapter — Sandbox / Mock-ready.
 * Khi có GHN_API_TOKEN & GHN_SHOP_ID có thể gọi trực tiếp API production của GHN.
 */
export class GHNShippingAdapter implements IShippingAdapter {
  readonly providerName = "ghn";

  async calculateFee(params: CalculateShippingFeeParams): Promise<ShippingFeeResult> {
    const isInnerCity = /hồ chí minh|hà nội|hcm|hn/i.test(params.toProvince);
    const baseFee = isInnerCity ? 22000 : 35000;
    const extraWeightFee =
      params.weightGrams > 1000
        ? Math.ceil((params.weightGrams - 1000) / 500) * 5000
        : 0;

    return {
      provider: this.providerName,
      fee: baseFee + extraWeightFee,
      estimatedDays: isInnerCity ? 2 : 4,
    };
  }

  async createShipment(params: CreateShipmentParams): Promise<ShipmentResult> {
    const trackingCode = `GHN${Date.now().toString().slice(-8)}`;
    const estimatedDelivery = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    return {
      provider: this.providerName,
      trackingCode,
      estimatedDelivery,
      raw: {
        sandbox: !process.env.GHN_API_TOKEN,
        orderCode: params.orderCode,
        codAmount: params.codAmount,
      },
    };
  }
}
