import { injectable, inject } from "tsyringe";
import { OrderActivityRepository } from "./order-activity.repository.js";

@injectable()
export class OrderActivityService {
  constructor(
    @inject(OrderActivityRepository) private readonly activityRepo: OrderActivityRepository
  ) {}

  logOrderActivity = async (
    orderId: string | string,
    action: string,
    data: {
      statusFrom?: string;
      statusTo?: string;
      note?: string;
      operatorId?: string | string;
      operatorName?: string;
    },
    session?: any,
  ) => {
    const activityData = {
      orderId: typeof orderId === "string" ? String(orderId) : orderId,
      action,
      statusFrom: data.statusFrom,
      statusTo: data.statusTo,
      note: data.note,
      operatorId: data.operatorId
        ? typeof data.operatorId === "string"
          ? String(data.operatorId)
          : data.operatorId
        : undefined,
      operatorName: data.operatorName,
    };

    return this.activityRepo.logActivity(activityData, session);
  };

  getOrderActivities = async (orderId: string | string) => {
    return this.activityRepo.getOrderActivities(orderId);
  };
}
