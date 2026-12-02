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

export async function disconnectRedis(): Promise<void> {
  if (redisInstance) {
    await redisInstance.quit();
    redisInstance = null;
    logger.info("🔴 Disconnected from Redis");
  }
}
