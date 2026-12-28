import { PrismaClient, OrderStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import crypto from "crypto";

const prisma = new PrismaClient();

const LAST_NAMES = [
  "Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng",
  "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Đinh", "Trương", "Cao", "Tô",
];

const MIDDLE_NAMES = [
  "Thị", "Minh", "Ngọc", "Thanh", "Phương", "Thảo", "Hoàng", "Khánh", "Bảo", "Quỳnh",
  "Thu", "Hồng", "Lan", "Mai", "Gia", "Anh", "Tú", "Nhật", "Yến", "Hải",
];

const FIRST_NAMES = [
  "Anh", "Linh", "Trang", "Hương", "Thảo", "Nhi", "Vy", "Ngân", "Trâm", "Huyền",
  "Diệp", "Hà", "My", "Châu", "Hân", "Quỳnh", "Tâm", "Thư", "Vân", "Yến",
  "Khang", "Minh", "Nam", "Quân", "Bảo", "Phúc", "Huy", "Khoa", "Đạt", "Tuấn",
];

const PHONE_PREFIXES = ["090", "091", "093", "094", "096", "097", "098", "032", "033", "035", "038", "070", "079", "083", "085"];

const LOCATIONS = [
  { province: "TP. Hồ Chí Minh", district: "Quận 1", ward: "Phường Bến Nghé", street: "Nguyễn Huệ" },
  { province: "TP. Hồ Chí Minh", district: "Quận 3", ward: "Phường Võ Thị Sáu", street: "Pasteur" },
  { province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "Nguyễn Văn Cừ" },
  { province: "TP. Hồ Chí Minh", district: "Quận 7", ward: "Phường Tân Phong", street: "Nguyễn Đức Cảnh" },
  { province: "TP. Hồ Chí Minh", district: "Quận Bình Thạnh", ward: "Phường 22", street: "Nguyễn Hữu Cảnh" },
  { province: "TP. Hồ Chí Minh", district: "TP. Thủ Đức", ward: "Phường Thảo Điền", street: "Xuân Thủy" },
  { province: "Hà Nội", district: "Quận Cầu Giấy", ward: "Phường Dịch Vọng", street: "Trần Thái Tông" },
  { province: "Hà Nội", district: "Quận Hoàn Kiếm", ward: "Phường Hàng Bông", street: "Hàng Bông" },
  { province: "Hà Nội", district: "Quận Đống Đa", ward: "Phường Láng Hạ", street: "Nguyễn Chí Thanh" },
  { province: "Đà Nẵng", district: "Quận Hải Châu", ward: "Phường Thạch Thang", street: "Bạch Đằng" },
  { province: "Cần Thơ", district: "Quận Ninh Kiều", ward: "Phường Xuân Khánh", street: "Đường 30/4" },
  { province: "Hải Phòng", district: "Quận Ngô Quyền", ward: "Phường Lạch Tray", street: "Lạch Tray" },
];

const REVIEW_COMMENTS_5 = [
  "Sản phẩm chính hãng, đóng gói cẩn thận, giao hàng siêu nhanh! Dùng rất êm da.",
  "Mình mua lần thứ 3 ở GlowUp rồi, chất lượng lúc nào cũng yên tâm, date xa.",
  "Kết cấu mỏng nhẹ, thấm nhanh không bị nhờn rít. Rất đáng tiền!",
  "Tư vấn nhiệt tình, sản phẩm thơm nhẹ dễ chịu, dùng 2 tuần thấy da sáng hơn hẳn.",
  "Hàng chuẩn auth 100%, check mã vạch đầy đủ. Sẽ tiếp tục ủng hộ shop.",
  "Giá tốt hơn ngoài store mà còn được tặng sample dùng thử, 10 điểm!",
  "Da mình nhạy cảm nhưng dùng loại này không hề bị kích ứng, cấp ẩm rất tốt.",
  "Đóng gói chống sốc kỹ càng, hộp nguyên vẹn không móp méo. Rất hài lòng!",
];

const REVIEW_COMMENTS_4 = [
  "Sản phẩm dùng ổn, giao hàng hơi lâu một chút nhưng đóng gói rất kỹ.",
  "Chất lượng tốt đúng mô tả, mùi hương nhẹ nhàng. Sẽ mua lại khi hết.",
  "Dùng khá thích, da mềm mịn hơn sau khoảng 1 tuần sử dụng.",
  "Hàng chính hãng, giá hợp lý khi áp thêm voucher của shop.",
];

const REVIEW_COMMENTS_3 = [
  "Sản phẩm tạm ổn, có lẽ chưa hợp hoàn toàn với loại da dầu của mình.",
  "Giao hàng đúng hẹn, chất lượng bình thường so với tầm giá.",
];

function daysAgo(days: number, hoursOffset = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(d.getHours() - hoursOffset);
  return d;
}

async function main() {
  console.log("🚀 Seeding 520 customers, 120 orders, and 150 reviews...");

  // 1. Seed 520 Customers (idempotent via unique email + skipDuplicates)
  const customerRows = [];
  for (let i = 1; i <= 520; i++) {
    const last = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const mid = MIDDLE_NAMES[(i * 7) % MIDDLE_NAMES.length];
    const first = FIRST_NAMES[(i * 11) % FIRST_NAMES.length];
    const name = `${last} ${mid} ${first}`;
    const email = `customer.${String(i).padStart(4, "0")}@glowup-demo.vn`;
    const prefix = PHONE_PREFIXES[i % PHONE_PREFIXES.length];
    const phone = `${prefix}${String(1000000 + ((i * 7919) % 8999999))}`;

    // Realistic tier & points distribution
    let tier = "bronze";
    let points = (i * 17) % 180;
    if (i % 33 === 0) {
      tier = "platinum";
      points = 2500 + ((i * 53) % 3000);
    } else if (i % 9 === 0) {
      tier = "gold";
      points = 900 + ((i * 37) % 1400);
    } else if (i % 4 === 0) {
      tier = "silver";
      points = 250 + ((i * 29) % 600);
    }

    customerRows.push({
      id: crypto.randomUUID(),
      name,
      email,
      phone,
      role: "customer" as const,
      isActive: i % 40 !== 0, // ~97.5% active
      points,
      tier,
      createdAt: daysAgo((i * 13) % 180, i % 12),
    });
  }

  const insertedUsers = await prisma.user.createMany({
    data: customerRows,
    skipDuplicates: true,
  });
  console.log(`✅ Customers created: ${insertedUsers.count} (total customers in DB: ${await prisma.user.count({ where: { role: "customer" } })})`);

  const allCustomers = await prisma.user.findMany({
    where: { role: "customer" },
    select: { id: true, name: true, phone: true },
    take: 520,
  });

  const variants = await prisma.variant.findMany({
    where: { isActive: true, stock: { gt: 2 } },
    include: { product: true },
    take: 80,
  });

  if (variants.length < 10) {
    throw new Error("Not enough active variants in database.");
  }

  // 2. Seed 120 Orders across these customers over the last 90 days
  let ordersCreated = 0;
  const statuses: OrderStatus[] = [
    "completed", "completed", "completed", "completed", "completed",
    "completed", "shipping", "processing", "pending", "cancelled",
  ];
  const methods: PaymentMethod[] = ["vietqr", "cod", "cash", "pos_card", "stripe"];

  for (let i = 1; i <= 120; i++) {
    const code = `ORD-CUS-2026-${String(i).padStart(4, "0")}`;
    const exists = await prisma.order.findUnique({ where: { code }, select: { id: true } });
    if (exists) continue;

    const cust = allCustomers[(i * 4) % allCustomers.length];
    const loc = LOCATIONS[i % LOCATIONS.length];
    const channel = i % 3 === 0 ? "pos" : "online";
    const status = channel === "pos" ? "completed" : statuses[i % statuses.length];
    const paymentMethod = channel === "pos" ? (i % 2 === 0 ? "cash" : "pos_card") : methods[i % 2];
    const paymentStatus: PaymentStatus =
      status === "completed" ? "paid" : status === "cancelled" ? "failed" : paymentMethod === "vietqr" ? "paid" : "pending";

    const v1 = variants[(i * 3) % variants.length];
    const v2 = variants[(i * 5 + 1) % variants.length];
    const qty1 = 1 + (i % 2);
    const qty2 = i % 4 === 0 ? 1 : 0;

    const price1 = Number(v1.price);
    const cost1 = Number(v1.costPrice) > 0 ? Number(v1.costPrice) : Math.round(price1 * 0.6);
    const price2 = Number(v2.price);
    const cost2 = Number(v2.costPrice) > 0 ? Number(v2.costPrice) : Math.round(price2 * 0.6);

    const subtotal = price1 * qty1 + (qty2 > 0 ? price2 * qty2 : 0);
    const shippingFee = channel === "pos" || subtotal >= 500000 ? 0 : 30000;
    const discountAmount = i % 5 === 0 ? 50000 : 0;
    const totalAmount = Math.max(0, subtotal + shippingFee - discountAmount);
    const totalCost = cost1 * qty1 + (qty2 > 0 ? cost2 * qty2 : 0);
    const createdAt = daysAgo((i * 3) % 90, i % 10);
    const completedAt = status === "completed" ? daysAgo(Math.max(0, ((i * 3) % 90) - 1)) : null;

    const itemsData = [
      {
        productId: v1.productId,
        variantId: v1.id,
        productName: v1.product.name,
        variantName: v1.name,
        imageUrl: v1.images[0] || v1.product.images[0] || "",
        price: price1,
        quantity: qty1,
        lineTotal: price1 * qty1,
        costPriceTotal: cost1 * qty1,
      },
    ];
    if (qty2 > 0) {
      itemsData.push({
        productId: v2.productId,
        variantId: v2.id,
        productName: v2.product.name,
        variantName: v2.name,
        imageUrl: v2.images[0] || v2.product.images[0] || "",
        price: price2,
        quantity: qty2,
        lineTotal: price2 * qty2,
        costPriceTotal: cost2 * qty2,
      });
    }

    await prisma.order.create({
      data: {
        code,
        userId: cust.id,
        channel,
        receiptNumber: channel === "pos" ? `POS-C-${String(i).padStart(5, "0")}` : null,
        receiverName: cust.name,
        phone: cust.phone || "0901234567",
        province: loc.province,
        district: loc.district,
        ward: loc.ward,
        street: `${10 + (i % 190)} ${loc.street}`,
        orderStatus: status,
        paymentMethod,
        paymentStatus,
        shippingProvider: channel === "online" ? (i % 2 === 0 ? "GHN" : "GHTK") : null,
        shippingStatus:
          channel === "pos" ? null : status === "completed" ? "delivered" : status === "shipping" ? "delivering" : "pending",
        trackingCode: channel === "online" ? `TRKC2026${String(i).padStart(6, "0")}` : null,
        subtotal,
        shippingFee,
        voucherCode: discountAmount > 0 ? "GLOWUP10" : "",
        discountAmount,
        totalAmount,
        totalCost,
        earnedPoints: status === "completed" ? Math.floor(totalAmount / 10000) : 0,
        completedAt,
        createdAt,
        items: { create: itemsData },
        paymentTransactions: {
          create: {
            paymentMethod,
            providerTransactionId: `TXN-${code}`,
            amount: totalAmount,
            currency: "VND",
            type: "charge",
            status: paymentStatus === "paid" ? "success" : paymentStatus === "failed" ? "failed" : "pending",
            createdAt,
          },
        },
      },
    });
    ordersCreated++;
  }
  console.log(`✅ Orders created: ${ordersCreated} (total orders in DB: ${await prisma.order.count()})`);

  // 3. Seed 150 Product Reviews from these customers
  const existingReviewCount = await prisma.review.count();
  if (existingReviewCount < 150) {
    const productIds = Array.from(new Set(variants.map((v) => v.productId)));
    const reviewRows = [];
    for (let i = 0; i < 150; i++) {
      const cust = allCustomers[(i * 3 + 1) % allCustomers.length];
      const productId = productIds[i % productIds.length];
      const rating = i % 15 === 0 ? 3 : i % 4 === 0 ? 4 : 5;
      const commentPool =
        rating === 5 ? REVIEW_COMMENTS_5 : rating === 4 ? REVIEW_COMMENTS_4 : REVIEW_COMMENTS_3;
      const comment = commentPool[i % commentPool.length];
      reviewRows.push({
        id: crypto.randomUUID(),
        productId,
        userId: cust.id,
        rating,
        comment,
        isApproved: true,
        createdAt: daysAgo((i * 2) % 90, i % 8),
      });
    }
    await prisma.review.createMany({ data: reviewRows });

    // Recalculate ratingAvg & reviewCount for reviewed products
    const aggregates = await prisma.review.groupBy({
      by: ["productId"],
      where: { isApproved: true },
      _count: { id: true },
      _avg: { rating: true },
    });

    for (const agg of aggregates) {
      await prisma.product.update({
        where: { id: agg.productId },
        data: {
          reviewCount: agg._count.id,
          ratingAvg: Math.round((agg._avg.rating || 0) * 10) / 10,
        },
      });
    }
    console.log(`✅ Reviews seeded: 150 (total reviews in DB: ${await prisma.review.count()})`);
  } else {
    console.log(`ℹ️ Reviews already seeded (${existingReviewCount} total)`);
  }

  console.log("🎉 Customer & activity seeding complete!");
}

main()
  .catch((err) => {
    console.error("❌ Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
