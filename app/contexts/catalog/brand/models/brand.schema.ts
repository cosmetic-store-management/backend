
export interface IBrand {
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  country: string;
  isActive: boolean;
  website?: string;
  contactPhone?: string;
  contactEmail?: string;
  supplierName?: string;
  minimumOrderValue?: number;
  leadTimeDays?: number;
  supplierId?: string | string | null;
}

export type BrandDocument = { _id: any; id?: string } & IBrand;

export default {} as any;
