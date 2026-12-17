
export interface ISetting {
  key: string;
  value: any;
  description: string;
}

export type SettingDocument = { _id: any; id?: string } & ISetting;

export default {} as any;
