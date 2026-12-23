
export interface IVoucher {
  code: string;
  discountType: "percent" | "fixed" | "freeship";
  discountValue: number;
  minOrderValue: number;
  maxDiscount?: number;
  startDate: Date;
  endDate: Date;
  usageLimit: number;
  usedCount: number;
  isActive: boolean;
  ttlMinutes: number;
  overbookingLimit: number;
  usedBy: string[];
  channelRule?: "online-only" | "offline-only" | "all";
}

export type VoucherDocument = { _id: any; id?: string } & IVoucher;

export default {} as any;
