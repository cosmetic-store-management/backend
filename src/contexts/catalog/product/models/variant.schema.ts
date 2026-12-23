
export interface IVariant {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  price: number;
  discountPrice: number | null;
  stock: number;
  minStock: number;
  imageUrl: string;
  attributes: Array<{ name: string; value: string }>;
  isActive: boolean;
}

export type VariantDocument = { _id: any; id?: string } & IVariant;

export default {} as any;
