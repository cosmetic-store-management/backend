
export interface IStocktakeItem {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  systemQty: number;
  actualQty: number;
  variance: number;
}

export interface IStocktake {
  code: string;
  items: IStocktakeItem[];
  totalVarianceQty: number;
  totalAdjustmentValue: number;
  creatorId: string;
  notes?: string;
}

export type StocktakeDocument = { _id: any; id?: string } & IStocktake;

export default {} as any;
