export interface CalculateShippingFeeParams {
  toProvince: string;
  toDistrict: string;
  toWard: string;
  weightGrams: number;
  orderValue: number;
}

export interface ShippingFeeResult {
  provider: string;
  fee: number;
  estimatedDays: number;
}

export interface CreateShipmentParams {
  orderCode: string;
  receiverName: string;
  receiverPhone: string;
  address: string;
  codAmount: number;
  weightGrams: number;
}

export interface ShipmentResult {
  provider: string;
  trackingCode: string;
  estimatedDelivery?: Date;
  raw?: unknown;
}

export interface IShippingAdapter {
  readonly providerName: string;
  calculateFee(params: CalculateShippingFeeParams): Promise<ShippingFeeResult>;
  createShipment(params: CreateShipmentParams): Promise<ShipmentResult>;
}
