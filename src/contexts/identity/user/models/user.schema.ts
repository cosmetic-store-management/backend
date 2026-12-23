
export type UserRole = "owner" | "manager" | "staff" | "customer";

export const PERMISSIONS = [
  "orders.view",
  "orders.manage", // Đơn hàng & Đóng gói
  "pos.access", // Bán hàng tại quầy (POS)
  "products.view",
  "products.manage", // Sản phẩm & Tồn kho
  "customers.view",
  "customers.manage", // CRM Khách hàng
  "vouchers.view",
  "vouchers.manage", // Marketing (Mã giảm giá, Banner)
  "reports.view", // Báo cáo & Thống kê
  "reviews.manage", // Đánh giá sản phẩm
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface IAddress {
  _id?: string;
  province: string;
  district: string;
  ward: string;
  street: string;
  isDefault: boolean;
}

export interface IOAuthProvider {
  provider: "google" | "facebook";
  providerId: string;
}

export interface IUser {
  name: string;
  email?: string;
  phone?: string;
  password?: string;
  providers: IOAuthProvider[];
  addresses: IAddress[];
  role: UserRole;
  isActive: boolean;
  points: number;
  permissions: Permission[];
  internalNotes?: string;
  resetToken?: string;
  resetTokenExpiry?: Date;
  refreshTokens?: string[];
  dob?: Date;
  gender?: "male" | "female" | "other";
  citizenId?: string;
  startDate?: Date;
  bankInfo?: {
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
  };
  emergencyContact?: {
    name?: string;
    phone?: string;
    relationship?: string;
  };
  homeAddress?: string;
  employeeId?: string;
  status?: "working" | "probation" | "suspended" | "resigned";
  contractType?: "fulltime" | "parttime" | "probationary" | "internship";
  workingShift?: "morning" | "afternoon" | "night" | "full";
  salaryInfo?: {
    baseSalary: number;
    allowance: number;
    commissionRate: number;
  };
  favorites?: string[];
  recentlyViewed?: string[];
  savedVouchers?: string[];
  avatar?: string;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: string;
}

export type UserDocument = { _id: any; id?: string } & IUser;

export default {} as any;
