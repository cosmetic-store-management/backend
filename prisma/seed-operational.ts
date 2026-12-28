import { PrismaClient, OrderStatus, PaymentMethod, PaymentStatus, PosShiftStatus, ReturnStatus } from "@prisma/client";

const prisma = new PrismaClient();

function daysAgo(days: number, hoursOffset = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(d.getHours() - hoursOffset);
  return d;
}

async function main() {
  console.log("🚀 Seeding realistic operational data...");

  // 1. Update general_settings with bank info, logo, favicon, and social links
  const existingSetting = await prisma.setting.findUnique({ where: { key: "general_settings" } });
  if (existingSetting && typeof existingSetting.value === "object" && existingSetting.value !== null) {
    const raw = existingSetting.value as Record<string, any>;
    const inner = raw.value && typeof raw.value === "object" ? raw.value : raw;
    const updatedInner = {
      ...inner,
      logoUrl: inner.logoUrl || "/logo.png",
      favicon: inner.favicon || "/logo.png",
      bankName: inner.bankName || "Vietcombank (VCB)",
      bankAccountName: inner.bankAccountName || "CONG TY TNHH GLOWUP COSMETICS",
      bankAccountNumber: inner.bankAccountNumber || "1028492019",
      bankQrCodeUrl: inner.bankQrCodeUrl || "https://img.vietqr.io/image/VCB-1028492019-compact2.png",
      facebookUrl: inner.facebookUrl || "https://facebook.com/glowupcosmetics.vn",
      instagramUrl: inner.instagramUrl || "https://instagram.com/glowupcosmetics.vn",
      tiktokUrl: inner.tiktokUrl || "https://tiktok.com/@glowupcosmetics.vn",
      zaloUrl: inner.zaloUrl || "https://zalo.me/0901234567",
    };
    await prisma.setting.update({
      where: { key: "general_settings" },
      data: { value: raw.value ? { ...raw, value: updatedInner } : updatedInner },
    });
    console.log("✅ Updated general_settings (bank info, logo, social links)");
  }

  // Fetch existing admin/staff and customers
  const users = await prisma.user.findMany();
  const adminUser =
    users.find((u) => u.role === "admin" || u.role === "owner" || u.role === "manager") || users[0];
  const staffUser = users.find((u) => u.role === "staff") || adminUser;
  const customers = users.filter((u) => u.role === "customer");
  const primaryCustomer = customers[0] || adminUser;

  if (!adminUser) {
    throw new Error("No users found in database. Please run base seed first.");
  }

  // 2. Seed additional Suppliers
  const newSuppliers = [
    {
      name: "Shiseido Cosmetics Vietnam Co., Ltd",
      contactName: "Trần Minh Quân",
      phone: "02838227788",
      email: "distribution@shiseido.vn",
      address: "Tầng 12, Saigon Centre, 65 Lê Lợi, Quận 1, TP.HCM",
    },
    {
      name: "Amorepacific Vietnam Co., Ltd",
      contactName: "Nguyễn Thảo Vy",
      phone: "02839104567",
      email: "b2b@amorepacific.vn",
      address: "Tầng 8, Pearl Plaza, 561A Điện Biên Phủ, Bình Thạnh, TP.HCM",
    },
    {
      name: "Rohto-Mentholatum Vietnam",
      contactName: "Lê Hoàng Nam",
      phone: "02743743355",
      email: "sales@rohto.com.vn",
      address: "16 VSIP Đường số 5, Thuận An, Bình Dương",
    },
    {
      name: "Estée Lauder Vietnam Co., Ltd",
      contactName: "Phạm Lan Hương",
      phone: "02838239900",
      email: "partner@esteelauder.vn",
      address: "Tầng 15, Bitexco Financial Tower, Quận 1, TP.HCM",
    },
    {
      name: "Unilever Vietnam International",
      contactName: "Đỗ Quốc Bảo",
      phone: "02854135686",
      email: "beauty.trade@unilever.com",
      address: "156 Nguyễn Lương Bằng, Quận 7, TP.HCM",
    },
  ];

  for (const s of newSuppliers) {
    const exists = await prisma.supplier.findFirst({ where: { name: s.name } });
    if (!exists) {
      await prisma.supplier.create({ data: s });
    }
  }
  const allSuppliers = await prisma.supplier.findMany();
  console.log(`✅ Suppliers ready (${allSuppliers.length} total)`);

  // 3. Seed additional Vouchers
  const newVouchers = [
    {
      code: "GLOWUP10",
      discountType: "percentage",
      discountValue: 10,
      minOrderValue: 300000,
      maxDiscountAmount: 100000,
      usageLimit: 500,
      usedCount: 84,
      startDate: daysAgo(30),
      endDate: daysAgo(-60),
      isActive: true,
    },
    {
      code: "NEWMEMBER50K",
      discountType: "fixed",
      discountValue: 50000,
      minOrderValue: 250000,
      maxDiscountAmount: 50000,
      usageLimit: 300,
      usedCount: 112,
      startDate: daysAgo(45),
      endDate: daysAgo(-45),
      isActive: true,
    },
    {
      code: "VIP200K",
      discountType: "fixed",
      discountValue: 200000,
      minOrderValue: 1500000,
      maxDiscountAmount: 200000,
      usageLimit: 100,
      usedCount: 19,
      startDate: daysAgo(20),
      endDate: daysAgo(-30),
      isActive: true,
    },
    {
      code: "FREESHIP30",
      discountType: "fixed",
      discountValue: 30000,
      minOrderValue: 200000,
      maxDiscountAmount: 30000,
      usageLimit: 1000,
      usedCount: 245,
      startDate: daysAgo(60),
      endDate: daysAgo(-90),
      isActive: true,
    },
    {
      code: "SUMMER2026",
      discountType: "percentage",
      discountValue: 15,
      minOrderValue: 500000,
      maxDiscountAmount: 150000,
      usageLimit: 200,
      usedCount: 200,
      startDate: daysAgo(90),
      endDate: daysAgo(15),
      isActive: false,
    },
  ];

  for (const v of newVouchers) {
    await prisma.voucher.upsert({
      where: { code: v.code },
      update: {},
      create: v,
    });
  }
  console.log("✅ Vouchers seeded");

  // Fetch sample active variants with products
  const variants = await prisma.variant.findMany({
    where: { isActive: true, stock: { gt: 5 } },
    include: { product: true },
    take: 40,
  });

  if (variants.length < 10) {
    throw new Error("Not enough active variants in database to seed operational records.");
  }

  // 4. Seed Goods Receipts (8 receipts over last 60 days)
  for (let i = 1; i <= 8; i++) {
    const code = `GR-2026-${String(i).padStart(4, "0")}`;
    const exists = await prisma.goodsReceipt.findUnique({ where: { code } });
    if (exists) continue;

    const supplier = allSuppliers[(i - 1) % allSuppliers.length];
    const receiptVariants = variants.slice((i - 1) * 3, (i - 1) * 3 + 3);
    const createdAt = daysAgo(60 - i * 6);

    let totalAmount = 0;
    const batchData = receiptVariants.map((v, idx) => {
      const importPrice = Number(v.costPrice) > 0 ? Number(v.costPrice) : Math.round(Number(v.price) * 0.6);
      const qty = 20 + ((i + idx) % 4) * 10;
      totalAmount += importPrice * qty;
      return {
        variantId: v.id,
        batchCode: `LOT-${code}-${idx + 1}`,
        manufactureDate: daysAgo(120 + idx * 10),
        expiryDate: daysAgo(-(365 + idx * 90)),
        importPrice,
        originalQty: qty,
        remainingQty: Math.max(5, qty - (i % 5) * 3),
        createdAt,
      };
    });

    await prisma.goodsReceipt.create({
      data: {
        code,
        supplierId: supplier.id,
        totalAmount,
        note: `Nhập hàng định kỳ đợt ${i} từ ${supplier.name}`,
        creatorId: adminUser.id,
        createdAt,
        batches: {
          create: batchData,
        },
      },
    });
  }
  console.log("✅ GoodsReceipts seeded (8 receipts)");

  // 5. Seed Stocktakes (4 sheets over last 45 days)
  const stocktakeNotes = [
    "Kiểm kho định kỳ cuối tháng — khớp số liệu thực tế",
    "Kiểm kê đột xuất nhóm serum & kem chống nắng — phát hiện lệch 1 chai hư hỏng nhẹ",
    "Kiểm kê kho trước đợt Flash Sale — điều chỉnh tồn kho thực tế",
    "Kiểm kho định kỳ tuần này — chênh lệch nhỏ ở quầy trưng bày",
  ];

  for (let i = 1; i <= 4; i++) {
    const code = `ST-2026-${String(i).padStart(4, "0")}`;
    const exists = await prisma.stocktake.findUnique({ where: { code } });
    if (exists) continue;

    const sheetVariants = variants.slice(i * 4, i * 4 + 4);
    const variances = i === 1 ? [0, 0, 0, 0] : [0, -1, 0, i % 2 === 0 ? 1 : -2];
    const items = sheetVariants.map((v, idx) => {
      const variance = variances[idx] ?? 0;
      const actualQty = Math.max(0, v.stock + variance);
      return {
        variantId: v.id,
        systemQty: v.stock,
        actualQty,
        variance: actualQty - v.stock,
      };
    });
    const totalVarianceQty = items.reduce((sum, it) => sum + it.variance, 0);

    await prisma.stocktake.create({
      data: {
        code,
        creatorId: adminUser.id,
        totalVarianceQty,
        note: stocktakeNotes[i - 1],
        createdAt: daysAgo(45 - i * 10),
        items: { create: items },
      },
    });
  }
  console.log("✅ Stocktakes seeded (4 sheets)");

  // 6. Seed POS Shifts (6 shifts over last 7 days: 5 closed/reconciled, 1 open today)
  const createdShifts: { id: string; code: string; openedAt: Date }[] = [];
  for (let i = 1; i <= 6; i++) {
    const code = `SHIFT-2026-${String(i).padStart(4, "0")}`;
    const existing = await prisma.posShift.findUnique({ where: { code } });
    if (existing) {
      createdShifts.push({ id: existing.id, code: existing.code, openedAt: existing.openedAt });
      continue;
    }

    const isToday = i === 6;
    const openedAt = isToday ? daysAgo(0, 4) : daysAgo(7 - i, 10);
    const closedAt = isToday ? null : daysAgo(7 - i, 2);
    const openingCash = 2000000;
    const cashSales = isToday ? 0 : (1500000 + i * 450000);
    const expectedCash = isToday ? null : openingCash + cashSales;
    const variance = isToday ? null : (i === 4 ? -10000 : 0);
    const actualCash = expectedCash !== null && variance !== null ? expectedCash + variance : null;
    const status: PosShiftStatus = isToday ? "open" : i <= 3 ? "reconciled" : "closed";

    const shift = await prisma.posShift.create({
      data: {
        code,
        operatorId: staffUser.id,
        openedAt,
        closedAt,
        openingCash,
        expectedCash,
        actualCash,
        variance,
        status,
        closingNote: isToday
          ? null
          : variance === 0
          ? "Bàn giao ca khớp tiền mặt 100%"
          : "Lệch nhẹ 10,000đ tiền thối lẻ, đã đối soát",
      },
    });
    createdShifts.push({ id: shift.id, code: shift.code, openedAt: shift.openedAt });
  }
  console.log(`✅ PosShifts seeded (${createdShifts.length} shifts)`);

  // 7. Seed 20 Realistic Orders (online + pos) over last 30 days + PaymentTransactions + OrderActivities
  const orderConfigs: Array<{
    days: number;
    channel: "online" | "pos";
    status: OrderStatus;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    receiver: string;
    phone: string;
    province: string;
    district: string;
    ward: string;
    street: string;
  }> = [
    { days: 28, channel: "online", status: "completed", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Nguyễn Minh Thư", phone: "0903112233", province: "TP. Hồ Chí Minh", district: "Quận 1", ward: "Phường Bến Nghé", street: "45 Đồng Khởi" },
    { days: 26, channel: "pos", status: "completed", paymentMethod: "cash", paymentStatus: "paid", receiver: "Khách lẻ tại quầy", phone: "0909887766", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
    { days: 24, channel: "online", status: "completed", paymentMethod: "cod", paymentStatus: "paid", receiver: "Trần Thị Mai Anh", phone: "0912345678", province: "Hà Nội", district: "Quận Cầu Giấy", ward: "Phường Dịch Vọng", street: "88 Trần Thái Tông" },
    { days: 22, channel: "online", status: "returned", paymentMethod: "vietqr", paymentStatus: "refunded", receiver: "Lê Phương Linh", phone: "0987654321", province: "TP. Hồ Chí Minh", district: "Quận 3", ward: "Phường Võ Thị Sáu", street: "210 Pasteur" },
    { days: 20, channel: "pos", status: "completed", paymentMethod: "pos_card", paymentStatus: "paid", receiver: "Phạm Ngọc Hân", phone: "0938111222", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
    { days: 18, channel: "online", status: "completed", paymentMethod: "stripe", paymentStatus: "paid", receiver: "Võ Hoàng Yến", phone: "0977334455", province: "Đà Nẵng", district: "Quận Hải Châu", ward: "Phường Thạch Thang", street: "12 Bạch Đằng" },
    { days: 16, channel: "online", status: "completed", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Đặng Thu Thảo", phone: "0908556677", province: "TP. Hồ Chí Minh", district: "Quận 7", ward: "Phường Tân Phong", street: "105 Nguyễn Đức Cảnh" },
    { days: 14, channel: "pos", status: "completed", paymentMethod: "cash", paymentStatus: "paid", receiver: "Bùi Khánh Huyền", phone: "0918990011", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
    { days: 12, channel: "online", status: "cancelled", paymentMethod: "cod", paymentStatus: "failed", receiver: "Hoàng Gia Bảo", phone: "0966223344", province: "Cần Thơ", district: "Quận Ninh Kiều", ward: "Phường Xuân Khánh", street: "34 Đường 30/4" },
    { days: 10, channel: "online", status: "completed", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Ngô Thanh Vân", phone: "0902445566", province: "TP. Hồ Chí Minh", district: "Quận Bình Thạnh", ward: "Phường 22", street: "208 Nguyễn Hữu Cảnh" },
    { days: 8, channel: "pos", status: "completed", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Lý Mỹ Kỳ", phone: "0933778899", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
    { days: 6, channel: "online", status: "completed", paymentMethod: "cod", paymentStatus: "paid", receiver: "Đinh Ngọc Diệp", phone: "0944112299", province: "Hà Nội", district: "Quận Hoàn Kiếm", ward: "Phường Hàng Bông", street: "19 Hàng Bông" },
    { days: 5, channel: "online", status: "completed", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Trương Quỳnh Anh", phone: "0919554433", province: "TP. Hồ Chí Minh", district: "TP. Thủ Đức", ward: "Phường Thảo Điền", street: "68 Xuân Thủy" },
    { days: 4, channel: "pos", status: "completed", paymentMethod: "cash", paymentStatus: "paid", receiver: "Phan Thị Kim Ngân", phone: "0907665544", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
    { days: 3, channel: "online", status: "shipping", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Huỳnh Bảo Ngọc", phone: "0988112200", province: "TP. Hồ Chí Minh", district: "Quận 10", ward: "Phường 12", street: "11 Sư Vạn Hạnh" },
    { days: 2, channel: "online", status: "shipping", paymentMethod: "cod", paymentStatus: "pending", receiver: "Cao Thái Hà", phone: "0932009988", province: "Hải Phòng", district: "Quận Ngô Quyền", ward: "Phường Lạch Tray", street: "92 Lạch Tray" },
    { days: 1, channel: "pos", status: "completed", paymentMethod: "pos_card", paymentStatus: "paid", receiver: "Tô Minh Nguyệt", phone: "0905123789", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
    { days: 1, channel: "online", status: "processing", paymentMethod: "vietqr", paymentStatus: "paid", receiver: "Vũ Ngọc Châm", phone: "0913456987", province: "TP. Hồ Chí Minh", district: "Quận Phú Nhuận", ward: "Phường 9", street: "120 Phan Xích Long" },
    { days: 0, channel: "online", status: "pending", paymentMethod: "cod", paymentStatus: "pending", receiver: "Dương Hoàng Yến", phone: "0978654123", province: "Hà Nội", district: "Quận Đống Đa", ward: "Phường Láng Hạ", street: "54 Nguyễn Chí Thanh" },
    { days: 0, channel: "pos", status: "completed", paymentMethod: "cash", paymentStatus: "paid", receiver: "Khách mua tại quầy", phone: "0901223344", province: "TP. Hồ Chí Minh", district: "Quận 5", ward: "Phường 2", street: "123 Nguyễn Văn Cừ" },
  ];

  const seededOrders: Array<{ id: string; code: string; status: OrderStatus; totalAmount: number; userId: string | null }> = [];

  for (let i = 0; i < orderConfigs.length; i++) {
    const cfg = orderConfigs[i];
    const code = `ORD-OPS-2026-${String(i + 1).padStart(4, "0")}`;
    const existing = await prisma.order.findUnique({ where: { code } });
    if (existing) {
      seededOrders.push({
        id: existing.id,
        code: existing.code,
        status: existing.orderStatus,
        totalAmount: Number(existing.totalAmount),
        userId: existing.userId,
      });
      continue;
    }

    const v1 = variants[(i * 2) % variants.length];
    const v2 = variants[(i * 2 + 1) % variants.length];
    const qty1 = 1 + (i % 2);
    const qty2 = 1;
    const price1 = Number(v1.price);
    const price2 = Number(v2.price);
    const cost1 = Number(v1.costPrice) > 0 ? Number(v1.costPrice) : Math.round(price1 * 0.6);
    const cost2 = Number(v2.costPrice) > 0 ? Number(v2.costPrice) : Math.round(price2 * 0.6);

    const subtotal = price1 * qty1 + price2 * qty2;
    const shippingFee = cfg.channel === "pos" ? 0 : subtotal >= 500000 ? 0 : 30000;
    const discountAmount = i % 3 === 0 ? 50000 : 0;
    const totalAmount = Math.max(0, subtotal + shippingFee - discountAmount);
    const totalCost = cost1 * qty1 + cost2 * qty2;
    const earnedPoints = cfg.status === "completed" ? Math.floor(totalAmount / 10000) : 0;

    const createdAt = daysAgo(cfg.days, (i % 6) + 1);
    const completedAt = cfg.status === "completed" ? daysAgo(Math.max(0, cfg.days - 1)) : null;
    const customer = customers.length > 0 ? customers[i % customers.length] : primaryCustomer;
    const posShift =
      cfg.channel === "pos" && createdShifts.length > 0
        ? createdShifts[Math.min(createdShifts.length - 1, Math.floor(i / 3))]
        : null;

    const order = await prisma.order.create({
      data: {
        code,
        userId: customer?.id ?? null,
        creatorId: cfg.channel === "pos" ? staffUser.id : null,
        posShiftId: posShift?.id ?? null,
        channel: cfg.channel,
        receiptNumber: cfg.channel === "pos" ? `POS-${String(i + 1).padStart(5, "0")}` : null,
        receiverName: cfg.receiver,
        phone: cfg.phone,
        province: cfg.province,
        district: cfg.district,
        ward: cfg.ward,
        street: cfg.street,
        orderStatus: cfg.status,
        paymentMethod: cfg.paymentMethod,
        paymentStatus: cfg.paymentStatus,
        shippingProvider: cfg.channel === "online" ? (i % 2 === 0 ? "GHN" : "GHTK") : null,
        shippingStatus:
          cfg.channel === "pos"
            ? null
            : cfg.status === "completed"
            ? "delivered"
            : cfg.status === "shipping"
            ? "delivering"
            : cfg.status === "returned"
            ? "returned"
            : "pending",
        trackingCode: cfg.channel === "online" ? `TRK2026${String(i + 1).padStart(6, "0")}` : null,
        subtotal,
        shippingFee,
        voucherCode: discountAmount > 0 ? "NEWMEMBER50K" : "",
        discountAmount,
        totalAmount,
        totalCost,
        earnedPoints,
        completedAt,
        cancelledAt: cfg.status === "cancelled" ? createdAt : null,
        cancellationReason: cfg.status === "cancelled" ? "Khách đổi ý đặt lại sản phẩm khác" : null,
        createdAt,
        items: {
          create: [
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
            {
              productId: v2.productId,
              variantId: v2.id,
              productName: v2.product.name,
              variantName: v2.name,
              imageUrl: v2.images[0] || v2.product.images[0] || "",
              price: price2,
              quantity: qty2,
              lineTotal: price2 * qty2,
              costPriceTotal: cost2 * qty2,
            },
          ],
        },
        paymentTransactions: {
          create: {
            paymentMethod: cfg.paymentMethod,
            providerTransactionId: `TXN-${code}`,
            amount: totalAmount,
            currency: "VND",
            type: cfg.paymentStatus === "refunded" ? "refund" : "charge",
            status:
              cfg.paymentStatus === "paid"
                ? "success"
                : cfg.paymentStatus === "refunded"
                ? "refunded"
                : cfg.paymentStatus === "failed"
                ? "failed"
                : "pending",
            createdAt,
          },
        },
        activities: {
          create: [
            {
              actorName: cfg.channel === "pos" ? staffUser.name : cfg.receiver,
              action: "order_created",
              detail: `Đơn hàng ${code} được tạo qua kênh ${cfg.channel.toUpperCase()}`,
              createdAt,
            },
            ...(cfg.status === "completed"
              ? [
                  {
                    actorName: adminUser.name,
                    action: "order_completed",
                    detail: "Đơn hàng đã giao thành công và hoàn tất thanh toán",
                    createdAt: completedAt || createdAt,
                  },
                ]
              : []),
          ],
        },
      },
    });

    seededOrders.push({
      id: order.id,
      code: order.code,
      status: order.orderStatus,
      totalAmount: Number(order.totalAmount),
      userId: order.userId,
    });
  }
  console.log(`✅ Orders, OrderItems, PaymentTransactions & Activities seeded (${seededOrders.length} orders)`);

  // 8. Seed Return Requests (4 realistic RMA cases: refunded, received, approved, pending)
  const returnConfigs: Array<{
    orderIdx: number;
    status: ReturnStatus;
    reason: string;
    condition: "resellable" | "damaged";
    days: number;
  }> = [
    { orderIdx: 3, status: "refunded", reason: "Sản phẩm bị móp vỏ hộp trong quá trình vận chuyển", condition: "damaged", days: 20 },
    { orderIdx: 0, status: "received", reason: "Khách đặt nhầm dung tích, muốn hoàn trả sản phẩm nguyên seal", condition: "resellable", days: 12 },
    { orderIdx: 6, status: "approved", reason: "Dị ứng nhẹ với thành phần hương liệu, yêu cầu hỗ trợ đổi trả", condition: "resellable", days: 5 },
    { orderIdx: 12, status: "pending", reason: "Thiếu quà tặng kèm theo chương trình khuyến mãi", condition: "resellable", days: 1 },
  ];

  for (let i = 0; i < returnConfigs.length; i++) {
    const rc = returnConfigs[i];
    const code = `RMA-2026-${String(i + 1).padStart(4, "0")}`;
    const exists = await prisma.returnRequest.findUnique({ where: { code } });
    if (exists) continue;

    const targetOrder = seededOrders[rc.orderIdx];
    if (!targetOrder) continue;

    const orderItems = await prisma.orderItem.findMany({ where: { orderId: targetOrder.id }, take: 1 });
    if (orderItems.length === 0) continue;
    const item = orderItems[0];
    const createdAt = daysAgo(rc.days);

    await prisma.returnRequest.create({
      data: {
        code,
        orderId: targetOrder.id,
        userId: targetOrder.userId,
        processedById: rc.status === "pending" ? null : adminUser.id,
        channel: "online",
        status: rc.status,
        reason: rc.reason,
        totalRefundAmount: Number(item.lineTotal),
        refundMethod: "transfer",
        approvedAt: rc.status !== "pending" ? createdAt : null,
        receivedAt: rc.status === "received" || rc.status === "refunded" ? createdAt : null,
        refundedAt: rc.status === "refunded" ? createdAt : null,
        createdAt,
        items: {
          create: {
            variantId: item.variantId,
            productName: item.productName,
            variantName: item.variantName,
            quantity: item.quantity,
            unitPrice: Number(item.price),
            refundAmount: Number(item.lineTotal),
            condition: rc.condition,
          },
        },
      },
    });
  }
  console.log("✅ ReturnRequests & ReturnItems seeded (4 requests)");

  // 9. Seed PointHistory (10 records)
  const existingPoints = await prisma.pointHistory.count();
  if (existingPoints === 0) {
    const completedOrders = seededOrders.filter((o) => o.status === "completed").slice(0, 8);
    for (let i = 0; i < completedOrders.length; i++) {
      const ord = completedOrders[i];
      const userId = ord.userId || primaryCustomer.id;
      const pts = Math.max(10, Math.floor(ord.totalAmount / 10000));
      await prisma.pointHistory.create({
        data: {
          userId,
          points: pts,
          type: "earn",
          reason: `Tích điểm từ đơn hàng ${ord.code}`,
          orderId: ord.id,
          createdAt: daysAgo(25 - i * 3),
        },
      });
    }
    await prisma.pointHistory.createMany({
      data: [
        {
          userId: primaryCustomer.id,
          points: -50,
          type: "redeem",
          reason: "Đổi điểm giảm giá đơn hàng online",
          createdAt: daysAgo(7),
        },
        {
          userId: primaryCustomer.id,
          points: 100,
          type: "adjust",
          reason: "Thưởng điểm thành viên hạng Bạc",
          createdAt: daysAgo(3),
        },
      ],
    });
    console.log("✅ PointHistory seeded (10 records)");
  }

  console.log("🎉 Operational data seeding complete!");
}

main()
  .catch((err) => {
    console.error("❌ Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
