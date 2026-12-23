import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

type Query = Record<string, any>;

function mapVariantRow(v: any): any {
  if (!v) return null;
  return {
    ...v,
    _id: v.id,
    price: Number(v.price),
    costPrice: Number(v.costPrice),
    imageUrl: v.images?.[0] || "",
  };
}

function mapProductRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    imageUrl: row.images?.[0] || "",
    categoryId: row.category
      ? { ...row.category, _id: row.category.id, imageUrl: "" }
      : row.categoryId,
    brandId: row.brand
      ? { ...row.brand, _id: row.brand.id, imageUrl: row.brand.logoUrl || "" }
      : row.brandId,
    variants: Array.isArray(row.variants) ? row.variants.map(mapVariantRow) : [],
  };
}

function buildProductWhere(query: Query) {
  const where: Record<string, any> = {};
  if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
  if (query.slug) where.slug = String(query.slug);
  if (query.brandId) {
    where.brandId =
      typeof query.brandId === "string"
        ? query.brandId
        : query.brandId.$in
          ? { in: query.brandId.$in.map(String) }
          : undefined;
  }
  if (query.categoryId) {
    where.categoryId =
      typeof query.categoryId === "string"
        ? query.categoryId
        : query.categoryId.$in
          ? { in: query.categoryId.$in.map(String) }
          : undefined;
  }
  if (query._id) {
    if (query._id.$in) where.id = { in: query._id.$in.map(String) };
    else if (query._id.$ne) where.id = { not: String(query._id.$ne) };
    else if (typeof query._id === "string") where.id = query._id;
  }
  if (query.name?.$regex) {
    where.name = { contains: query.name.$regex, mode: "insensitive" };
  }
  if (query.$text?.$search) {
    const raw = String(query.$text.$search).trim();
    if (raw) {
      const stopWords = new Set([
        "tìm", "cho", "của", "và", "với", "là", "có", "không",
        "giúp", "mình", "tôi", "bạn", "mua", "sản", "phẩm",
        "the", "for", "and",
      ]);
      const tokens = raw
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !stopWords.has(t.toLowerCase()));
      const terms = tokens.length > 0 ? tokens : [raw];
      where.OR = terms.flatMap((term) => [
        { name: { contains: term, mode: "insensitive" } },
        { description: { contains: term, mode: "insensitive" } },
      ]);
    }
  }

  // Public product search may combine text search with variant SKU/product
  // ids through a Mongo-like `$or` query. The previous adapter silently
  // ignored this operator, causing an unmatched search to return every
  // product. Translate it explicitly to Prisma so an empty result stays
  // empty and the AI can truthfully say that nothing was found.
  if (Array.isArray(query.$or)) {
    const orClauses: Record<string, any>[] = [];
    for (const clause of query.$or) {
      if (clause?.$text?.$search) {
        const raw = String(clause.$text.$search).trim();
        const stopWords = new Set([
          "tìm", "cho", "của", "và", "với", "là", "có", "không",
          "giúp", "mình", "tôi", "bạn", "mua", "sản", "phẩm",
          "the", "for", "and",
        ]);
        const terms = raw
          .split(/\s+/)
          .map((term) => term.trim())
          .filter((term) => term.length >= 2 && !stopWords.has(term.toLowerCase()));
        for (const term of terms.length > 0 ? terms : [raw]) {
          orClauses.push(
            { name: { contains: term, mode: "insensitive" } },
            { description: { contains: term, mode: "insensitive" } },
          );
        }
      } else if (clause?._id?.$in) {
        orClauses.push({ id: { in: clause._id.$in.map(String) } });
      }
    }
    if (orClauses.length > 0) where.OR = orClauses;
    else where.OR = [{ id: { in: [] } }];
  }
  return where;
}

const PRODUCT_INCLUDE = {
  category: true,
  brand: true,
  variants: true,
} as const;

