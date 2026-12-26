import type { IFlashSale } from "../models/flash-sale.schema.js";

export const mapFlashSale = (fs: IFlashSale | any) => {
  return {
    id: fs._id.toString(),
    name: fs.name,
    startTime: fs.startTime,
    endTime: fs.endTime,
    isActive: fs.isActive,
    items: (fs.items || [])
      .filter((item: any) => item.productId && item.variantId)
      .map((item: any) => ({
        productId: item.productId._id ? item.productId._id.toString() : item.productId.toString(),
        productName: item.productId.name,
        productSlug: item.productId.slug,
        productBrand: item.productId.brandId?.name || item.productId.brand,
        productImage: item.productId.imageUrl,
        variantId: item.variantId._id ? item.variantId._id.toString() : item.variantId.toString(),
        variantName: item.variantId.name,
        sku: item.variantId.sku,
        originalPrice: Number(item.variantId.price ?? 0),
        flashPrice: Number(item.flashPrice ?? item.salePrice ?? 0),
        quantityLimit: item.quantityLimit,
        soldQuantity: item.soldQuantity,
      })),
    createdAt: fs.createdAt,
    updatedAt: fs.updatedAt,
  };
};
