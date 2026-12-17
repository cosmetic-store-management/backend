import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const brand = await prisma.brand.upsert({
    where: { slug: "glowup" },
    update: {},
    create: { name: "GlowUp Demo", slug: "glowup" },
  });
  const category = await prisma.category.upsert({
    where: { slug: "serum" },
    update: {},
    create: { name: "Serum", slug: "serum" },
  });
  const product = await prisma.product.upsert({
    where: { slug: "demo-vitamin-c-serum" },
    update: {},
    create: {
      name: "Demo Vitamin C Serum",
      slug: "demo-vitamin-c-serum",
      brandId: brand.id,
      categoryId: category.id,
      description: "Seed product for the FEFO and return lifecycle demo.",
    },
  });
  const variant = await prisma.variant.upsert({
    where: { sku: "DEMO-VITC-30" },
    update: {},
    create: {
      productId: product.id,
      name: "30ml",
      sku: "DEMO-VITC-30",
      price: 250000,
      costPrice: 40000,
      stock: 15,
    },
  });
  await prisma.batch.upsert({
    where: { id: "demo-batch-old" },
    update: { remainingQty: 5 },
    create: {
      id: "demo-batch-old",
      variantId: variant.id,
      batchCode: "DEMO-OLD",
      importPrice: 40000,
      originalQty: 5,
      remainingQty: 5,
      expiryDate: new Date("2090-01-01"),
    },
  });
  await prisma.batch.upsert({
    where: { id: "demo-batch-fresh" },
    update: { remainingQty: 10 },
    create: {
      id: "demo-batch-fresh",
      variantId: variant.id,
      batchCode: "DEMO-FRESH",
      importPrice: 50000,
      originalQty: 10,
      remainingQty: 10,
      expiryDate: new Date("2091-01-01"),
    },
  });
  console.log(`Seeded FEFO demo variant ${variant.sku}`);
}

main().finally(() => prisma.$disconnect());