@injectable()
export class ProductRepository {
  async attachVariants(products: any[]): Promise<any[]>;
  async attachVariants(products: any): Promise<any>;
  async attachVariants(products: any): Promise<any> {
    if (Array.isArray(products)) {
      if (products.length === 0) return products;
      const ids = products.map((p) => String(p.id || p._id));
      const variants = await prisma.variant.findMany({
        where: { productId: { in: ids } },
      });
      const mapped = variants.map(mapVariantRow);
      // Group variants by productId in O(V) instead of O(P * V) nested filter
      const byProductId = new Map<string, any[]>();
      for (const v of mapped) {
        const list = byProductId.get(v.productId);
        if (list) list.push(v);
        else byProductId.set(v.productId, [v]);
      }
      for (const p of products) {
        const pid = String(p.id || p._id);
        p.variants = byProductId.get(pid) ?? [];
      }
      return products;
    } else if (products) {
      const pid = String(products.id || products._id);
      const variants = await prisma.variant.findMany({
        where: { productId: pid },
      });
      products.variants = variants.map(mapVariantRow);
      return products;
    }
    return products;
  }

  async findRaw(query: Query): Promise<any[]> {
    const rows = await prisma.product.findMany({
      where: buildProductWhere(query),
      include: PRODUCT_INCLUDE,
    });
    return rows.map(mapProductRow);
  }

  async findVariantsRaw(query: Query): Promise<any[]> {
    const where: Record<string, any> = {};
    if (query._id?.$in) where.id = { in: query._id.$in.map(String) };
    if (query.productId) where.productId = String(query.productId);
    const rows = await prisma.variant.findMany({ where });
    return rows.map(mapVariantRow);
  }

  async logSearchKeyword(_term: string): Promise<void> {
    // Handled via analytics/Redis in Phase 1
  }

  async getPopularSearches(_limit: number = 10): Promise<string[]> {
    return [];
  }

  async findPublic(
    query: Query,
    skip: number,
    limit: number,
    _sortOrder?: Record<string, any>,
  ) {
    const rows = await prisma.product.findMany({
      where: buildProductWhere(query),
      include: PRODUCT_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });
    return rows.map(mapProductRow);
  }

  async findPublicByIds(ids: any[]): Promise<any[]> {
    if (ids.length === 0) return [];
    const strIds = ids.map(String);
    const rows = await prisma.product.findMany({
      where: { id: { in: strIds } },
      include: PRODUCT_INCLUDE,
    });
    const map = new Map(rows.map((r) => [r.id, mapProductRow(r)]));
    return strIds.map((id) => map.get(id)).filter(Boolean);
  }

  async findAdmin(
    query: Query,
    _cursor: string | null,
    limit: number,
    page?: number,
  ) {
    const skip = page && page > 0 ? (page - 1) * limit : 0;
    const rows = await prisma.product.findMany({
      where: buildProductWhere(query),
      include: PRODUCT_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit + 1,
    });

    const hasNextPage = rows.length > limit;
    const items = (hasNextPage ? rows.slice(0, limit) : rows).map(mapProductRow);
    const nextCursor = hasNextPage ? items[items.length - 1].id : null;
    return { products: items, nextCursor, hasNextPage, limit };
  }

  countAll(query: Query) {
    return prisma.product.count({ where: buildProductWhere(query) });
  }

