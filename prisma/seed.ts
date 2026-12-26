import fs from "fs";
import path from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

interface DatasetItem {
  code: string;
  name: string;
  brand: string;
  category: string;
  quantity: string;
  image: string;
  images?: string[];
  description: string;
  price: number;
  costPrice: number;
}

function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function main() {
  const datasetPath = path.join(process.cwd(), "prisma", "dataset.json");
  const raw: DatasetItem[] = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
  console.log(`Loaded ${raw.length} products from dataset.json`);

  // 1. Users (Admin, Staff POS, Customers)
  const adminHash = await bcrypt.hash("Admin@123", 10);
  const userHash = await bcrypt.hash("User@123", 10);

  const ownerHash = await bcrypt.hash("123456", 10);
  await prisma.user.upsert({
    where: { email: "admin@gmail.com" },
    update: { passwordHash: ownerHash, role: "owner", isActive: true },
    create: {
      name: "Admin",
      email: "admin@gmail.com",
      passwordHash: ownerHash,
      phone: "0901000000",
      role: "owner",
      points: 0,
      tier: "platinum",
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@glowup.vn" },
    update: {},
    create: {
      name: "GlowUp Admin",
      email: "admin@glowup.vn",
      passwordHash: adminHash,
      phone: "0901000001",
      role: "admin",
      points: 0,
      tier: "platinum",
    },
  });

  const staff = await prisma.user.upsert({
    where: { email: "staff@glowup.vn" },
    update: {},
    create: {
      name: "Nguyễn Minh Anh (POS)",
      email: "staff@glowup.vn",
      passwordHash: adminHash,
      phone: "0901000002",
      role: "staff",
      points: 0,
      tier: "gold",
    },
  });

  const customer1 = await prisma.user.upsert({
    where: { email: "customer1@glowup.vn" },
    update: {},
    create: {
      name: "Trần Thảo Vy",
      email: "customer1@glowup.vn",
      passwordHash: userHash,
      phone: "0909123456",
      role: "customer",
      points: 1250,
      tier: "gold",
    },
  });

  const customer2 = await prisma.user.upsert({
    where: { email: "customer2@glowup.vn" },
    update: {},
    create: {
      name: "Lê Hoàng Nam",
      email: "customer2@glowup.vn",
      passwordHash: userHash,
      phone: "0909654321",
      role: "customer",
      points: 350,
      tier: "silver",
    },
  });

  // 2. Brands & Categories
  const brandNames = [...new Set(raw.map((r) => r.brand))];
  const categoryNames = [...new Set(raw.map((r) => r.category))];

  const brandDomains: Record<string, string> = {
    "la-roche-posay": "laroche-posay.com",
    "cerave": "cerave.com",
    "bioderma": "bioderma.com",
    "avene": "eau-thermale-avene.com",
    "vichy": "vichy.com",
    "eucerin": "eucerin.com",
    "the-ordinary": "theordinary.com",
    "neutrogena": "neutrogena.com",
    "garnier": "garnierusa.com",
    "nivea": "nivea.com",
    "yves-rocher": "yves-rocher.com",
    "l-oreal-paris": "lorealparisusa.com",
  };

  await prisma.brand.createMany({
    data: brandNames.map((name) => {
      const s = slugify(name);
      return {
        name,
        slug: s,
        logoUrl: brandDomains[s] ? `https://www.google.com/s2/favicons?domain=${brandDomains[s]}&sz=128` : null,
        description: `Official ${name} cosmetics collection.`,
      };
    }),
    skipDuplicates: true,
  });

  const parentCategories = [
    { name: "Skincare", slug: "skincare", children: ["cleanser", "toner-mist", "serum", "moisturizer-cream", "mask-exfoliator"] },
    { name: "Sun Care", slug: "sun-care", children: ["sunscreen"] },
    { name: "Lip & Body", slug: "lip-body", children: ["lip-care"] },
    { name: "Hair", slug: "hair", children: ["hair-care"] },
  ];

  await prisma.category.createMany({
    data: parentCategories.map((p) => ({ name: p.name, slug: p.slug, description: `${p.name} collection.` })),
    skipDuplicates: true,
  });
  const parentCatMap = new Map((await prisma.category.findMany({ where: { slug: { in: parentCategories.map((p) => p.slug) } } })).map((c) => [c.slug, c.id]));

  await prisma.category.createMany({
    data: categoryNames.map((name) => {
      const s = slugify(name);
      const parentSlug = parentCategories.find((p) => p.children.includes(s))?.slug;
      return {
        name,
        slug: s,
        parentId: parentSlug ? parentCatMap.get(parentSlug) ?? null : null,
        description: `${name} products.`,
      };
    }),
    skipDuplicates: true,
  });

  const brandMap = new Map((await prisma.brand.findMany()).map((b) => [b.name, b.id]));
  const categoryMap = new Map((await prisma.category.findMany()).map((c) => [c.name, c.id]));

  // 3. Group barcodes into Parent Products + Variants + FEFO Batches
  function getGroupKey(item: DatasetItem): string {
    const clean = item.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(new RegExp(slugify(item.brand).replace(/-/g, "[\\s'-]*"), "gi"), " ")
      .replace(/\b\d+(\.\d+)?\s*(ml|l|g|kg|oz|fl\.?\s*oz|pcs|st|pack|x\d+)\b/gi, " ")
      .replace(/\b\d+(\.\d+)?[a-z]{1,2}\b/gi, " ") // shade codes like 2.R, 6.5D, 1N, 3C
      .replace(/[-–—:|/].*$/, " ") // strip trailing shade/edition after dash/colon
      .replace(/[^a-z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // Use first 2 meaningful words as product line key so all shades/sizes group under 1 parent product
    const words = clean.split(" ").filter((w) => w.length > 1).slice(0, 2);
    const base = words.join(" ") || slugify(item.name);
    return `${item.brand}::${base}`;
  }

  function buildVariantLabel(item: DatasetItem, parentName: string, idx: number): string {
    const diff = item.name.replace(parentName, "").replace(/^[\s\-–—:|/]+/, "").trim();
    const qty = item.quantity && item.quantity !== "Standard" ? item.quantity : "";
    if (diff && qty && !diff.toLowerCase().includes(qty.toLowerCase())) {
      return `${diff} (${qty})`.slice(0, 60);
    }
    return (diff || qty || `Option ${idx + 1}`).slice(0, 60);
  }

  const groups = new Map<string, DatasetItem[]>();
  for (const item of raw) {
    const key = getGroupKey(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }

  const productRows = [];
  const variantRows = [];
  const batchRows = [];
  const usedSlugs = new Set<string>();

  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;

  let groupIndex = 0;
  for (const [, groupItems] of groups) {
    const productId = crypto.randomUUID();
    // Pick shortest clean name as parent product name, richest description
    const sortedByLen = [...groupItems].sort((a, b) => a.name.length - b.name.length);
    const primary = sortedByLen[0];
    const richestDesc =
      [...groupItems].sort((a, b) => (b.description?.length || 0) - (a.description?.length || 0))[0]
        ?.description || primary.description;

    let slug = `${slugify(primary.name)}-${primary.code.slice(-5)}`;
    if (usedSlugs.has(slug)) slug = `${slug}-${groupIndex}`;
    usedSlugs.add(slug);

    const productImages = [...new Set(groupItems.flatMap((g) => (g.images?.length ? g.images : [g.image])))].slice(0, 6);

    productRows.push({
      id: productId,
      name: primary.name,
      slug,
      description: richestDesc,
      brandId: brandMap.get(primary.brand) ?? null,
      categoryId: categoryMap.get(primary.category) ?? null,
      images: productImages,
      isActive: true,
      ratingAvg: Number((4.2 + (groupIndex % 8) * 0.1).toFixed(1)),
      reviewCount: groupIndex < 20 ? 2 : 0,
    });

    const usedVarNames = new Set<string>();
    for (let vi = 0; vi < groupItems.length; vi++) {
      const item = groupItems[vi];
      const variantId = crypto.randomUUID();
      let varName = buildVariantLabel(item, primary.name, vi);
      if (usedVarNames.has(varName)) varName = `${varName} #${vi + 1}`;
      usedVarNames.add(varName);

      const stockQty = 20 + ((groupIndex + vi) % 45);
      const oldBatchQty = Math.min(8, stockQty);
      const freshBatchQty = stockQty - oldBatchQty;

      variantRows.push({
        id: variantId,
        productId,
        name: varName,
        sku: `GU-${item.code}`,
        price: item.price,
        costPrice: item.costPrice,
        stock: stockQty,
        minStock: 5,
        images: item.images?.length ? item.images : [item.image],
        isActive: true,
      });

      const oldExpiry =
        groupIndex < 25 && vi === 0
          ? new Date(now + (15 + (groupIndex % 25)) * DAY)
          : new Date(now + (180 + ((groupIndex + vi) % 180)) * DAY);
      batchRows.push({
        variantId,
        batchCode: `B-${item.code.slice(-6)}-A`,
        importPrice: item.costPrice,
        originalQty: oldBatchQty,
        remainingQty: oldBatchQty,
        expiryDate: oldExpiry,
      });

      if (freshBatchQty > 0) {
        batchRows.push({
          variantId,
          batchCode: `B-${item.code.slice(-6)}-B`,
          importPrice: item.costPrice,
          originalQty: freshBatchQty,
          remainingQty: freshBatchQty,
          expiryDate: new Date(now + (450 + ((groupIndex + vi) % 200)) * DAY),
        });
      }
    }
    groupIndex++;
  }

  // Insert in chunks of 500
  const CHUNK = 500;
  for (let i = 0; i < productRows.length; i += CHUNK) {
    await prisma.product.createMany({ data: productRows.slice(i, i + CHUNK), skipDuplicates: true });
  }
  for (let i = 0; i < variantRows.length; i += CHUNK) {
    await prisma.variant.createMany({ data: variantRows.slice(i, i + CHUNK), skipDuplicates: true });
  }
  for (let i = 0; i < batchRows.length; i += CHUNK) {
    await prisma.batch.createMany({ data: batchRows.slice(i, i + CHUNK), skipDuplicates: true });
  }

  // 4. Suppliers
  await prisma.supplier.createMany({
    data: [
      { name: "L'Oréal Vietnam Distribution", contactName: "Nguyễn Văn Hùng", phone: "02838112233", email: "supply@loreal-vn.example" },
      { name: "NAOS Bioderma Vietnam", contactName: "Trần Thị Lan", phone: "02838223344", email: "orders@naos-vn.example" },
      { name: "Beiersdorf Skincare VN", contactName: "Phạm Quốc Bảo", phone: "02838334455", email: "b2b@beiersdorf-vn.example" },
    ],
    skipDuplicates: true,
  });

  // 5. Vouchers
  await prisma.voucher.createMany({
    data: [
      {
        code: "GLOWUP10",
        discountType: "percentage",
        discountValue: 10,
        minOrderValue: 300000,
        maxDiscountAmount: 100000,
        usageLimit: 500,
        startDate: new Date(now - 7 * DAY),
        endDate: new Date(now + 60 * DAY),
      },
      {
        code: "WELCOME50K",
        discountType: "fixed",
        discountValue: 50000,
        minOrderValue: 400000,
        usageLimit: 300,
        startDate: new Date(now - 7 * DAY),
        endDate: new Date(now + 60 * DAY),
      },
      {
        code: "SKINCARE15",
        discountType: "percentage",
        discountValue: 15,
        minOrderValue: 800000,
        maxDiscountAmount: 200000,
        usageLimit: 200,
        startDate: new Date(now - 7 * DAY),
        endDate: new Date(now + 45 * DAY),
      },
    ],
    skipDuplicates: true,
  });

  // 6. Active Flash Sale (8 distinct products)
  const rawSampleVariants = await prisma.variant.findMany({
    take: 60,
    include: { product: true },
    orderBy: { createdAt: "asc" },
  });
  const seenProdIds = new Set<string>();
  const sampleVariants = rawSampleVariants.filter((v) => {
    if (seenProdIds.has(v.productId)) return false;
    seenProdIds.add(v.productId);
    return true;
  });

  const existingFlash = await prisma.flashSale.findFirst({ where: { name: "GlowUp Mega Flash Sale" } });
  if (!existingFlash && sampleVariants.length >= 8) {
    await prisma.flashSale.create({
      data: {
        name: "GlowUp Mega Flash Sale",
        startTime: new Date(now - 2 * 3600 * 1000),
        endTime: new Date(now + 48 * 3600 * 1000),
        isActive: true,
        items: {
          create: sampleVariants.slice(0, 8).map((v) => ({
            variantId: v.id,
            salePrice: Math.round((Number(v.price) * 0.8) / 1000) * 1000,
            stockLimit: 20,
            soldCount: 4,
          })),
        },
      },
    });
  }

  // 7. Sample Orders (Online & POS) for Dashboard Revenue/COGS charts
  const existingOrders = await prisma.order.count();
  if (existingOrders === 0 && sampleVariants.length >= 10) {
    const statuses: Array<"completed" | "shipping" | "processing" | "pending"> = [
      "completed", "completed", "completed", "completed", "completed",
      "completed", "shipping", "processing", "pending", "completed",
    ];
    for (let i = 0; i < 10; i++) {
      const v = sampleVariants[i];
      const qty = 1 + (i % 3);
      const price = Number(v.price);
      const cost = Number(v.costPrice);
      const subtotal = price * qty;
      const isPos = i % 3 === 0;
      const createdAt = new Date(now - (10 - i) * DAY);
      const status = statuses[i];

      await prisma.order.create({
        data: {
          code: `GU${20261200 + i}`,
          userId: i % 2 === 0 ? customer1.id : customer2.id,
          creatorId: isPos ? staff.id : null,
          channel: isPos ? "pos" : "online",
          receiverName: i % 2 === 0 ? customer1.name : customer2.name,
          phone: i % 2 === 0 ? "0909123456" : "0909654321",
          province: "TP. Hồ Chí Minh",
          district: "Quận 1",
          ward: "Phường Bến Nghé",
          street: "123 Nguyễn Huệ",
          orderStatus: status,
          paymentMethod: isPos ? "cash" : "vietqr",
          paymentStatus: status === "pending" ? "pending" : "paid",
          subtotal,
          shippingFee: isPos ? 0 : 30000,
          totalAmount: subtotal + (isPos ? 0 : 30000),
          totalCost: cost * qty,
          completedAt: status === "completed" ? createdAt : null,
          createdAt,
          items: {
            create: [
              {
                productId: v.productId,
                variantId: v.id,
                productName: v.product.name,
                variantName: v.name,
                imageUrl: v.images[0] || "",
                price,
                quantity: qty,
                lineTotal: subtotal,
                costPriceTotal: cost * qty,
              },
            ],
          },
        },
      });
    }
  }

  // 8. Sample Verified Reviews
  const existingReviews = await prisma.review.count();
  if (existingReviews === 0 && sampleVariants.length >= 10) {
    const comments = [
      "Sản phẩm chính hãng, dùng rất dịu nhẹ cho da nhạy cảm!",
      "Giao hàng nhanh, đóng gói cẩn thận, hạn sử dụng còn xa.",
      "Chất kem thấm nhanh, không gây nhờn rít, sẽ mua lại.",
      "Hiệu quả rõ rệt sau 2 tuần sử dụng, rất đáng tiền.",
    ];
    await prisma.review.createMany({
      data: sampleVariants.slice(0, 12).map((v, idx) => ({
        productId: v.productId,
        userId: idx % 2 === 0 ? customer1.id : customer2.id,
        rating: idx % 3 === 0 ? 4 : 5,
        comment: comments[idx % comments.length],
        isApproved: true,
      })),
    });
  }

  // 9. Store Settings
  await prisma.setting.upsert({
    where: { key: "general" },
    update: {},
    create: {
      key: "general",
      value: {
        storeName: "GlowUp Cosmetics",
        seoTitle: "GlowUp Cosmetics — Dược Mỹ Phẩm Chính Hãng",
        seoDescription: "Hệ thống phân phối dược mỹ phẩm chính hãng chuẩn FEFO.",
        hotline: "1900 6868",
        email: "support@glowup.vn",
      },
    },
  });

  const [pCount, vCount, bCount, oCount] = await Promise.all([
    prisma.product.count(),
    prisma.variant.count(),
    prisma.batch.count(),
    prisma.order.count(),
  ]);
  console.log(`SEED DONE -> Products: ${pCount}, Variants: ${vCount}, Batches: ${bCount}, Orders: ${oCount}`);
  console.log(`Accounts -> Admin: ${admin.email} / Admin@123 | Staff: ${staff.email} / Admin@123 | Customer: ${customer1.email} / User@123`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
