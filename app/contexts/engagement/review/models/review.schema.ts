
export interface IReview {
  userId: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  rating: number; // 1 to 5
  comment: string;
  images?: string[];
  videos?: string[];
  likes?: string[];
  dislikes?: string[];
  adminReply?: string;
  isVerifiedPurchase: boolean;
}

export type ReviewDocument = { _id: any; id?: string } & IReview;

export default {} as any;
