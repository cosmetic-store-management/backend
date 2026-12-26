import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";
import { logger } from "../../../shared/logger/index.js";

type Query = Record<string, any>;

function mapOrderRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    subtotal: Number(row.subtotal),
    shippingFee: Number(row.shippingFee),
    discountAmount: Number(row.discountAmount),
    tierDiscountAmount: Number(row.tierDiscountAmount),
    totalAmount: Number(row.totalAmount),
    totalCost: Number(row.totalCost),
    items: (row.items || []).map((i: any) => ({
      ...i,
      _id: i.id,
      price: Number(i.price),
      lineTotal: Number(i.lineTotal),
      costPriceTotal: Number(i.costPriceTotal),
    })),
  };
}

function buildOrderWhere(query: Query) {
  const where: Record<string, any> = {};
  if (query._id) where.id = String(query._id);
  if (query.code) where.code = String(query.code);
  if (query.userId) where.userId = String(query.userId);
  if (query.orderStatus) {
    where.orderStatus =
      typeof query.orderStatus === "string"
        ? query.orderStatus
        : query.orderStatus.$in
          ? { in: query.orderStatus.$in }
          : undefined;
  }
  if (query.paymentStatus) where.paymentStatus = String(query.paymentStatus);
  if (query.channel) where.channel = String(query.channel);
  if (query.idempotencyKey) where.idempotencyKey = String(query.idempotencyKey);
  if (query.note?.$ne) where.note = { not: String(query.note.$ne) };
  if (query.createdAt) {
    where.createdAt = {};
    if (query.createdAt.$gte) where.createdAt.gte = query.createdAt.$gte;
    if (query.createdAt.$lte) where.createdAt.lte = query.createdAt.$lte;
  }
  return where;
}

@injectable()
export class OrderRepository {
  async findOrders(query: Query, page: number, limit: number) {
    const where = buildOrderWhere(query);
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: { items: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.order.count({ where }),
    ]);

