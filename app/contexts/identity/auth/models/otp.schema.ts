
export interface IOtp {
  email: string;
  otpCode: string;
  isVerified: boolean;
  expiresAt: Date;
  attempts: number;
}

export type OtpDocument = { _id: any; id?: string } & IOtp;

export default {} as any;
