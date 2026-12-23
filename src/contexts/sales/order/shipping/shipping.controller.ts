import { Request, Response } from "express";

import { calcShippingFeeFromSettings, createShipmentForOrder, updateShippingStatus } from "./shipping.service.js";

import { catchAsync } from "../../../../shared/helpers/catchAsync.js";

export const calculateFee = catchAsync(async (
  req: Request,
  res: Response,
) => {
  const { subtotal, totalItems, province, district, ward, street, channel } =
    req.body;
  const fee = await calcShippingFeeFromSettings(
    subtotal,
    totalItems,
    province,
    district,
    ward,
    street,
    channel,
  );
  res.json({ success: true, fee });
});

export const postCalculate = calculateFee;

export const postCreateShipment = catchAsync(async (req: Request, res: Response) => {
  const order = await createShipmentForOrder(String(req.params.orderId));
  res.json({ success: true, order });
});

export const postWebhook = catchAsync(async (req: Request, res: Response) => {
  const configuredSecret = process.env.SHIPPING_WEBHOOK_SECRET;
  const receivedSecret = req.headers["x-shipping-webhook-secret"];
  if (configuredSecret && receivedSecret !== configuredSecret) {
    res.status(401).json({ success: false, message: "Invalid shipping webhook secret" });
    return;
  }
  if (!configuredSecret && process.env.NODE_ENV === "production") {
    res.status(503).json({ success: false, message: "Shipping webhook is not configured" });
    return;
  }
  const trackingCode = String(req.body.trackingCode || req.body.tracking_code || "").trim();
  const status = String(req.body.status || "").trim();
  if (!trackingCode || !status) {
    res.status(400).json({ success: false, message: "trackingCode and status are required" });
    return;
  }
  const order = await updateShippingStatus(trackingCode, status, req.body);
  res.json({ success: true, order });
});
