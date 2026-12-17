
export interface IProduct {
  name: string;
  slug: string;
  brandId: string;
  description: string;
  imageUrl: string;
  imageUrls: string[];
  categoryId: string; // PRIMARY category (breadcrumb, SEO)
  categoryIds: string[]; // SECONDARY categories (filter, cross-sell) — Magento/BigCommerce pattern
  isActive: boolean;
  averageRating: number;
  numReviews: number;
  soldCount: number;
  minPrice: number;
  maxPrice: number;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
}

export type ProductDocument = { _id: any; id?: string } & IProduct;

export default {} as any;
