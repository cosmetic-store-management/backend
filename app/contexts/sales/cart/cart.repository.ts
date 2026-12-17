import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";

function mapCartRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    items: (row.items || []).map((item: any) => ({
      ...item,
      _id: item.id,
      variantId: item.variant
        ? {
            ...item.variant,
            _id: item.variant.id,
            price: Number(item.variant.price),
            imageUrl: item.variant.images?.[0] || "",
            productId: item.variant.product
              ? {
                  ...item.variant.product,
                  _id: item.variant.product.id,
                  imageUrl: item.variant.product.images?.[0] || "",
                }
              : item.variant.productId,
          }
        : item.variantId,
    })),
  };
}

@injectable()
export class CartRepository {
  async findByUserId(userId: string): Promise<any> {
    const row = await prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          include: {
            variant: {
              include: { product: true },
            },
          },
        },
      },
    });
    return mapCartRow(row);
  }

  async create(userId: string): Promise<any> {
    const row = await prisma.cart.create({
      data: { userId },
      include: { items: true },
    });
    return mapCartRow(row);
  }

  async save(cart: any): Promise<any> {
    const cartId = String(cart.id || cart._id);
    const items = (cart.items || []).map((item: any) => ({
      cartId,
      variantId: String(item.variantId?._id || item.variantId?.id || item.variantId),
      quantity: Number(item.quantity) || 1,
    }));

    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { cartId } }),
      ...(items.length > 0
        ? [prisma.cartItem.createMany({ data: items, skipDuplicates: true })]
        : []),
    ]);

    return this.findByUserId(String(cart.userId));
  }

  async clearCart(userId: string, session?: Prisma.TransactionClient): Promise<void> {
    const db = session ?? prisma;
    const cart = await db.cart.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (cart) {
      await db.cartItem.deleteMany({ where: { cartId: cart.id } });
    }
  }
}