  async findBrandsInProducts(query: Query) {
    const rows = await prisma.product.findMany({
      where: { ...buildProductWhere(query), brandId: { not: null } },
      select: { brand: true },
      distinct: ["brandId"],
    });
    return rows
      .map((r) => r.brand)
      .filter((b): b is NonNullable<typeof b> => !!b && b.isActive)
      .map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        imageUrl: b.logoUrl || "",
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async findCategoriesInProducts(query: Query) {
    const rows = await prisma.product.findMany({
      where: { ...buildProductWhere(query), categoryId: { not: null } },
      select: { categoryId: true },
      distinct: ["categoryId"],
    });
    return rows.map((r) => r.categoryId!).filter(Boolean);
  }

  async findById(id: string): Promise<any> {
    const row = await prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });
    return mapProductRow(row);
  }

  async findBySlug(slug: string): Promise<any> {
    const row = await prisma.product.findFirst({
      where: { slug, isActive: true },
      include: PRODUCT_INCLUDE,
    });
    return mapProductRow(row);
  }

  async findOneBy(query: Query): Promise<any> {
    const row = await prisma.product.findFirst({
      where: buildProductWhere(query),
      include: PRODUCT_INCLUDE,
    });
    return mapProductRow(row);
  }

  findDocumentBy(query: Query) {
    return this.findOneBy(query);
  }

  findDocumentById(id: string) {
    return this.findById(id);
  }

  async create(data: Record<string, any>): Promise<any> {
    const row = await prisma.product.create({
      data: {
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        brandId: data.brandId ? String(data.brandId) : null,
        categoryId: data.categoryId ? String(data.categoryId) : null,
        images: data.images || (data.imageUrl ? [data.imageUrl] : []),
        isActive: data.isActive ?? true,
      },
      include: PRODUCT_INCLUDE,
    });
    return mapProductRow(row);
  }

  async save(product: any): Promise<any> {
    const id = String(product.id || product._id);
    const row = await prisma.product.update({
      where: { id },
      data: {
        name: product.name,
        slug: product.slug,
        description: product.description ?? null,
        brandId: product.brandId ? String(product.brandId) : null,
        categoryId: product.categoryId ? String(product.categoryId) : null,
        images: product.images || (product.imageUrl ? [product.imageUrl] : []),
        isActive: product.isActive,
      },
      include: PRODUCT_INCLUDE,
    });
    return mapProductRow(row);
  }

  async findByIdAndDelete(id: string) {
    const row = await prisma.product.delete({ where: { id } }).catch(() => null);
    return mapProductRow(row);
  }

  async updateById(id: string, update: Record<string, any>) {
    const row = await prisma.product.update({
      where: { id },
      data: {
        ...(update.name !== undefined ? { name: update.name } : {}),
        ...(update.slug !== undefined ? { slug: update.slug } : {}),
        ...(update.description !== undefined ? { description: update.description } : {}),
        ...(update.isActive !== undefined ? { isActive: Boolean(update.isActive) } : {}),
        ...(update.ratingAvg !== undefined ? { ratingAvg: Number(update.ratingAvg) } : {}),
        ...(update.reviewCount !== undefined ? { reviewCount: Number(update.reviewCount) } : {}),
      },
      include: PRODUCT_INCLUDE,
    });
    return mapProductRow(row);
  }

  async findActiveCategories() {
    const rows = await prisma.category.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    return rows.map((r) => ({ _id: r.id, id: r.id }));
  }

  async findCategoryById(id: string) {
    const row = await prisma.category.findUnique({ where: { id } });
    return row ? { ...row, _id: row.id } : null;
  }

  async findCategoryBySlug(slug: string) {
    const row = await prisma.category.findFirst({
      where: { slug, isActive: true },
      select: { id: true },
    });
    return row ? { _id: row.id, id: row.id } : null;
  }

  async findOneCategoryBy(query: Query) {
    const where: Record<string, any> = {};
    if (query.slug) where.slug = String(query.slug);
    if (query.name) where.name = String(query.name);
    const row = await prisma.category.findFirst({ where });
    return row ? { ...row, _id: row.id } : null;
  }

  async createCategory(data: any) {
    const row = await prisma.category.create({
      data: {
        name: data.name,
        slug: data.slug,
        parentId: data.parentId ? String(data.parentId) : null,
        isActive: data.isActive ?? true,
      },
    });
    return { ...row, _id: row.id };
  }

  async findCategoryIdsWithDescendants(identifier: string): Promise<string[]> {
    const root = await prisma.category.findFirst({
      where: { OR: [{ id: identifier }, { slug: identifier, isActive: true }] },
      select: { id: true },
    });
    if (!root) return [];

    const allCats = await prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, parentId: true },
    });
    const resultIds = [root.id];
    const queue = [root.id];
    while (queue.length > 0) {
      const parentId = queue.shift()!;
      for (const c of allCats) {
        if (c.parentId === parentId) {
          resultIds.push(c.id);
          queue.push(c.id);
        }
      }
    }
    return resultIds;
  }

  async findSaleProductIds(): Promise<string[]> {
    return [];
  }

  async findProductIdsByVariantSearch(search: string): Promise<string[]> {
    const rows = await prisma.variant.findMany({
      where: { sku: { contains: search, mode: "insensitive" } },
      select: { productId: true },
    });
    return rows.map((v) => v.productId);
  }

  async findProductIdsByVariantStock(
    minStock?: number,
    maxStock?: number,
  ): Promise<string[]> {
    const stock: Record<string, number> = {};
    if (minStock !== undefined) stock.gte = Number(minStock);
    if (maxStock !== undefined) stock.lte = Number(maxStock);
    const rows = await prisma.variant.findMany({
      where: { stock },
      select: { productId: true },
    });
    return rows.map((v) => v.productId);
  }

  async createVariants(variants: any[]) {
    const rows = await prisma.$transaction(
      variants.map((v) =>
        prisma.variant.create({
          data: {
            productId: String(v.productId),
            name: v.name || "Default",
            sku: v.sku || `SKU-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            price: Number(v.price || 0),
            costPrice: Number(v.costPrice || 0),
            stock: Number(v.stock || 0),
            minStock: Number(v.minStock || 5),
            images: v.images || (v.imageUrl ? [v.imageUrl] : []),
            isActive: v.isActive ?? true,
          },
        }),
      ),
    );
    return rows.map(mapVariantRow);
  }

  async deleteVariantsExcept(productId: string, variantIdsToKeep: string[]) {
    return prisma.variant.deleteMany({
      where: { productId, id: { notIn: variantIdsToKeep } },
    });
  }

  async updateVariant(id: string, payload: any) {
    return prisma.variant.update({
      where: { id },
      data: {
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.sku !== undefined ? { sku: payload.sku } : {}),
        ...(payload.price !== undefined ? { price: Number(payload.price) } : {}),
        ...(payload.costPrice !== undefined ? { costPrice: Number(payload.costPrice) } : {}),
        ...(payload.stock !== undefined ? { stock: Number(payload.stock) } : {}),
        ...(payload.isActive !== undefined ? { isActive: Boolean(payload.isActive) } : {}),
      },
    });
  }

  async createVariant(payload: any) {
    const row = await prisma.variant.create({
      data: {
        productId: String(payload.productId),
        name: payload.name || "Default",
        sku: payload.sku || `SKU-${Date.now()}`,
        price: Number(payload.price || 0),
        costPrice: Number(payload.costPrice || 0),
        stock: Number(payload.stock || 0),
        minStock: Number(payload.minStock || 5),
        images: payload.images || (payload.imageUrl ? [payload.imageUrl] : []),
        isActive: payload.isActive ?? true,
      },
    });
    return mapVariantRow(row);
  }

  async findVariantIdsByProductId(productId: string): Promise<string[]> {
    const rows = await prisma.variant.findMany({
      where: { productId },
      select: { id: true },
    });
    return rows.map((v) => v.id);
  }

  async countProductsByBrandIds(brandIds: string[]): Promise<any[]> {
    const grouped = await prisma.product.groupBy({
      by: ["brandId"],
      where: { brandId: { in: brandIds } },
      _count: { _all: true },
    });
    return grouped.map((g) => ({ _id: g.brandId, count: g._count._all }));
  }

  countProductsByBrandId(brandId: string): Promise<number> {
    return prisma.product.count({ where: { brandId } });
  }

  async findVariantById(id: string) {
    const row = await prisma.variant.findUnique({ where: { id } });
    return mapVariantRow(row);
  }

  deleteVariantsByProductId(productId: string) {
    return prisma.variant.deleteMany({ where: { productId } });
  }
}
