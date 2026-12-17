
export interface IBatch {
  variantId: string;
  goodsReceiptId: string | null;
  batchCode?: string;
  manufactureDate?: Date;
  expiryDate?: Date;
  importPrice: number;
  originalQty: number;
  remainingQty: number;
  createdAt: Date;
}

export type BatchDocument = { _id: any; id?: string } & IBatch;

export default {} as any;