    return {
      orders: rows.map(mapOrderRow),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  countOrders(query: Query) {
    return prisma.order.count({ where: buildOrderWhere(query) });
  }

  async findOrderById(id: string): Promise<any> {
    const row = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    return mapOrderRow(row);
  }

  async findOne(query: Query): Promise<any> {
    const row = await prisma.order.findFirst({
      where: buildOrderWhere(query),
      include: { items: true },
    });
    return mapOrderRow(row);
  }

  async findOrderByCode(code: string): Promise<any> {
    const row = await prisma.order.findUnique({
      where: { code },
      include: { items: true },
    });
    return mapOrderRow(row);
  }

  async findOrdersByUserId(userId: any) {
    const rows = await prisma.order.findMany({
      where: {
        userId: String(userId),
        note: { not: "System auto-cancelled due to payment timeout" },
      },
      include: { items: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapOrderRow);
  }

  async createOrder(data: Record<string, any>, session?: Prisma.TransactionClient): Promise<any> {
    const db = session && "order" in session ? session : prisma;
    const row = await db.order.create({
      data: {
        code: data.code,
        ...(data.userId ? { user: { connect: { id: String(data.userId) } } } : {}),
        ...(data.creatorId ? { creator: { connect: { id: String(data.creatorId) } } } : {}),
        branchId: data.branchId ? String(data.branchId) : null,
        ...(data.posShiftId ? { posShift: { connect: { id: String(data.posShiftId) } } } : {}),
        channel: data.channel || "online",
        receiptNumber: data.receiptNumber || null,
        receiverName: data.receiverName || "Khách lẻ",
        phone: data.phone || "",
        province: data.province || "",
        district: data.district || "",
        ward: data.ward || "",
        street: data.street || "",
        orderStatus: data.orderStatus || "pending",
        paymentMethod: data.paymentMethod || "cod",
        paymentStatus: data.paymentStatus || "pending",
        shippingProvider: data.shippingProvider || null,
        shippingStatus: data.shippingStatus || null,
        trackingCode: data.trackingCode || null,
        estimatedDelivery: data.estimatedDelivery || null,
        shippedAt: data.shippedAt || null,
        deliveredAt: data.deliveredAt || null,
        shippingRaw: data.shippingRaw ?? undefined,
        subtotal: Number(data.subtotal || 0),
        shippingFee: Number(data.shippingFee || 0),
        voucherCode: data.voucherCode || "",
        discountAmount: Number(data.discountAmount || 0),
        tierDiscountAmount: Number(data.tierDiscountAmount || 0),
        totalAmount: Number(data.totalAmount || 0),
        totalCost: Number(data.totalCost || 0),
        usedPoints: Number(data.usedPoints || 0),
        earnedPoints: Number(data.earnedPoints || 0),
        idempotencyKey: data.idempotencyKey || null,
        note: data.note || "",
        completedAt: data.completedAt || null,
        items: {
          create: (data.items || []).map((i: any) => ({
            productId: String(i.productId),
            variantId: String(i.variantId),
            productName: i.productName || "",
            variantName: i.variantName || "",
            imageUrl: i.imageUrl || "",
            price: Number(i.price || 0),
            quantity: Number(i.quantity || 1),
            lineTotal: Number(i.lineTotal || 0),
            costPriceTotal: Number(i.costPriceTotal || 0),
            batchAllocations: i.batchAllocations ?? undefined,
          })),
        },
      },
      include: { items: true },
    });
    return mapOrderRow(row);
  }

  async saveOrder(order: any, _session?: any): Promise<any> {
    const id = String(order.id || order._id);
    const row = await prisma.order.update({
      where: { id },
      data: {
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        note: order.note,
        completedAt: order.completedAt ?? undefined,
        cancelledAt: order.cancelledAt ?? undefined,
        cancellationReason: order.cancellationReason ?? undefined,
        receiverName: order.receiverName,
        phone: order.phone,
        province: order.province,
        district: order.district,
        ward: order.ward,
        street: order.street,
        shippingProvider: order.shippingProvider ?? undefined,
        shippingStatus: order.shippingStatus ?? undefined,
        trackingCode: order.trackingCode ?? undefined,
        estimatedDelivery: order.estimatedDelivery ?? undefined,
        shippedAt: order.shippedAt ?? undefined,
        deliveredAt: order.deliveredAt ?? undefined,
        shippingRaw: order.shippingRaw ?? undefined,
      },
      include: { items: true },
    });
    return mapOrderRow(row);
  }

  async deleteOrder(id: string): Promise<void> {
    await prisma.order.delete({ where: { id } });
  }

  async findOneAndUpdateOrder(
    query: Query,
    update: any,
    _options?: any,
  ): Promise<any> {
    const existing = await prisma.order.findFirst({
      where: buildOrderWhere(query),
      select: { id: true },
    });
    if (!existing) return null;

    const setData = update.$set || update;
    const row = await prisma.order.update({
      where: { id: existing.id },
      data: {
        ...(setData.orderStatus !== undefined ? { orderStatus: setData.orderStatus } : {}),
        ...(setData.paymentStatus !== undefined ? { paymentStatus: setData.paymentStatus } : {}),
        ...(setData.note !== undefined ? { note: setData.note } : {}),
        ...(setData.completedAt !== undefined ? { completedAt: setData.completedAt } : {}),
        ...(setData.cancelledAt !== undefined ? { cancelledAt: setData.cancelledAt } : {}),
        ...(setData.trackingCode !== undefined ? { trackingCode: setData.trackingCode } : {}),
        ...(setData.shippingProvider !== undefined ? { shippingProvider: setData.shippingProvider } : {}),
        ...(setData.shippingStatus !== undefined ? { shippingStatus: setData.shippingStatus } : {}),
        ...(setData.estimatedDelivery !== undefined ? { estimatedDelivery: setData.estimatedDelivery } : {}),
        ...(setData.shippedAt !== undefined ? { shippedAt: setData.shippedAt } : {}),
        ...(setData.deliveredAt !== undefined ? { deliveredAt: setData.deliveredAt } : {}),
        ...(setData.shippingRaw !== undefined ? { shippingRaw: setData.shippingRaw } : {}),
      },
      include: { items: true },
    });
    return mapOrderRow(row);
  }

  async aggregateUserTotalSpent(userId: any): Promise<number> {
    const agg = await prisma.order.aggregate({
      where: { userId: String(userId), orderStatus: "completed" },
      _sum: { totalAmount: true },
    });
    return Number(agg._sum.totalAmount || 0);
  }

  async calculateUserTotalSpent(
    userId: string,
  ): Promise<{ totalSpent: number; orderCount: number }> {
    const agg = await prisma.order.aggregate({
      where: { userId: String(userId), orderStatus: "completed" },
      _sum: { totalAmount: true },
      _count: { _all: true },
    });
    return {
      totalSpent: Number(agg._sum.totalAmount || 0),
      orderCount: agg._count._all,
    };
  }

  countOrdersToday(startOfDay: Date, endOfDay: Date): Promise<number> {
    return prisma.order.count({
      where: { createdAt: { gte: startOfDay, lte: endOfDay } },
    });
  }

  async getCollaborativeProductIds(
    productId: any,
    limit: number,
  ): Promise<string[]> {
    const pid = String(productId);
    const matchingOrders = await prisma.orderItem.findMany({
      where: { productId: pid },
      select: { orderId: true },
      distinct: ["orderId"],
      take: 200,
    });
    if (matchingOrders.length === 0) return [];

    const coItems = await prisma.orderItem.groupBy({
      by: ["productId"],
      where: {
        orderId: { in: matchingOrders.map((o) => o.orderId) },
        productId: { not: pid },
      },
      _count: { _all: true },
      orderBy: { _count: { productId: "desc" } },
      take: limit,
    });
    return coItems.map((c) => c.productId);
  }

  async findProductById(id: string): Promise<any> {
    const row = await prisma.product.findUnique({
      where: { id },
      include: { category: { select: { id: true, name: true, slug: true, isActive: true } } },
    });
    if (!row) return null;
    return {
      ...row,
      _id: row.id,
      imageUrl: row.images?.[0] || "",
      categoryId: row.category ? { ...row.category, _id: row.category.id } : row.categoryId,
    };
  }

  async findProductsByIds(ids: string[]): Promise<any[]> {
    const rows = await prisma.product.findMany({
      where: { id: { in: ids } },
      include: { category: { select: { id: true, name: true, slug: true, isActive: true } } },
    });
    return rows.map((row) => ({
      ...row,
      _id: row.id,
      imageUrl: row.images?.[0] || "",
      categoryId: row.category ? { ...row.category, _id: row.category.id } : row.categoryId,
    }));
  }

  async incrementProductSoldCount(
    _productId: string,
    _quantity: number,
    _session?: any,
  ) {
    return null;
  }

  async findVariantById(id: string): Promise<any> {
    const row = await prisma.variant.findUnique({ where: { id } });
    if (!row) return null;
    return {
      ...row,
      _id: row.id,
      price: Number(row.price),
      costPrice: Number(row.costPrice),
      imageUrl: row.images?.[0] || "",
    };
  }

  async findVariantsByIds(ids: string[]): Promise<any[]> {
    const rows = await prisma.variant.findMany({ where: { id: { in: ids } } });
    return rows.map((row) => ({
      ...row,
      _id: row.id,
      price: Number(row.price),
      costPrice: Number(row.costPrice),
      imageUrl: row.images?.[0] || "",
    }));
  }

  async decrementVariantStock(
    variantId: string,
    quantity: number,
    _session?: any,
  ) {
    const res = await prisma.variant.updateMany({
      where: { id: variantId, stock: { gte: quantity } },
      data: { stock: { decrement: quantity } },
    });
    if (res.count === 0) {
      throw new Error("Insufficient stock or variant does not exist");
    }

    const updated = await this.findVariantById(variantId);
    import("../../shared/event-bus/index.js")
      .then(({ eventBus }) => {
        eventBus.emit("inventory.stock.decremented", updated);
      })
      .catch((err) =>
        logger.error({ err }, "Error emitting inventory.stock.decremented"),
      );

    return updated;
  }

  async incrementVariantStock(
    variantId: string,
    quantity: number,
    _session?: any,
  ) {
    const row = await prisma.variant.update({
      where: { id: variantId },
      data: { stock: { increment: quantity } },
    });
    return { ...row, _id: row.id, price: Number(row.price) };
  }

  async hasCompletedPurchase(userId: any, productId: any): Promise<boolean> {
    const count = await prisma.orderItem.count({
      where: {
        productId: String(productId),
        order: { userId: String(userId), orderStatus: "completed" },
      },
    });
    return count > 0;
  }

  async getLatestCompletedOrderItem(userId: any, productId: any) {
    const item = await prisma.orderItem.findFirst({
      where: {
        productId: String(productId),
        order: { userId: String(userId), orderStatus: "completed" },
      },
      orderBy: { order: { completedAt: "desc" } },
    });
    if (!item) return null;
    return {
      ...item,
      _id: item.id,
      price: Number(item.price),
      lineTotal: Number(item.lineTotal),
    };
  }
}
