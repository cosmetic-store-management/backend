import type {
  CreatePaymentIntentParams,
  IPaymentAdapter,
  PaymentIntentResult,
  RefundPaymentParams,
  RefundPaymentResult,
} from "./payment-adapter.interface.js";

/**
 * VietQR Payment Adapter (hỗ trợ tạo mã QR thanh toán chuyển khoản nội địa VN).
 * Dùng biến môi trường VIETQR_BANK_ID, VIETQR_ACCOUNT_NO, VIETQR_ACCOUNT_NAME.
 */
export class VietQRPaymentAdapter implements IPaymentAdapter {
  readonly providerName = "vietqr";

  async createPayment(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    const bankId = process.env.VIETQR_BANK_ID || "MB";
    const accountNo = process.env.VIETQR_ACCOUNT_NO || "0000000000";
    const accountName = encodeURIComponent(
      process.env.VIETQR_ACCOUNT_NAME || "COSMETIC SHOP",
    );
    const addInfo = encodeURIComponent(
      params.description || `Thanh toan don ${params.orderCode}`,
    );

    const qrCodeUrl = `https://img.vietqr.io/image/${bankId}-${accountNo}-compact2.png?amount=${Math.round(
      params.amount,
    )}&addInfo=${addInfo}&accountName=${accountName}`;

    return {
      provider: this.providerName,
      providerTransactionId: `VQR-${params.orderCode}-${Date.now()}`,
      qrCodeUrl,
      raw: { bankId, accountNo, amount: params.amount, orderCode: params.orderCode },
    };
  }

  async refundPayment(params: RefundPaymentParams): Promise<RefundPaymentResult> {
    // Chuyển khoản nội địa thường hoàn thủ công / qua batch bank transfer
    return {
      provider: this.providerName,
      refundId: `VQR-REF-${Date.now()}`,
      status: "pending",
      raw: {
        originalTransactionId: params.providerTransactionId,
        amount: params.amount,
        reason: params.reason,
      },
    };
  }
}
