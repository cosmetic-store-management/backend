/**
 * report.repository.ts
 * Data access layer cho Report/Dashboard module (100% Prisma + PostgreSQL).
 */
import { injectable } from "tsyringe";
import NodeCache from "node-cache";
import { prisma } from "../../../shared/database/prisma.js";

const CACHE_TTL_SECONDS = 5 * 60;
const cache = new NodeCache({
  stdTTL: CACHE_TTL_SECONDS,
  checkperiod: 60,
  useClones: false,
});

function cacheKey(fn: string, ...args: unknown[]): string {
  return `${fn}:${JSON.stringify(args)}`;
}

export function invalidateReportCache(): void {
  cache.flushAll();
}

async function withCache<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) return hit;
  const result = await fn();
  cache.set(key, result);
  return result;
}

function buildOrderDateWhere(dateFilter: any): Record<string, any> {
  const where: Record<string, any> = {
    note: { not: "System auto-cancelled due to payment timeout" },
  };
  if (dateFilter?.createdAt) {
    where.createdAt = {};
    if (dateFilter.createdAt.$gte) where.createdAt.gte = dateFilter.createdAt.$gte;
    if (dateFilter.createdAt.$lte) where.createdAt.lte = dateFilter.createdAt.$lte;
  }
  if (dateFilter?.completedAt) {
    where.completedAt = {};
    if (dateFilter.completedAt.$gte) where.completedAt.gte = dateFilter.completedAt.$gte;
    if (dateFilter.completedAt.$lte) where.completedAt.lte = dateFilter.completedAt.$lte;
  }
  if (dateFilter?.creatorId) {
    where.creatorId = String(dateFilter.creatorId);
  }
  return where;
}

@injectable()
export class ReportRepository {
  aggregateRevenue = (dateFilter: any) => {
    const key = cacheKey("aggregateRevenue", dateFilter);
    return withCache(key, async () => {
      const where = buildOrderDateWhere(dateFilter);
      const [ordersAgg, refundsAgg] = await Promise.all([
        prisma.order.aggregate({
          where: { ...where, orderStatus: { in: ["completed", "returned"] } },
          _sum: { totalAmount: true, totalCost: true },
          _count: { _all: true },
        }),
        prisma.paymentTransaction.aggregate({
          where: { type: "refund", status: { in: ["success", "pending"] } },
          _sum: { amount: true },
        }),
      ]);

      const totalSales = Number(ordersAgg._sum.totalAmount || 0);
      const totalCost = Number(ordersAgg._sum.totalCost || 0);
      const totalRefunded = Number(refundsAgg._sum.amount || 0);

      return [
        {
          totalRevenue: Math.max(0, totalSales - totalRefunded),
          totalCost: Math.max(0, totalCost),
          count: ordersAgg._count._all,
        },
      ];
    });
  };

  countOrders = (dateFilter: any) =>
    prisma.order.count({ where: buildOrderDateWhere(dateFilter) });

  aggregateSoldProducts = (dateFilter: any) => {
    const key = cacheKey("aggregateSoldProducts", dateFilter);
    return withCache(key, async () => {
      const agg = await prisma.orderItem.aggregate({
        where: {
          order: {
            ...buildOrderDateWhere(dateFilter),
            orderStatus: "completed",
          },
        },
        _sum: { quantity: true },
      });
      return [{ totalSold: agg._sum.quantity || 0 }];
    });
  };

  countCustomers = (dateFilter: any) => {
    const where: Record<string, any> = { role: "customer" };
    if (dateFilter?.createdAt) {
      where.createdAt = {};
      if (dateFilter.createdAt.$gte) where.createdAt.gte = dateFilter.createdAt.$gte;
      if (dateFilter.createdAt.$lte) where.createdAt.lte = dateFilter.createdAt.$lte;
    }
    return prisma.user.count({ where });
  };

  aggregateRevenueForPeriod = (start: Date, end: Date) =>
    this.aggregateRevenue({ completedAt: { $gte: start, $lte: end } });

