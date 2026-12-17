import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";
import { logger } from "../../../shared/logger/index.js";

function mapSupplier(s: any): any {
  if (!s) return null;
  return { ...s, _id: s.id };
}

function mapVariant(v: any): any {
  if (!v) return null;
  return {
    ...v,
    _id: v.id,
    price: Number(v.price),
    costPrice: Number(v.costPrice),
    imageUrl: v.images?.[0] || "",
    productId: v.product
      ? {
          ...v.product,
          _id: v.product.id,
          imageUrl: v.product.images?.[0] || "",
          brandId: v.product.brand
            ? { ...v.product.brand, _id: v.product.brand.id, imageUrl: v.product.brand.logoUrl || "" }
            : v.product.brandId,
        }
      : v.productId,
  };
}

function mapBatch(b: any): any {
  if (!b) return null;
  return {
    ...b,
    _id: b.id,
    importPrice: Number(b.importPrice),
    variantId: b.variant ? mapVariant(b.variant) : b.variantId,
  };
}

@injectable()
export class InventoryRepository {
  async findAllSuppliers() {
    const rows = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
    return rows.map(mapSupplier);
  }

  async findSupplierById(id: string) {
    const row = await prisma.supplier.findUnique({ where: { id } });
    return mapSupplier(row);
  }

