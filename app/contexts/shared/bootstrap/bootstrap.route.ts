import { createHash } from "crypto";
import { Router } from "express";
import { container } from "tsyringe";
import { optionalAuthenticate } from "../../../middlewares/auth.middleware.js";
import { catchAsync } from "../../../shared/helpers/catchAsync.js";
import * as response from "../../../shared/helpers/response.js";
import { getRedisClient } from "../../../shared/redis/redis.client.js";
import { logger } from "../../../shared/logger/index.js";

import { SettingService } from "../setting/setting.service.js";
import { CategoryService } from "../../catalog/category/category.service.js";
import { BrandService } from "../../catalog/brand/brand.service.js";
import { FlashSaleService } from "../../engagement/marketing/flash-sale.service.js";
import { CartService } from "../../sales/cart/cart.service.js";

const BOOTSTRAP_PUBLIC_CACHE_KEY = "bootstrap:public:v1";
const L1_TTL_MS = 10_000; // 10s in-memory Flyweight snapshot
const L2_TTL_SEC = 60; // 60s shared Redis cache

interface PublicBootstrapData {
  settings: unknown;
  categories: unknown;
  brands: unknown;
  activeFlashSale: unknown;
}

/**
 * Flyweight Snapshot: 1 object bất biến + 1 ETag duy nhất chia sẻ cho mọi request.
 */
interface PublicBootstrapSnapshot {
  data: PublicBootstrapData;
  etag: string;
  expiresAt: number;
}

let l1Snapshot: PublicBootstrapSnapshot | null = null;
/**
 * Single-Flight Coalescing Proxy:
 * Khi cache hết hạn với N CCU cùng vào, chỉ 1 Promise duy nhất gọi DB/Redis;
 * N - 1 request còn lại await chung Promise này -> DB load O(1) thay vì O(CCU).
 */
let inFlightPublicLoad: Promise<PublicBootstrapSnapshot> | null = null;

function buildSnapshot(data: PublicBootstrapData, serialized?: string): PublicBootstrapSnapshot {
  const raw = serialized ?? JSON.stringify(data);
  const hash = createHash("sha256").update(raw).digest("base64url").slice(0, 16);
  return {
    data,
    etag: `W/"${hash}"`,
    expiresAt: Date.now() + L1_TTL_MS,
  };
}

export async function invalidateBootstrapCache(): Promise<void> {
  l1Snapshot = null;
  try {
    const redis = getRedisClient();
    if (redis) {
      await redis.del(BOOTSTRAP_PUBLIC_CACHE_KEY);
    }
  } catch (err) {
    logger.warn({ err }, "Failed to invalidate bootstrap cache");
  }
}

async function fetchPublicBootstrapSnapshot(): Promise<PublicBootstrapSnapshot> {
  const redis = getRedisClient();

  // L2: Redis cache
  if (redis) {
    try {
      const cached = await redis.get(BOOTSTRAP_PUBLIC_CACHE_KEY);
      if (cached) {
        const snapshot = buildSnapshot(JSON.parse(cached) as PublicBootstrapData, cached);
        l1Snapshot = snapshot;
        return snapshot;
      }
    } catch (err) {
      logger.warn({ err }, "Bootstrap Redis read failed, falling back to DB");
    }
  }

  // DB origin (chạy song song 4 service)
  const settingService = container.resolve(SettingService);
  const categoryService = container.resolve(CategoryService);
  const brandService = container.resolve(BrandService);
  const flashSaleService = container.resolve(FlashSaleService);

  const [settings, categories, brands, activeFlashSale] = await Promise.all([
    settingService.getSettings(),
    categoryService.getPublicCategories(),
    brandService.getPublicBrands(),
    flashSaleService.getActiveFlashSale(),
  ]);

  const data: PublicBootstrapData = {
    settings,
    categories,
    brands,
    activeFlashSale,
  };

  const serialized = JSON.stringify(data);
  const snapshot = buildSnapshot(data, serialized);
  l1Snapshot = snapshot;

  if (redis) {
    try {
      await redis.set(BOOTSTRAP_PUBLIC_CACHE_KEY, serialized, "EX", L2_TTL_SEC);
    } catch (err) {
      logger.warn({ err }, "Bootstrap Redis write failed");
    }
  }

  return snapshot;
}

async function getPublicBootstrapSnapshot(): Promise<PublicBootstrapSnapshot> {
  // L1 hit: O(1) RAM lookup, không Redis RTT, không JSON.parse
  if (l1Snapshot && l1Snapshot.expiresAt > Date.now()) {
    return l1Snapshot;
  }

  // Single-Flight Coalescing: tránh Cache Stampede
  if (!inFlightPublicLoad) {
    inFlightPublicLoad = fetchPublicBootstrapSnapshot().finally(() => {
      inFlightPublicLoad = null;
    });
  }

  return inFlightPublicLoad;
}

const router = Router();

/**
 * GET /api/bootstrap (Facade + Caching/Single-Flight Proxy + Flyweight ETag)
 */
router.get(
  "/",
  optionalAuthenticate,
  catchAsync(async (req, res) => {
    const userId = req.user?._id?.toString();
    const cartService = container.resolve(CartService);

    const [snapshot, cart] = await Promise.all([
      getPublicBootstrapSnapshot(),
      userId ? cartService.getCart(userId).catch(() => null) : Promise.resolve(null),
    ]);

    // Guest (không có private data): hỗ trợ ETag / 304 Not Modified -> O(1) bandwidth
    if (!req.user) {
      res.setHeader("ETag", snapshot.etag);
      res.setHeader("Cache-Control", "public, max-age=10, stale-while-revalidate=50");
      if (req.headers["if-none-match"] === snapshot.etag) {
        return res.status(304).end();
      }
    } else {
      res.setHeader("Cache-Control", "private, no-store");
    }

    const user = req.user
      ? {
          id: req.user._id.toString(),
          name: req.user.name,
          email: req.user.email,
          role: req.user.role,
          avatar: req.user.avatar,
          points: req.user.points ?? 0,
        }
      : null;

    return response.success(res, {
      ...snapshot.data,
      user,
      cart,
    });
  }),
);

export default router;
