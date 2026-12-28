import { Redis } from "ioredis";
import { logger } from "../logger/index.js";

let redisInstance: Redis | null = null;

/**
 * Shared Redis Client (lazy connect).
 * Tự động dùng REDIS_URL khi chạy Docker/Production; trả về null nếu chưa cấu hình ở local dev.
 */
export function getRedisClient(): Redis | null {
  if (!process.env.REDIS_URL) return null;
  if (!redisInstance) {
    redisInstance = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: true,
    });
    redisInstance.on("connect", () => logger.info("🔴 Connected to Redis"));
    redisInstance.on("error", (err: Error) =>
      logger.error({ err }, "🔴 Redis error"),
    );
  }
  return redisInstance;
}

/**
 * Redis Lua Script — Atomic Stock Reservation (O(1), 0% Oversell).
 * KEYS[1]: stock key (vd: "stock:variant:<id>" hoặc "flashsale:<id>:variant:<id>")
 * ARGV[1]: quantity cần giữ chỗ
 * Return: >= 0 (tồn còn lại sau khi trừ) | -1 (key chưa khởi tạo) | -2 (không đủ tồn)
 */
const RESERVE_STOCK_LUA = `
local current = redis.call("GET", KEYS[1])
if not current then
  return -1
end
local qty = tonumber(ARGV[1])
local avail = tonumber(current)
if avail < qty then
  return -2
end
return redis.call("DECRBY", KEYS[1], qty)
`;

const RELEASE_STOCK_LUA = `
local current = redis.call("GET", KEYS[1])
if not current then
  return -1
end
return redis.call("INCRBY", KEYS[1], tonumber(ARGV[1]))
`;

export type StockReserveResult =
  | { status: "reserved"; remaining: number }
  | { status: "insufficient_stock" }
  | { status: "uninitialized" }
  | { status: "redis_unavailable" };

export async function reserveStockAtomic(
  key: string,
  quantity: number,
): Promise<StockReserveResult> {
  const redis = getRedisClient();
  if (!redis) return { status: "redis_unavailable" };

  const res = Number(
    await redis.eval(RESERVE_STOCK_LUA, 1, key, String(quantity)),
  );
  if (res === -1) return { status: "uninitialized" };
  if (res === -2) return { status: "insufficient_stock" };
  return { status: "reserved", remaining: res };
}

export async function releaseStockAtomic(
  key: string,
  quantity: number,
): Promise<number | null> {
  const redis = getRedisClient();
  if (!redis) return null;
  const res = Number(
    await redis.eval(RELEASE_STOCK_LUA, 1, key, String(quantity)),
  );
  return res === -1 ? null : res;
}

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

/**
 * Distributed lock across multiple variant IDs using Redis SET NX PX.
 * Keys are deduplicated and sorted ascending to prevent deadlocks.
 * Releases safely via Lua compare-and-delete in finally.
 */
export async function withVariantLocks<T>(
  variantIds: string[],
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const redis = getRedisClient();
  const sortedIds = [...new Set(variantIds.filter(Boolean))].sort();
  if (!redis || sortedIds.length === 0) {
    return fn();
  }

  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const acquiredKeys: string[] = [];
  const maxAttempts = 20;
  const retryDelayMs = 50;

  try {
    for (const id of sortedIds) {
      const lockKey = `lock:variant:${id}`;
      let locked = false;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const res = await redis.set(lockKey, token, "PX", ttlMs, "NX");
        if (res === "OK") {
          locked = true;
          acquiredKeys.push(lockKey);
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
      if (!locked) {
        throw new Error(`Could not acquire inventory lock for variant ${id}`);
      }
    }
    return await fn();
  } finally {
    await Promise.allSettled(
      acquiredKeys.map((key) => redis.eval(RELEASE_LOCK_LUA, 1, key, token)),
    );
  }
}

export async function disconnectRedis(): Promise<void> {
  if (redisInstance) {
    await redisInstance.quit();
    redisInstance = null;
    logger.info("🔴 Disconnected from Redis");
  }
}
