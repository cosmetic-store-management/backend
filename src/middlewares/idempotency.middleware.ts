import type { Request, Response, NextFunction } from "express";
import NodeCache from "node-cache";
import { getRedisClient } from "../shared/redis/redis.client.js";

/**
 * Multi-Replica Safe Idempotency Middleware (TTL 24h).
 * - Production / Docker (có REDIS_URL): dùng Redis SET NX EX để khóa in-flight
 *   và lưu response đồng bộ giữa nhiều backend replicas.
 * - Local Dev / Test (không có REDIS_URL): fallback sang NodeCache + Set in-memory.
 */
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;
const IN_FLIGHT_TTL_SECONDS = 60;

const memoryCache = new NodeCache({
  stdTTL: IDEMPOTENCY_TTL_SECONDS,
  checkperiod: 600,
  useClones: false,
});
const memoryInFlight = new Set<string>();

interface CachedIdempotentResponse {
  statusCode: number;
  body: unknown;
}

export function idempotencyMiddleware(options: { required?: boolean } = {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const rawKey = req.header("Idempotency-Key") || req.header("idempotency-key");
    if (!rawKey) {
      if (options.required) {
        return res.status(400).json({
          success: false,
          message: "Header Idempotency-Key là bắt buộc cho thao tác này",
        });
      }
      return next();
    }

    const userScope = req.user?._id?.toString() || req.ip || "anon";
    const baseKey = `idem:${userScope}:${req.method}:${req.baseUrl}${req.path}:${rawKey.trim()}`;
    const lockKey = `${baseKey}:lock`;
    const redis = getRedisClient();

    if (redis) {
      try {
        const cachedRaw = await redis.get(baseKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as CachedIdempotentResponse;
          res.setHeader("X-Idempotent-Replayed", "true");
          return res.status(cached.statusCode).json(cached.body);
        }

        const acquired = await redis.set(
          lockKey,
          "1",
          "EX",
          IN_FLIGHT_TTL_SECONDS,
          "NX",
        );
        if (!acquired) {
          return res.status(409).json({
            success: false,
            message: "Yêu cầu với Idempotency-Key này đang được xử lý, vui lòng chờ",
          });
        }

        const originalJson = res.json.bind(res);
        res.json = ((body: unknown) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const payload: CachedIdempotentResponse = {
              statusCode: res.statusCode,
              body,
            };
            void redis.set(
              baseKey,
              JSON.stringify(payload),
              "EX",
              IDEMPOTENCY_TTL_SECONDS,
            );
          }
          void redis.del(lockKey);
          return originalJson(body);
        }) as typeof res.json;

        res.on("close", () => {
          void redis.del(lockKey);
        });

        return next();
      } catch {
        // Fallback sang in-memory nếu Redis tạm thời gián đoạn
      }
    }

    // ── In-memory fallback (dev/test) ────────────────────────────────────────
    const cached = memoryCache.get<CachedIdempotentResponse>(baseKey);
    if (cached) {
      res.setHeader("X-Idempotent-Replayed", "true");
      return res.status(cached.statusCode).json(cached.body);
    }

    if (memoryInFlight.has(baseKey)) {
      return res.status(409).json({
        success: false,
        message: "Yêu cầu với Idempotency-Key này đang được xử lý, vui lòng chờ",
      });
    }

    memoryInFlight.add(baseKey);
    const originalJson = res.json.bind(res);

    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        memoryCache.set<CachedIdempotentResponse>(baseKey, {
          statusCode: res.statusCode,
          body,
        });
      }
      memoryInFlight.delete(baseKey);
      return originalJson(body);
    }) as typeof res.json;

    res.on("close", () => {
      memoryInFlight.delete(baseKey);
    });

    return next();
  };
}

export function clearIdempotencyCache() {
  memoryCache.flushAll();
  memoryInFlight.clear();
}
