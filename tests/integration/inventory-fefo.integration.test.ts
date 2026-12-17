import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Inventory FEFO integration", () => {
  it("deducts from the earliest non-expired batch first", async () => {
    const { prisma } = await import("../../app/shared/database/prisma.js");
    const { InventoryRepository } = await import(
      "../../app/contexts/catalog/inventory/inventory.repository.js"
    );

    const productId = randomUUID();
    const variantId = randomUUID();
    const oldBatchId = randomUUID();
    const freshBatchId = randomUUID();
    const expiredBatchId = randomUUID();
    const repository = new InventoryRepository();

    await prisma.product.create({
      data: {
        id: productId,
        name: `FEFO Test ${productId}`,
        slug: `fefo-test-${productId}`,
        variants: {
          create: {
            id: variantId,
            name: "Default",
            sku: `FEFO-${variantId}`,
            price: 100,
            stock: 8,
          },
        },
      },
    });

    await prisma.batch.createMany({
      data: [
        {
          id: expiredBatchId,
          variantId,
          batchCode: "FEFO-EXPIRED",
          expiryDate: new Date("2020-01-01T00:00:00Z"),
          importPrice: 1,
          originalQty: 100,
          remainingQty: 100,
        },
        {
          id: oldBatchId,
          variantId,
          batchCode: "FEFO-OLD",
          expiryDate: new Date("2090-01-01T00:00:00Z"),
          importPrice: 40,
          originalQty: 5,
          remainingQty: 5,
        },
        {
          id: freshBatchId,
          variantId,
          batchCode: "FEFO-FRESH",
          expiryDate: new Date("2091-01-01T00:00:00Z"),
          importPrice: 50,
          originalQty: 5,
          remainingQty: 5,
        },
      ],
    });

    try {
      await expect(
        prisma.$transaction(async (tx) => {
          await repository.deductVariantStockAndBatches(variantId, 2, tx);
          throw new Error("rollback probe");
        }),
      ).rejects.toThrow("rollback probe");

      const afterRollback = await prisma.variant.findUnique({ where: { id: variantId } });
      const oldBatchAfterRollback = await prisma.batch.findUnique({ where: { id: oldBatchId } });
      expect(afterRollback?.stock).toBe(8);
      expect(oldBatchAfterRollback?.remainingQty).toBe(5);

      const result = await repository.deductVariantStockAndBatches(
        variantId,
        6,
      );

      expect(result.totalCost).toBe(250);
      expect(result.allocations).toEqual([
        { batchId: oldBatchId, quantity: 5, importPrice: 40 },
        { batchId: freshBatchId, quantity: 1, importPrice: 50 },
      ]);

      const oldBatch = await prisma.batch.findUnique({ where: { id: oldBatchId } });
      const freshBatch = await prisma.batch.findUnique({ where: { id: freshBatchId } });
      expect(oldBatch?.remainingQty).toBe(0);
      expect(freshBatch?.remainingQty).toBe(4);
    } finally {
      await prisma.batch.deleteMany({ where: { id: { in: [oldBatchId, freshBatchId, expiredBatchId] } } });
      await prisma.product.delete({ where: { id: productId } });
      await prisma.$disconnect();
    }
  });
});
