import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

function mapReviewRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    userId: row.user
      ? { _id: row.user.id, id: row.user.id, name: row.user.name, avatarUrl: row.user.avatar || "" }
      : row.userId,
    productId: row.product
      ? {
          _id: row.product.id,
          id: row.product.id,
          name: row.product.name,
          slug: row.product.slug,
          imageUrl: row.product.images?.[0] || "",
        }
      : row.productId,
    likes: [],
    dislikes: [],
  };
}

function buildReviewWhere(query: Record<string, any>) {
  const where: Record<string, any> = {};
  if (query.productId) where.productId = String(query.productId);
  if (query.userId) where.userId = String(query.userId);
  if (query.rating !== undefined) where.rating = Number(query.rating);
  if (query.isApproved !== undefined) where.isApproved = Boolean(query.isApproved);
  if (query._id) where.id = String(query._id);
  return where;
}

@injectable()
export class ReviewRepository {
  async findByProductId(query: Record<string, any>, page: number, limit: number) {
    const where = buildReviewWhere(query);
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.review.findMany({
        where,
        include: { user: { select: { id: true, name: true, avatar: true } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.review.count({ where }),
    ]);
    return {
      reviews: rows.map(mapReviewRow),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  countByQuery(query: Record<string, any>) {
    return prisma.review.count({ where: buildReviewWhere(query) });
  }

  async findOne(query: Record<string, any>) {
    const row = await prisma.review.findFirst({ where: buildReviewWhere(query) });
    return mapReviewRow(row);
  }

  async findAll(query: Record<string, any>) {
    const rows = await prisma.review.findMany({ where: buildReviewWhere(query) });
    return rows.map(mapReviewRow);
  }

  async deleteMany(query: Record<string, any>) {
    const res = await prisma.review.deleteMany({ where: buildReviewWhere(query) });
    return { deletedCount: res.count };
  }

  async create(data: any) {
    const row = await prisma.review.create({
      data: {
        userId: String(data.userId),
        productId: String(data.productId),
        rating: Number(data.rating),
        comment: data.comment ?? null,
        images: data.images || [],
        isApproved: true,
      },
      include: { user: { select: { id: true, name: true, avatar: true } } },
    });
    return mapReviewRow(row);
  }

  async save(review: any) {
    const id = String(review.id || review._id);
    const row = await prisma.review.update({
      where: { id },
      data: {
        rating: review.rating !== undefined ? Number(review.rating) : undefined,
        comment: review.comment,
        images: review.images,
        isApproved: review.isApproved,
      },
    });
    return mapReviewRow(row);
  }

  async aggregateStats(productId: any) {
    const pid = String(productId);
    const [agg, breakdown] = await Promise.all([
      prisma.review.aggregate({
        where: { productId: pid },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.review.groupBy({
        by: ["rating"],
        where: { productId: pid },
        _count: { _all: true },
      }),
    ]);

    return [
      {
        overall:
          agg._count._all > 0
            ? [{ _id: null, averageRating: agg._avg.rating || 0, totalReviews: agg._count._all }]
            : [],
        breakdown: breakdown.map((b) => ({ _id: b.rating, count: b._count._all })),
      },
    ];
  }

  async findAllAdmin(query: Record<string, any>, page: number, limit: number) {
    const where = buildReviewWhere(query);
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.review.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, avatar: true } },
          product: { select: { id: true, name: true, slug: true, images: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.review.count({ where }),
    ]);
    return {
      reviews: rows.map(mapReviewRow),
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findByIdAndDelete(id: string) {
    const row = await prisma.review.delete({ where: { id } }).catch(() => null);
    return mapReviewRow(row);
  }

  async findByIdAndUpdate(id: string, data: Record<string, any>) {
    const row = await prisma.review.update({
      where: { id },
      data: {
        ...(data.rating !== undefined ? { rating: Number(data.rating) } : {}),
        ...(data.comment !== undefined ? { comment: data.comment } : {}),
        ...(data.isApproved !== undefined ? { isApproved: Boolean(data.isApproved) } : {}),
      },
    });
    return mapReviewRow(row);
  }

  async findOneAndDelete(query: Record<string, any>) {
    const existing = await prisma.review.findFirst({ where: buildReviewWhere(query) });
    if (!existing) return null;
    const row = await prisma.review.delete({ where: { id: existing.id } });
    return mapReviewRow(row);
  }

  findProductIdsByName(_name: string): Promise<any[]> {
    return Promise.resolve([]);
  }
}
