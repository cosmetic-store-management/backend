import { SettingService } from "../../../shared/setting/setting.service.js";
import { container } from "tsyringe";
import { prisma } from "../../../../shared/database/prisma.js";
import { badRequest, notFound } from "../../../../shared/errors/httpErrors.js";
import { GHNShippingAdapter } from "./adapters/ghn-shipping.adapter.js";

/**
 * Hàm loại bỏ dấu Tiếng Việt để so sánh chuỗi chính xác
 */
const removeVietnameseTones = (str: string): string => {
  str = str.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g, "a");
  str = str.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g, "e");
  str = str.replace(/ì|í|ị|ỉ|ĩ/g, "i");
  str = str.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g, "o");
  str = str.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g, "u");
  str = str.replace(/ỳ|ý|ỵ|ỷ|ỹ/g, "y");
  str = str.replace(/đ/g, "d");
  str = str.replace(/\u0300|\u0301|\u0303|\u0309|\u0323/g, "");
  str = str.replace(/\u02C6|\u0306|\u031B/g, "");
  return str.trim();
};

export const calcShippingFeeFromSettings = async (
  _subtotal: number,
  _totalItems: number,
  province: string,
  district: string,
  _ward: string,
  _street: string,
  channel: string,
): Promise<number> => {
  if (channel === "pos") return 0;

  const settings = (await container.resolve(SettingService).getSettings()) as any;
  const storeAddress = (
    settings?.storeAddress || "Hanoi, Vietnam"
  ).toLowerCase();

  const normalizedStore = removeVietnameseTones(storeAddress);
  const rawProv = (province || "").toLowerCase().trim();
  const rawDist = (district || "").toLowerCase().trim();
  const normalizedProv = removeVietnameseTones(rawProv);

  const coreProv = normalizedProv
    .replace(/tp\s|thanh pho\s|tinh\s/g, "")
    .trim();

  let isSameProvince = false;
  if (coreProv && normalizedStore.includes(coreProv)) {
    isSameProvince = true;
  }

  const isHCMSynonyms = (p: string) =>
    p === "hcm" ||
    p.includes("ho chi minh") ||
    p === "sg" ||
    p.includes("sai gon");
  const isHNSynonyms = (p: string) => p === "hn" || p.includes("ha noi");

  if (isHCMSynonyms(normalizedProv) && isHCMSynonyms(normalizedStore))
    isSameProvince = true;
  if (isHNSynonyms(normalizedProv) && isHNSynonyms(normalizedStore))
    isSameProvince = true;

  if (!isSameProvince) {
    return 35000;
  }

  const hasHuyenKeyword =
    rawDist.includes("district") ||
    rawDist.includes("huyen") ||
    rawDist.includes("town") ||
    rawDist.includes("thi xa");

  if (hasHuyenKeyword) {
    return 25000;
  }

  return 15000;
};

const shippingAdapter = new GHNShippingAdapter();

/**
 * Creates a shipment through the configured adapter and persists the carrier
 * result. The order state is intentionally not advanced here: the caller
 * still has to move the order to `shipping` after stock/payment checks.
 */
export const createShipmentForOrder = async (orderId: string) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) throw notFound("Order not found");
  if (["cancelled", "returned"].includes(order.orderStatus)) {
    throw badRequest("Cannot create a shipment for a cancelled or returned order");
  }
  if (order.trackingCode) {
    return order;
  }

  const result = await shippingAdapter.createShipment({
    orderCode: order.code,
    receiverName: order.receiverName,
    receiverPhone: order.phone,
    address: [order.street, order.ward, order.district, order.province]
      .filter(Boolean)
      .join(", "),
    codAmount: order.paymentMethod === "cod" ? Number(order.totalAmount) : 0,
    weightGrams: Math.max(order.items.reduce((total, item) => total + item.quantity, 0) * 100, 100),
  });

  return prisma.order.update({
    where: { id: order.id },
    data: {
      shippingProvider: result.provider,
      shippingStatus: "ready",
      trackingCode: result.trackingCode,
      estimatedDelivery: result.estimatedDelivery,
      shippingRaw: result.raw as any,
    },
    include: { items: true },
  });
};

export const updateShippingStatus = async (
  trackingCode: string,
  status: string,
  raw?: unknown,
) => {
  const allowed = new Set(["pending", "ready", "picked_up", "delivering", "delivered", "failed", "returned"]);
  if (!allowed.has(status)) throw badRequest("Invalid shipping status");

  const order = await prisma.order.findUnique({ where: { trackingCode } });
  if (!order) throw notFound("Shipment not found");

  const data: Record<string, unknown> = {
    shippingStatus: status,
    shippingRaw: raw as any,
  };
  if (status === "picked_up" && !order.shippedAt) data.shippedAt = new Date();
  if (status === "delivered" && !order.deliveredAt) data.deliveredAt = new Date();
  return prisma.order.update({ where: { id: order.id }, data: data as any, include: { items: true } });
};