  countOrdersForPeriod = (start: Date, end: Date) =>
    prisma.order.count({
      where: {
        createdAt: { gte: start, lte: end },
        note: { not: "System auto-cancelled due to payment timeout" },
      },
    });

  countCustomersForPeriod = (start: Date, end: Date) =>
    prisma.user.count({
      where: { role: "customer", createdAt: { gte: start, lte: end } },
    });

  findRecentOrders = (dateFilter: any, limit: number = 5) =>
    prisma.order
      .findMany({
        where: buildOrderDateWhere(dateFilter),
        include: { items: true },
        orderBy: { createdAt: "desc" },
        take: limit,
      })
      .then((rows) =>
        rows.map((r) => ({
          ...r,
          _id: r.id,
          totalAmount: Number(r.totalAmount),
          totalCost: Number(r.totalCost),
        })),
      );

  aggregateTopProducts = (dateFilter: any, limit: number = 5) => {
    const key = cacheKey("aggregateTopProducts", dateFilter, limit);
    return withCache(key, async () => {
      const grouped = await prisma.orderItem.groupBy({
        by: ["productId"],
        where: {
          order: {
            ...buildOrderDateWhere(dateFilter),
            orderStatus: "completed",
          },
        },
        _sum: { quantity: true, lineTotal: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: limit,
      });

      return grouped.map((g) => ({
        _id: g.productId,
        sold: g._sum.quantity || 0,
        revenue: Number(g._sum.lineTotal || 0),
      }));
    });
  };

  findProductById = async (id: any) => {
    const row = await prisma.product.findUnique({
      where: { id: String(id) },
      include: { category: { select: { name: true } } },
    });
    if (!row) return null;
    return {
      ...row,
      _id: row.id,
      categoryId: row.category ? { name: row.category.name } : null,
    };
  };

  findLowStockVariants = async (limit = 10) => {
    const rows = await prisma.variant.findMany({
      where: { stock: { lte: 5 }, isActive: true },
      include: { product: { select: { name: true } } },
      orderBy: { stock: "asc" },
      take: limit,
    });
    return rows.map((v) => ({
      ...v,
      _id: v.id,
      productId: v.product ? { name: v.product.name } : null,
    }));
  };

  findVariantsByProductId = async (productId: any) => {
    const rows = await prisma.variant.findMany({
      where: { productId: String(productId) },
      select: { id: true, stock: true },
    });
    return rows.map((v) => ({ _id: v.id, stock: v.stock }));
  };

  aggregateCompletionRates = (dateFilter: any) => {
    const key = cacheKey("aggregateCompletionRates", dateFilter);
    return withCache(key, async () => {
      const grouped = await prisma.order.groupBy({
        by: ["orderStatus"],
        where: buildOrderDateWhere(dateFilter),
        _count: { _all: true },
      });
      const counts = {
        total: 0,
        completed: 0,
        cancelled: 0,
        returned: 0,
        processing: 0,
      };
      for (const g of grouped) {
        counts.total += g._count._all;
        if (g.orderStatus === "completed") counts.completed += g._count._all;
        else if (g.orderStatus === "cancelled") counts.cancelled += g._count._all;
        else if (g.orderStatus === "returned" || g.orderStatus === "return_pending") {
          counts.returned += g._count._all;
        } else {
          counts.processing += g._count._all;
        }
      }
      return [counts];
    });
  };

  aggregateRevenueChart = (dateFilter: any) => {
    const key = cacheKey("aggregateRevenueChart", dateFilter);
    return withCache(key, async () => {
      const orders = await prisma.order.findMany({
        where: { ...buildOrderDateWhere(dateFilter), orderStatus: "completed" },
        select: { completedAt: true, createdAt: true, totalAmount: true, totalCost: true },
      });
      const byDay = new Map<string, { revenue: number; cost: number; orders: number }>();
      for (const o of orders) {
        const d = (o.completedAt || o.createdAt).toISOString().slice(0, 10);
        const cur = byDay.get(d) || { revenue: 0, cost: 0, orders: 0 };
        cur.revenue += Number(o.totalAmount);
        cur.cost += Number(o.totalCost);
        cur.orders += 1;
        byDay.set(d, cur);
      }
      return Array.from(byDay.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([_id, v]) => ({ _id, ...v }));
    });
  };

  aggregateCategoryPerformance = (dateFilter: any) => {
    const key = cacheKey("aggregateCategoryPerformance", dateFilter);
    return withCache(key, async () => {
      const items = await prisma.orderItem.findMany({
        where: {
          order: { ...buildOrderDateWhere(dateFilter), orderStatus: "completed" },
        },
        include: {
          variant: {
            include: { product: { include: { category: { select: { name: true } } } } },
          },
        },
      });
      const byCat = new Map<string, { revenue: number; sold: number }>();
      for (const i of items) {
        const name = i.variant?.product?.category?.name || "Uncategorized";
        const cur = byCat.get(name) || { revenue: 0, sold: 0 };
        cur.revenue += Number(i.lineTotal);
        cur.sold += i.quantity;
        byCat.set(name, cur);
      }
      return Array.from(byCat.entries()).map(([_id, v]) => ({ _id, ...v }));
    });
  };

  aggregatePaymentMethods = (dateFilter: any) => {
    const key = cacheKey("aggregatePaymentMethods", dateFilter);
    return withCache(key, async () => {
      const grouped = await prisma.order.groupBy({
        by: ["paymentMethod"],
        where: { ...buildOrderDateWhere(dateFilter), orderStatus: "completed" },
        _count: { _all: true },
        _sum: { totalAmount: true },
      });
      return grouped.map((g) => ({
        _id: g.paymentMethod,
        count: g._count._all,
        revenue: Number(g._sum.totalAmount || 0),
      }));
    });
  };

  aggregateChannelStats = (dateFilter: any) => {
    const key = cacheKey("aggregateChannelStats", dateFilter);
    return withCache(key, async () => {
      const grouped = await prisma.order.groupBy({
        by: ["channel"],
        where: { ...buildOrderDateWhere(dateFilter), orderStatus: "completed" },
        _count: { _all: true },
        _sum: { totalAmount: true, totalCost: true },
      });
      return grouped.map((g) => ({
        _id: g.channel,
        totalRevenue: Number(g._sum.totalAmount || 0),
        totalCost: Number(g._sum.totalCost || 0),
        count: g._count._all,
      }));
    });
  };

  findAllVouchers = async (_dateFilter: any) => {
    const rows = await prisma.voucher.findMany({ orderBy: { createdAt: "desc" } });
    return rows.map((v) => ({
      ...v,
      _id: v.id,
      discountValue: Number(v.discountValue),
      minOrderValue: Number(v.minOrderValue),
    }));
  };

  aggregateCogsMarginByProduct = (dateFilter: any, limit: number = 50) => {
    const key = cacheKey("aggregateCogsMarginByProduct", dateFilter, limit);
    return withCache(key, async () => {
      const items = await prisma.orderItem.findMany({
        where: {
          order: { ...buildOrderDateWhere(dateFilter), orderStatus: "completed" },
        },
        select: {
          productId: true,
          variantId: true,
          productName: true,
          variantName: true,
          quantity: true,
          lineTotal: true,
          costPriceTotal: true,
        },
      });

      const byVariant = new Map<string, any>();
      for (const i of items) {
        const cur = byVariant.get(i.variantId) || {
          _id: { productId: i.productId, variantId: i.variantId },
          productName: i.productName,
          variantName: i.variantName,
          unitsSold: 0,
          revenue: 0,
          cogs: 0,
        };
        cur.unitsSold += i.quantity;
        cur.revenue += Number(i.lineTotal);
        cur.cogs += Number(i.costPriceTotal);
        byVariant.set(i.variantId, cur);
      }

      return Array.from(byVariant.values())
        .map((p) => {
          const grossProfit = p.revenue - p.cogs;
          const grossMarginPercent =
            p.revenue > 0 ? Math.round((grossProfit / p.revenue) * 10000) / 100 : 0;
          return { ...p, grossProfit, grossMarginPercent };
        })
        .sort((a, b) => b.grossProfit - a.grossProfit)
        .slice(0, limit);
    });
  };
}
