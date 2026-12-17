
export interface ISupplier {
  name: string;
  phone: string;
  email: string;
  address: string;
  taxCode?: string;
  contactPerson?: string;
  contactPhone?: string;
  contactEmail?: string;
  contactPosition?: string;
  isActive: boolean;
  notes?: string;
}

export type SupplierDocument = { _id: any; id?: string } & ISupplier;

export default {} as any;
