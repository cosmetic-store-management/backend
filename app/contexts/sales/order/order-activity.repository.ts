import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

@injectable()
export class OrderActivityRepository {
  async logActivity(data: any, _session?: any) {
    const row = await prisma.orderActivity.create({
      data: {
        orderId: String(data.orderId),
        actorName: data.actorName || data.operatorName || "System",
        action: String(data.action || data.type || "update"),
        detail: String(data.detail || data.description || data.note || ""),
      },
    });
    return [{ ...row, _id: row.id }];
  }

  async getOrderActivities(orderId: string | { toString(): string }) {
    const rows = await prisma.orderActivity.findMany({
      where: { orderId: String(orderId) },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...r, _id: r.id }));
  }
}
