
export type OrderStatus =
  | "pending"
  | "processing"
  | "shipping"
  | "delivery_failed"
  | "completed"
  | "cancelled"
  | "return_pending"
  | "returned";
export type PaymentMethod =
  | "cod"
  | "stripe"
  | "cash"
  | "pos_card"
  | "transfer"
  | "bank";
export type PaymentStatus =
  | "pending"
  | "paid"
  | "partially_refunded"
  | "failed"
  | "refund_pending"
  | "refunded";

export interface IOrderItem {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  imageUrl: string;
  price: number;
  quantity: number;
  lineTotal: number;
  costPriceTotal: number;
}

export interface IOrder {
  code: string;
  userId: string | null;
  receiverName: string;
  phone: string;
  province: string;
  district: string;
  ward: string;
  street: string;
  orderStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  subtotal: number;
  shippingFee: number;
  voucherCode: string;
  discountAmount: number;
  totalAmount: number;
  note: string;
  channel: "pos" | "online";
  creatorId: string | null;
  paymentStatus: PaymentStatus;
  idempotencyKey?: string;
  transactionId?: string;
  earnedPoints?: number;
  usedPoints?: number;
  tierDiscountAmount: number;
  completedAt?: Date;
  cancellationReason?: string;
  cancelledAt?: Date;
  returnReason?: string;
  returnImages?: string[];
  returnRequestedAt?: Date;
  returnedAt?: Date;
  returnRejectReason?: string;
  receiptNumber?: string;
  totalCost: number;
  items: IOrderItem[];
  createdAt: Date;
  updatedAt: Date;
}

export type OrderDocument = { _id: any; id?: string } & IOrder;

export default {} as any;
