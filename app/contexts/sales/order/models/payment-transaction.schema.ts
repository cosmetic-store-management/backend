
export interface PaymentTransactionDocument  {
  _id: any;
  id?: string;
  orderId: string;
  paymentMethod: string;
  providerTransactionId: string;
  amount: number;
  currency: string;
  type: "charge" | "refund";
  status: "pending" | "success" | "failed" | "refunded";
  metaData: any;
  createdAt: Date;
  updatedAt: Date;
}

export default {} as any;
