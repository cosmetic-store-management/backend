
export interface IFlashSaleItem {
  productId: string;
  variantId: string;
  flashPrice: number;
  quantityLimit: number;
  soldQuantity: number;
}

export interface IFlashSale  {
  name: string;
  startTime: Date;
  endTime: Date;
  isActive: boolean;
  items: IFlashSaleItem[];
  createdAt: Date;
  updatedAt: Date;
}

export default {} as any;
