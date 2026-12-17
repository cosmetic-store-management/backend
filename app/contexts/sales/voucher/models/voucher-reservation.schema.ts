
export interface IVoucherReservation {
  voucherId: string;
  userId: string;
  expiresAt?: Date;
}

export type VoucherReservationDocument = { _id: any; id?: string } & IVoucherReservation;

export default {} as any;
