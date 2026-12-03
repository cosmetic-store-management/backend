import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

type Query = Record<string, any>;

function mapCategoryRow(row: any) {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    sortOrder: 0,
  };
}

function buildCategoryWhere(query: Query) {
  const where: Record<string, any> = {};
  if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
  if (query.slug) where.slug = String(query.slug);
  if (query.parentId !== undefined) {
    where.parentId = query.parentId ? String(query.parentId) : null;
  }
  if (query._id?.$ne) {
    where.id = { not: String(query._id.$ne) };
  }
  if (query.$or && Array.isArray(query.$or)) {
    const searchClause = query.$or.find((c: any) => c.name?.$regex);
    if (searchClause?.name?.$regex) {
      where.OR = [
        { name: { contains: searchClause.name.$regex, mode: "insensitive" } },
        { description: { contains: searchClause.name.$regex, mode: "insensitive" } },
      ];
    }
  }
  return where;
}

@injectable()
export class CategoryRepository {
  async findAll(query: Query, page: number, limit: number) {
    const where = buildCategoryWhere(query);
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.category.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.category.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);
    return {
      categories: rows.map(mapCategoryRow) as any[],
      total,
      limit,
      page,
      totalPages,
    };
  }

  countAll(query: Query) {
    return prisma.category.count({ where: buildCategoryWhere(query) });
  }

  async findById(id: string) {
    const row = await prisma.category.findUnique({ where: { id } });
    return mapCategoryRow(row);
  }

  async findBySlug(slug: string) {
    const row = await prisma.category.findUnique({ where: { slug } });
    return mapCategoryRow(row);
  }

  async findOneBy(query: Query) {
    const row = await prisma.category.findFirst({
      where: buildCategoryWhere(query),
    });
    return mapCategoryRow(row);
  }

  async create(data: Record<string, any>) {
    const row = await prisma.category.create({
      data: {
        name: data.name,
        slug: data.slug,
        parentId: data.parentId ? String(data.parentId) : null,
        description: data.description ?? null,
        isActive: data.isActive ?? true,
      },
    });
    return mapCategoryRow(row);
  }

  async save(category: any) {
    const id = String(category.id || category._id);
    const row = await prisma.category.update({
      where: { id },
      data: {
        name: category.name,
        slug: category.slug,
        parentId: category.parentId ? String(category.parentId) : null,
        description: category.description ?? null,
        isActive: category.isActive ?? true,
      },
    });
    return mapCategoryRow(row);
  }

  async deleteById(id: string) {
    const row = await prisma.category.delete({ where: { id } });
    return mapCategoryRow(row);
  }

  async findActiveCategoryIds(): Promise<any[]> {
    const rows = await prisma.product.findMany({
      where: { isActive: true, categoryId: { not: null } },
      select: { categoryId: true },
      distinct: ["categoryId"],
    });
    return rows.map((r) => r.categoryId).filter(Boolean);
  }

  async findMaxSortOrder(_parentId: any): Promise<number> {
    return 0;
  }

  async findActiveByIds(ids: any[]) {
    const strIds = ids.map((id) => String(id));
    const rows = await prisma.category.findMany({
      where: { id: { in: strIds }, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapCategoryRow) as any[];
  }

  hasProducts(categoryId: string) {
    return prisma.product.findFirst({ where: { categoryId } });
  }

  async countProductsByCategoryIds(categoryIds: any[]) {
    const strIds = categoryIds.map((id) => String(id));
    const grouped = await prisma.product.groupBy({
      by: ["categoryId"],
      where: { categoryId: { in: strIds } },
      _count: { _all: true },
    });
    const map = new Map<string, number>();
    for (const g of grouped) {
      if (g.categoryId) map.set(g.categoryId, g._count._all);
    }
    return map;
  }
}
