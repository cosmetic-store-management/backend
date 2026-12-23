export type ReturnItemCondition = "resellable" | "damaged";

export interface ReturnItemDraft {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
  refundAmount: number;
  condition: ReturnItemCondition;
  batchId?: string | null;
}
