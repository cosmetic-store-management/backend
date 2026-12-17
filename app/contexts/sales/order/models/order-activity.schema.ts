
export interface IOrderActivity {
  orderId: string;
  action: string;             // e.g. "placed", "status_changed", "payment_received", "shipped", "delivered", "returned", "cancelled", "note_added"
  statusFrom?: string;
  statusTo?: string;
  note?: string;              // e.g. "Refunded 7.044.000 đ. Reason: Defective item"
  operatorId?: string;
  operatorName: string;       // "Admin", "Staff A", "Customer", "System"
  createdAt: Date;
}

export type OrderActivityDocument = { _id: any; id?: string } & IOrderActivity;

export default {} as any;
