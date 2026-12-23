import { SettingService } from "../../../shared/setting/setting.service.js";
import { container } from "tsyringe";

export const POINTS_EARN_RATE = 100;
export const MAX_POINTS_PCT = 0.5;

export const getOrderSettings = async () => {
  const s = (await container.resolve(SettingService).getSettings()) as any;
  return {
    pointsEarnRate: (s?.pointsEarnRate ?? POINTS_EARN_RATE) as number,
    maxPointsPct: ((s?.maxPointsPct ?? 50) / 100) as number,
  };
};

import { generateUniqueCode } from "../../../../shared/helpers/crypto-code.js";

export const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  pending: ["processing", "cancelled"],
  processing: ["shipping", "cancelled"],
  shipping: ["completed", "delivery_failed", "cancelled"],
  delivery_failed: ["shipping", "cancelled"],
  completed: ["return_pending", "returned"],
  cancelled: [],
  returned: [],
  return_pending: ["returned", "completed"],
};

export const generateOrderCode = (prefix = "ORD"): string => {
  return generateUniqueCode(prefix);
};

export const calculateTierDiscount = (
  userTotalSpent: number,
  subtotal: number,
): number => {
  if (userTotalSpent >= 20000000) return subtotal * 0.15; // Diamond
  if (userTotalSpent >= 10000000) return subtotal * 0.1; // Gold
  if (userTotalSpent >= 5000000) return subtotal * 0.05; // Silver
  return 0; // Bronze
};
