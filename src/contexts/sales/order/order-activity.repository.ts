import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";

@injectable()
export class OrderActivityRepository {
  async logActivity(data: any, session?: Prisma.TransactionClient) {
    const db = session && "orderActivity" in session ? session : prisma;
    const row = await db.orderActivity.create({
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
