import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

type Query = Record<string, any>;

function mapBrandRow(row: any) {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    imageUrl: row.logoUrl || "",
  };
}

function buildBrandWhere(query: Query) {
  const where: Record<string, any> = {};
  if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
  if (query.slug) where.slug = String(query.slug);
  if (query.name) {
    where.name =
      typeof query.name === "string"
        ? query.name
        : { contains: query.name.$regex || "", mode: "insensitive" };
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
export class BrandRepository {
  async findAll(query: Query, page: number, limit: number) {
    const where = buildBrandWhere(query);
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.brand.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.brand.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);
    return {
      brands: rows.map(mapBrandRow) as any[],
      total,
      limit,
      page,
      totalPages,
    };
  }

  countAll(query: Query) {
    return prisma.brand.count({ where: buildBrandWhere(query) });
  }

  async findById(id: string) {
    const row = await prisma.brand.findUnique({ where: { id } });
    return mapBrandRow(row);
  }

  async findBySlug(slug: string) {
    const row = await prisma.brand.findUnique({ where: { slug } });
    return mapBrandRow(row);
  }

  async findOneBy(query: Query) {
    const row = await prisma.brand.findFirst({ where: buildBrandWhere(query) });
    return mapBrandRow(row);
  }

  async create(data: Record<string, any>) {
    const row = await prisma.brand.create({
      data: {
        name: data.name,
        slug: data.slug,
        logoUrl: data.imageUrl ?? data.logoUrl ?? null,
        description: data.description ?? null,
        isActive: data.isActive ?? true,
      },
    });
    return mapBrandRow(row);
  }

  async save(brand: any) {
    const id = String(brand.id || brand._id);
    const row = await prisma.brand.update({
      where: { id },
      data: {
        name: brand.name,
        slug: brand.slug,
        logoUrl: brand.imageUrl ?? brand.logoUrl ?? null,
        description: brand.description ?? null,
        isActive: brand.isActive ?? true,
      },
    });
    return mapBrandRow(row);
  }

  async deleteById(id: string) {
    const row = await prisma.brand.delete({ where: { id } });
    return mapBrandRow(row);
  }

  async countBySupplierId(_supplierId: string, _isActive?: boolean) {
    return 0;
  }

  async updateSupplierInfo(
    _supplierId: string,
    _data: { supplierName: string; contactPhone?: string; contactEmail?: string },
  ) {
    return { modifiedCount: 0 };
  }

  async updateById(id: string, data: Record<string, any>) {
    const updateData: Record<string, any> = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.slug !== undefined) updateData.slug = data.slug;
    if (data.imageUrl !== undefined || data.logoUrl !== undefined) {
      updateData.logoUrl = data.imageUrl ?? data.logoUrl;
    }
    if (data.description !== undefined) updateData.description = data.description;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;

    const row = await prisma.brand.update({
      where: { id },
      data: updateData,
    });
    return mapBrandRow(row);
  }

  async findIdsBySlugs(slugs: string[]): Promise<string[]> {
    const rows = await prisma.brand.findMany({
      where: { slug: { in: slugs } },
      select: { id: true },
    });
    return rows.map((b) => b.id);
  }
}
