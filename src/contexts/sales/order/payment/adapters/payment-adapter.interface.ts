export interface CreatePaymentIntentParams {
  orderId: string;
  orderCode: string;
  amount: number;
  currency?: string;
  description?: string;
}

export interface PaymentIntentResult {
  provider: string;
  providerTransactionId: string;
  paymentUrl?: string;
  qrCodeUrl?: string;
  clientSecret?: string;
  raw?: unknown;
}

export interface RefundPaymentParams {
  providerTransactionId: string;
  amount: number;
  reason?: string;
}

export interface RefundPaymentResult {
  provider: string;
  refundId: string;
  status: "succeeded" | "pending" | "failed";
  raw?: unknown;
}

export interface IPaymentAdapter {
  readonly providerName: string;
  createPayment(params: CreatePaymentIntentParams): Promise<PaymentIntentResult>;
  refundPayment(params: RefundPaymentParams): Promise<RefundPaymentResult>;
}
