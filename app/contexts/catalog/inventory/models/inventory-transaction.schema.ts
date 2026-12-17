
export interface IInventoryTransaction {
  code: string;
  productId: string;
  variantId: string;
  type: "in" | "out" | "adjustment";
  qty: number;
  price?: number;
  creatorId: string;
  date: Date;
}

export type InventoryTransactionDocument = { _id: any; id?: string } & IInventoryTransaction;

export default {} as any;
