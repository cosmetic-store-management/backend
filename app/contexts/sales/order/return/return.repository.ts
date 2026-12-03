import { injectable } from "tsyringe";
import { prisma } from "../../../../shared/database/prisma.js";
import type { ReturnStatus } from "@prisma/client";

@injectable()
export class ReturnRepository {
  create(data: any) {
    return prisma.returnRequest.create({
      data: {
        code: data.code,
        orderId: String(data.orderId),
        userId: data.userId ? String(data.userId) : null,
        branchId: data.branchId ? String(data.branchId) : null,
        channel: data.channel || "online",
        status: data.status || "pending",
        reason: data.reason,
        images: data.images || [],
        totalRefundAmount: data.totalRefundAmount,
        refundMethod: data.refundMethod || "transfer",
        items: {
          create: (data.items || []).map((item: any) => ({
            variantId: String(item.variantId),
            batchId: item.batchId ? String(item.batchId) : null,
            productName: item.productName,
            variantName: item.variantName,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            refundAmount: item.refundAmount,
            condition: item.condition || "resellable",
          })),
        },
      },
      include: { items: true, order: { select: { code: true } } },
    });
  }

  findById(id: string) {
    return prisma.returnRequest.findUnique({
      where: { id },
      include: { items: true },
    });
  }

  findByOrderId(orderId: string | { toString(): string }) {
    return prisma.returnRequest.findMany({
      where: {
        orderId: String(orderId),
        status: { not: "rejected" },
      },
      include: { items: true },
    });
  }

  async findPaginated(
    filter: Record<string, any>,
    page: number,
    limit: number,
  ) {
    const where: Record<string, any> = {};
    if (filter.status) where.status = filter.status;
    if (filter.orderCode?.$regex) {
      where.order = {
        code: {
          contains: filter.orderCode.$regex,
          mode: "insensitive",
        },
      };
    }

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      prisma.returnRequest.findMany({
        where,
        include: {
          items: true,
          order: { select: { code: true } },
          user: { select: { id: true, name: true, email: true, phone: true } },
          processedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.returnRequest.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  updateStatus(
    id: string,
    status: ReturnStatus,
    extra: Record<string, any> = {},
  ) {
    const updateData: Record<string, any> = { status };
    if (extra.processedBy) updateData.processedById = String(extra.processedBy);
    if (extra.approvedAt) updateData.approvedAt = extra.approvedAt;
    if (extra.receivedAt) updateData.receivedAt = extra.receivedAt;
    if (extra.refundedAt) updateData.refundedAt = extra.refundedAt;
    if (extra.rejectReason) updateData.rejectReason = extra.rejectReason;

    return prisma.returnRequest.update({
      where: { id },
      data: updateData,
      include: { items: true },
    });
  }
}