  async findSupplierByName(name: string) {
    const row = await prisma.supplier.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    });
    return mapSupplier(row);
  }

  async createSupplier(data: any) {
    const row = await prisma.supplier.create({
      data: {
        name: data.name,
        contactName: data.contactName ?? data.contactPerson ?? null,
        phone: data.phone ?? null,
        email: data.email ?? null,
        address: data.address ?? null,
        isActive: data.isActive ?? true,
      },
    });
    return mapSupplier(row);
  }

  async updateSupplier(id: string, data: Record<string, unknown>) {
    const row = await prisma.supplier.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: String(data.name) } : {}),
        ...(data.phone !== undefined ? { phone: String(data.phone) } : {}),
        ...(data.email !== undefined ? { email: String(data.email) } : {}),
        ...(data.address !== undefined ? { address: String(data.address) } : {}),
        ...(data.contactName !== undefined ? { contactName: String(data.contactName) } : {}),
        ...(data.isActive !== undefined ? { isActive: Boolean(data.isActive) } : {}),
      },
    });
    return mapSupplier(row);
  }

  async findVariantsByQuery(
    query: Record<string, any>,
    page: number,
    limit: number,
  ) {
    const where: Record<string, any> = {};
    if (query.stock === 0) where.stock = 0;
    if (query.productId?.$in) {
      where.productId = { in: query.productId.$in.map(String) };
    }
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.variant.findMany({
        where,
        include: { product: { include: { brand: true } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.variant.count({ where }),
    ]);

    return {
      variants: rows.map(mapVariant),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  countVariantsByQuery(query: Record<string, any>) {
    const where: Record<string, any> = {};
    if (query.stock === 0) where.stock = 0;
    return prisma.variant.count({ where });
  }

  async findVariantById(id: string): Promise<any> {
    const row = await prisma.variant.findUnique({ where: { id } });
    return mapVariant(row);
  }

  async updateVariant(id: any, update: any, _options?: any) {
    const set = update.$set || update;
    const inc = update.$inc || {};
    const row = await prisma.variant.update({
      where: { id: String(id) },
      data: {
        ...(set.stock !== undefined ? { stock: Number(set.stock) } : {}),
        ...(set.minStock !== undefined ? { minStock: Number(set.minStock) } : {}),
        ...(set.costPrice !== undefined ? { costPrice: Number(set.costPrice) } : {}),
        ...(inc.stock !== undefined ? { stock: { increment: Number(inc.stock) } } : {}),
      },
    });
    return mapVariant(row);
  }

  async createStockReservations(
    orderId: string,
    items: { variantId: string; quantity: number }[],
    expiresAt: Date,
    status: "reserved" | "confirmed" = "reserved",
    tx?: Prisma.TransactionClient,
  ) {
    if (items.length === 0) return;
    const db = tx ?? prisma;
    await db.stockReservation.createMany({
      data: items.map((item) => ({
        orderId,
        variantId: String(item.variantId),
        quantity: Number(item.quantity),
        expiresAt,
        status,
      })),
    });
  }

  async updateStockReservationsForOrder(
    orderId: string,
    from: "reserved" | "confirmed",
    to: "confirmed" | "released" | "expired",
  ) {
    return prisma.stockReservation.updateMany({
      where: { orderId, status: from },
      data: { status: to },
    });
  }

  async findProductById(id: string): Promise<any> {
    const row = await prisma.product.findUnique({ where: { id } });
    return row ? { ...row, _id: row.id } : null;
  }

  async saveVariant(variant: any) {
    return this.updateVariant(variant.id || variant._id, {
      stock: variant.stock,
      minStock: variant.minStock,
      costPrice: variant.costPrice,
    });
  }

  async atomicUpdateStock(id: any, quantity: number, _session?: any) {
    const row = await prisma.variant.update({
      where: { id: String(id) },
      data: { stock: { increment: quantity } },
    });
    const updated = mapVariant(row);

    if (updated && quantity < 0) {
      import("../../shared/event-bus/index.js")
        .then(({ eventBus }) => {
          eventBus.emit("inventory.stock.decremented", updated);
        })
        .catch((err) =>
          logger.error({ err }, "Error emitting inventory.stock.decremented"),
        );
    }

    return updated;
  }

  async findProductIdsByName(search: string): Promise<any[]> {
    const rows = await prisma.product.findMany({
      where: { name: { contains: search.trim(), mode: "insensitive" } },
      select: { id: true },
    });
    return rows.map((p) => p.id);
  }

  async findTransactions(
    page: number,
    limit: number,
    type?: string,
    variantId?: string,
  ) {
    const where: Record<string, any> = {};
    if (variantId) where.variantId = variantId;
    if (type) {
      if (type === "customer_return") {
        where.code = { startsWith: "TXRET" };
      } else if (type === "in") {
        where.type = "in";
        where.NOT = { code: { startsWith: "TXRET" } };
      } else {
        where.type = type;
      }
    }

    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.inventoryTransaction.findMany({
        where,
        include: { variant: { include: { product: true } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.inventoryTransaction.count({ where }),
    ]);

    return {
      transactions: rows.map((r) => ({
        ...r,
        _id: r.id,
        price: Number(r.price),
        variantId: mapVariant(r.variant),
      })),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  countTransactions(type?: string) {
    return prisma.inventoryTransaction.count({ where: type ? { type } : {} });
  }

  countTransactionsForVariants(variantIds: any[]) {
    return prisma.inventoryTransaction.count({
      where: { variantId: { in: variantIds.map(String) } },
    });
  }

  async createTransaction(data: any, _session?: any) {
    const row = await prisma.inventoryTransaction.create({
      data: {
        code: data.code,
        variantId: String(data.variantId),
        type: data.type,
        qty: Number(data.qty),
        price: Number(data.price || 0),
        creatorId: String(data.creatorId),
        date: data.date ? new Date(data.date) : new Date(),
      },
    });
    return { ...row, _id: row.id, price: Number(row.price) };
  }

  async createTransactions(data: any[], _session?: any) {
    const rows = await prisma.$transaction(
      data.map((d) =>
        prisma.inventoryTransaction.create({
          data: {
            code: d.code,
            variantId: String(d.variantId),
            type: d.type,
            qty: Number(d.qty),
            price: Number(d.price || 0),
            creatorId: String(d.creatorId),
            date: d.date ? new Date(d.date) : new Date(),
          },
        }),
      ),
    );
    return rows.map((r) => ({ ...r, _id: r.id, price: Number(r.price) }));
  }

  async findTransaction(query: any, _session?: any) {
    const where: Record<string, any> = {};
    if (query.code) where.code = String(query.code);
    if (query.variantId) where.variantId = String(query.variantId);
    const row = await prisma.inventoryTransaction.findFirst({ where });
    return row ? { ...row, _id: row.id, price: Number(row.price) } : null;
  }

  async updateTransaction(id: string, data: { price?: number; qty?: number }) {
    const row = await prisma.inventoryTransaction.update({
      where: { id },
      data: {
        ...(data.price !== undefined ? { price: Number(data.price) } : {}),
        ...(data.qty !== undefined ? { qty: Number(data.qty) } : {}),
      },
    });
    return { ...row, _id: row.id, price: Number(row.price) };
  }

  async createGoodsReceipt(data: any, _session?: any) {
    const row = await prisma.goodsReceipt.create({
      data: {
        code: data.code,
        supplierId: String(data.supplierId),
        totalAmount: Number(data.totalAmount || 0),
        note: data.note ?? null,
        creatorId: String(data.creatorId),
      },
    });
    return { ...row, _id: row.id, totalAmount: Number(row.totalAmount), items: data.items || [] };
  }

  countGoodsReceiptsBySupplierId(supplierId: string) {
    return prisma.goodsReceipt.count({ where: { supplierId } });
  }

  async createBatch(data: any, _session?: any) {
    const row = await prisma.batch.create({
      data: {
        variantId: String(data.variantId),
        goodsReceiptId: data.goodsReceiptId ? String(data.goodsReceiptId) : null,
        batchCode: data.batchCode ?? null,
        manufactureDate: data.manufactureDate ? new Date(data.manufactureDate) : null,
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
        importPrice: Number(data.importPrice || 0),
        originalQty: Number(data.originalQty || 1),
        remainingQty: Number(data.remainingQty ?? data.originalQty ?? 0),
      },
    });
    return mapBatch(row);
  }

  async findActiveBatchesByVariant(variantId: any, _session?: any) {
    const rows = await prisma.batch.findMany({
      where: {
        variantId: String(variantId),
        remainingQty: { gt: 0 },
        OR: [{ expiryDate: null }, { expiryDate: { gt: new Date() } }],
      },
      orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(mapBatch);
  }

  async findActiveBatchesByVariants(variantIds: any[]) {
    const rows = await prisma.batch.findMany({
      where: {
        variantId: { in: variantIds.map(String) },
        remainingQty: { gt: 0 },
        OR: [{ expiryDate: null }, { expiryDate: { gt: new Date() } }],
      },
    });
    return rows.map(mapBatch);
  }

  async findExpiringBatches(dateThreshold: Date) {
    const rows = await prisma.batch.findMany({
      where: { remainingQty: { gt: 0 }, expiryDate: { lte: dateThreshold } },
      select: { variantId: true },
    });
    return rows;
  }

  async findExpiringBatchesDetailed(dateThreshold: Date) {
    const rows = await prisma.batch.findMany({
      where: {
        remainingQty: { gt: 0 },
        expiryDate: { not: null, lte: dateThreshold },
      },
      include: {
        variant: { include: { product: { select: { id: true, name: true, slug: true } } } },
      },
      orderBy: { expiryDate: "asc" },
    });
    return rows.map(mapBatch);
  }

  countActiveBatches(variantIds: any[]) {
    return prisma.batch.count({
      where: { variantId: { in: variantIds.map(String) }, remainingQty: { gt: 0 } },
    });
  }

  async findBatchById(id: any, _session?: any) {
    const row = await prisma.batch.findUnique({ where: { id: String(id) } });
    return mapBatch(row);
  }

  async updateBatch(id: any, update: any, _session?: any) {
    const set = update.$set || update;
    const inc = update.$inc || {};
    const row = await prisma.batch.update({
      where: { id: String(id) },
      data: {
        ...(set.batchCode !== undefined ? { batchCode: set.batchCode } : {}),
        ...(set.expiryDate !== undefined ? { expiryDate: set.expiryDate } : {}),
        ...(set.importPrice !== undefined ? { importPrice: Number(set.importPrice) } : {}),
        ...(set.remainingQty !== undefined ? { remainingQty: Number(set.remainingQty) } : {}),
        ...(inc.remainingQty !== undefined
          ? { remainingQty: { increment: Number(inc.remainingQty) } }
          : {}),
      },
    });
    return mapBatch(row);
  }

  async updateBatchQuantity(batchId: any, deductQty: number, _session?: any) {
    return this.updateBatch(batchId, { $inc: { remainingQty: -deductQty } });
  }

  async updateBatchInfo(
    batchId: any,
    data: { batchCode?: string; manufactureDate?: Date; expiryDate?: Date; importPrice?: number },
  ) {
    const row = await prisma.batch.update({
      where: { id: String(batchId) },
      data: {
        ...(data.batchCode !== undefined ? { batchCode: data.batchCode } : {}),
        ...(data.manufactureDate !== undefined ? { manufactureDate: data.manufactureDate } : {}),
        ...(data.expiryDate !== undefined ? { expiryDate: data.expiryDate } : {}),
        ...(data.importPrice !== undefined ? { importPrice: Number(data.importPrice) } : {}),
      },
    });
    return mapBatch(row);
  }

  async deductBatchesFIFO(
    variantId: any,
    deductQty: number,
    _session?: any,
  ): Promise<number> {
    const result = await this.deductBatchesFIFOWithAllocations(variantId, deductQty, _session);
    return result.totalCost;
  }

  async deductBatchesFIFOWithAllocations(
    variantId: any,
    deductQty: number,
    _session?: any,
  ): Promise<{ totalCost: number; allocations: { batchId: string; quantity: number; importPrice: number }[] }> {
    const batches = await this.findActiveBatchesByVariant(variantId);
    let remainingToDeduct = deductQty;
    let totalCost = 0;
    const allocations: { batchId: string; quantity: number; importPrice: number }[] = [];

    const updates: ReturnType<typeof prisma.batch.update>[] = [];

    for (const batch of batches) {
      if (remainingToDeduct <= 0) break;
      const deducted = Math.min(batch.remainingQty, remainingToDeduct);
      if (deducted <= 0) continue;

      updates.push(
        prisma.batch.update({
          where: { id: batch.id },
          data: { remainingQty: { decrement: deducted } },
        }),
      );

      totalCost += deducted * (batch.importPrice || 0);
      allocations.push({
        batchId: String(batch.id),
        quantity: deducted,
        importPrice: Number(batch.importPrice || 0),
      });
      remainingToDeduct -= deducted;
    }

    if (remainingToDeduct > 0) {
      throw new Error(
        `Insufficient non-expired batch stock for variant ${String(variantId)}`,
      );
    }

    if (updates.length > 0) {
      await prisma.$transaction(updates);
    }

    return { totalCost, allocations };
  }

  async deductVariantStockAndBatches(
    variantId: string,
    quantity: number,
    tx?: Prisma.TransactionClient,
  ): Promise<{ totalCost: number; allocations: { batchId: string; quantity: number; importPrice: number }[] }> {
    const execute = async (db: Prisma.TransactionClient | typeof prisma) => {
      const updatedVariant = await db.variant.updateMany({
        where: { id: variantId, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      });
      if (updatedVariant.count === 0) {
        throw new Error("Insufficient stock or variant does not exist");
      }

      const batches = await db.batch.findMany({
        where: {
          variantId,
          remainingQty: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gt: new Date() } }],
        },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      });

      let remainingToDeduct = quantity;
      let totalCost = 0;
      const allocations: { batchId: string; quantity: number; importPrice: number }[] = [];
      for (const batch of batches) {
        if (remainingToDeduct <= 0) break;
        const deducted = Math.min(batch.remainingQty, remainingToDeduct);
        allocations.push({
          batchId: batch.id,
          quantity: deducted,
          importPrice: Number(batch.importPrice),
        });
        totalCost += deducted * Number(batch.importPrice);
        remainingToDeduct -= deducted;
        await db.batch.update({
          where: { id: batch.id },
          data: { remainingQty: { decrement: deducted } },
        });
      }

      if (remainingToDeduct > 0) {
        throw new Error(`Insufficient non-expired batch stock for variant ${variantId}`);
      }
      return { totalCost, allocations };
    };
    return tx ? execute(tx) : prisma.$transaction((transaction) => execute(transaction));
  }

  async restoreVariantStockAndBatches(
    variantId: string,
    allocations: { batchId: string; quantity: number }[],
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.variant.update({ where: { id: variantId }, data: { stock: { increment: allocations.reduce((sum, item) => sum + item.quantity, 0) } } });
      for (const allocation of allocations) {
        await tx.batch.update({ where: { id: allocation.batchId }, data: { remainingQty: { increment: allocation.quantity } } });
      }
    });
  }

  async findLowStockVariants(limit = 10) {
    const rows = await prisma.variant.findMany({
      where: { stock: { lte: 5 } },
      take: limit,
    });
    return rows.map(mapVariant);
  }

  async aggregateTotalInventoryValue(): Promise<number> {
    const rows = await prisma.batch.findMany({
      where: { remainingQty: { gt: 0 } },
      select: { remainingQty: true, importPrice: true },
    });
    return rows.reduce(
      (sum, b) => sum + b.remainingQty * Number(b.importPrice),
      0,
    );
  }

  countTotalSKUs() {
    return prisma.variant.count({ where: { isActive: true } });
  }

  countOutOfStock() {
    return prisma.variant.count({ where: { stock: 0, isActive: true } });
  }

  countLowStock() {
    return prisma.variant.count({
      where: { stock: { gt: 0, lte: 5 }, isActive: true },
    });
  }

  async findGoodsReceipts(page: number, limit: number, _query: any = {}) {
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.goodsReceipt.findMany({
        include: { supplier: true, batches: { include: { variant: { include: { product: true } } } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.goodsReceipt.count(),
    ]);
    return {
      receipts: rows.map((r) => ({
        ...r,
        _id: r.id,
        totalAmount: Number(r.totalAmount),
        supplierId: mapSupplier(r.supplier),
        items: r.batches.map(mapBatch),
      })),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findGoodsReceiptById(id: string) {
    const r = await prisma.goodsReceipt.findUnique({
      where: { id },
      include: { supplier: true, batches: { include: { variant: { include: { product: true } } } } },
    });
    if (!r) return null;
    return {
      ...r,
      _id: r.id,
      totalAmount: Number(r.totalAmount),
      supplierId: mapSupplier(r.supplier),
      items: r.batches.map(mapBatch),
    };
  }

  async updateGoodsReceiptItem(
    receiptId: any,
    _variantId: any,
    _updateData: any,
    _session?: any,
  ) {
    return this.findGoodsReceiptById(String(receiptId));
  }

  async createStocktake(data: any, _session?: any) {
    const row = await prisma.stocktake.create({
      data: {
        code: data.code,
        creatorId: String(data.creatorId),
        totalVarianceQty: Number(data.totalVarianceQty || 0),
        note: data.notes ?? data.note ?? null,
        items: {
          create: (data.items || []).map((i: any) => ({
            variantId: String(i.variantId),
            systemQty: Number(i.systemQty || 0),
            actualQty: Number(i.actualQty || 0),
            variance: Number(i.variance || 0),
          })),
        },
      },
      include: { items: true },
    });
    return { ...row, _id: row.id };
  }

  async findStocktakes(page: number, limit: number, _query: any = {}) {
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.stocktake.findMany({
        include: { items: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.stocktake.count(),
    ]);
    return {
      stocktakes: rows.map((r) => ({ ...r, _id: r.id })),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findStocktakeById(id: string) {
    const row = await prisma.stocktake.findUnique({
      where: { id },
      include: { items: true },
    });
    return row ? { ...row, _id: row.id } : null;
  }
}
