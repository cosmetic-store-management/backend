
export interface IGoodsReceiptItem {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  quantity: number;
  importPrice: number;
}

export interface IGoodsReceipt {
  code: string;
  supplierId: string;
  items: IGoodsReceiptItem[];
  totalAmount: number;
  creatorId: string;
}

export type GoodsReceiptDocument = { _id: any; id?: string } & IGoodsReceipt;

export default {} as any;
