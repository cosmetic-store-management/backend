import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";

const FLASH_SALE_INCLUDE = {
  items: {
    include: {
      variant: {
        include: {
          product: {
            include: { brand: { select: { id: true, name: true } } },
          },
        },
      },
    },
  },
} as const;

function mapFlashSaleRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    items: (row.items || []).map((item: any) => ({
      ...item,
      _id: item.id,
      salePrice: Number(item.salePrice),
      quantityLimit: item.stockLimit,
      soldQuantity: item.soldCount,
      variantId: item.variant
        ? {
            _id: item.variant.id,
            id: item.variant.id,
            name: item.variant.name,
            price: Number(item.variant.price),
          }
        : item.variantId,
      productId: item.variant?.product
        ? {
            _id: item.variant.product.id,
            id: item.variant.product.id,
            name: item.variant.product.name,
            slug: item.variant.product.slug,
            imageUrl: item.variant.product.images?.[0] || "",
            brandId: item.variant.product.brand
              ? { _id: item.variant.product.brand.id, name: item.variant.product.brand.name }
              : null,
          }
        : null,
    })),
  };
}

@injectable()
export class FlashSaleRepository {
  async findActiveFlashSale() {
    const now = new Date();
    const row = await prisma.flashSale.findFirst({
      where: { isActive: true, startTime: { lte: now }, endTime: { gt: now } },
      include: FLASH_SALE_INCLUDE,
    });
    return mapFlashSaleRow(row);
  }

  async findRaw(query: any) {
    const where: Record<string, any> = {};
    if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
    const rows = await prisma.flashSale.findMany({ where, include: { items: true } });
    return rows.map(mapFlashSaleRow);
  }

  async findTimelineFlashSales() {
    const now = new Date();
    const rows = await prisma.flashSale.findMany({
      where: { isActive: true, endTime: { gt: now } },
      orderBy: { startTime: "asc" },
      take: 5,
      include: FLASH_SALE_INCLUDE,
    });
    return rows.map(mapFlashSaleRow);
  }

  async findAll(query: any = {}, skip: number = 0, limit: number = 10) {
    const where: Record<string, any> = {};
    if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
    const rows = await prisma.flashSale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: FLASH_SALE_INCLUDE,
    });
    return rows.map(mapFlashSaleRow);
  }

  countAll(query: any = {}) {
    const where: Record<string, any> = {};
    if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
    return prisma.flashSale.count({ where });
  }

  async findById(id: string) {
    const row = await prisma.flashSale.findUnique({
      where: { id },
      include: FLASH_SALE_INCLUDE,
    });
    return mapFlashSaleRow(row);
  }

  async create(data: any) {
    const row = await prisma.flashSale.create({
      data: {
        name: data.name,
        startTime: new Date(data.startTime),
        endTime: new Date(data.endTime),
        isActive: data.isActive ?? true,
        items: {
          create: (data.items || []).map((i: any) => ({
            variantId: String(i.variantId),
            salePrice: Number(i.salePrice),
            stockLimit: Number(i.quantityLimit ?? i.stockLimit ?? 1),
            soldCount: Number(i.soldQuantity ?? i.soldCount ?? 0),
          })),
        },
      },
      include: FLASH_SALE_INCLUDE,
    });
    return mapFlashSaleRow(row);
  }

  async update(id: string, data: any) {
    await prisma.$transaction(async (tx) => {
      await tx.flashSale.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.startTime !== undefined ? { startTime: new Date(data.startTime) } : {}),
          ...(data.endTime !== undefined ? { endTime: new Date(data.endTime) } : {}),
          ...(data.isActive !== undefined ? { isActive: Boolean(data.isActive) } : {}),
        },
      });
      if (Array.isArray(data.items)) {
        await tx.flashSaleItem.deleteMany({ where: { flashSaleId: id } });
        if (data.items.length > 0) {
          await tx.flashSaleItem.createMany({
            data: data.items.map((i: any) => ({
              flashSaleId: id,
              variantId: String(i.variantId),
              salePrice: Number(i.salePrice),
              stockLimit: Number(i.quantityLimit ?? i.stockLimit ?? 1),
              soldCount: Number(i.soldQuantity ?? i.soldCount ?? 0),
            })),
          });
        }
      }
    });
    return this.findById(id);
  }

  async deleteById(id: string) {
    const row = await prisma.flashSale.delete({ where: { id } }).catch(() => null);
    return mapFlashSaleRow(row);
  }

  async incrementFlashSaleSoldQuantity(
    flashSaleId: string,
    variantId: string,
    quantity: number,
    session?: Prisma.TransactionClient,
  ) {
    const db = session ?? prisma;
    const item = await db.flashSaleItem.findUnique({
      where: { flashSaleId_variantId: { flashSaleId, variantId: String(variantId) } },
    });
    if (!item) throw new Error("Product is not in a Flash Sale");
    if (item.soldCount + quantity > item.stockLimit) {
      throw new Error(
        `Sản phẩm đã vượt quá số lượng giới hạn mua Flash Sale (còn lại: ${
          item.stockLimit - item.soldCount
        })`,
      );
    }

    const updated = await db.flashSaleItem.updateMany({
      where: {
        id: item.id,
        soldCount: { lte: item.stockLimit - quantity },
      },
      data: { soldCount: { increment: quantity } },
    });
    if (updated.count === 0) {
      throw new Error("Sản phẩm Flash Sale đã hết lượt mua");
    }
    return updated;
  }

  async decrementFlashSaleSoldQuantity(
    flashSaleId: string,
    variantId: string,
    quantity: number,
    session?: Prisma.TransactionClient,
  ) {
    const db = session ?? prisma;
    return db.flashSaleItem.updateMany({
      where: { flashSaleId, variantId: String(variantId), soldCount: { gte: quantity } },
      data: { soldCount: { decrement: quantity } },
    });
  }
}
