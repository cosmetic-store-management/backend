
export interface ICategory {
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  iconUrl: string;
  bannerUrl: string;
  parentId: string | null;
  isActive: boolean;
  sortOrder: number;
}

export type CategoryDocument = { _id: any; id?: string } & ICategory;

export default {} as any;
