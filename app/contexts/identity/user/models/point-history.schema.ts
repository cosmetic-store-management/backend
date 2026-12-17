
export interface IPointHistory {
  userId: string;
  pointsChanged: number; // positive or negative
  reason: string;
  performedBy: string; // User ID (staff/manager) who did this
}

export type PointHistoryDocument = { _id: any; id?: string } & IPointHistory;

export default {} as any;
