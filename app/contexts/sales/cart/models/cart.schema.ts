
export interface ICartItem {
  variantId: string;
  quantity: number;
}

export interface ICart {
  userId: string;
  items: ICartItem[];
}

export type CartDocument = { _id: any; id?: string } & ICart;

export default {} as any;
