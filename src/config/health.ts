import { Router } from "express";
import os from "os";
import { prisma } from "../shared/database/prisma.js";
import { getRedisClient } from "../shared/redis/redis.client.js";

const router = Router();

router.get("/live", (_req, res) => {
  res.status(200).json({ status: "ok", uptime: Math.floor(process.uptime()) });
});

router.get("/", async (_req, res) => {
  let dbStatus: "connected" | "disconnected" = "disconnected";
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = "connected";
  } catch {
    dbStatus = "disconnected";
  }

  let redisStatus: "connected" | "disabled" | "disconnected" = "disabled";
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.ping();
      redisStatus = "connected";
    } catch {
      redisStatus = "disconnected";
    }
  }

  const isHealthy = dbStatus === "connected";
  const memTotal = os.totalmem();
  const memFree = os.freemem();
  const memUsedPct = Math.round(((memTotal - memFree) / memTotal) * 100);
  const memHealthy = memUsedPct < 90;
  const overall = isHealthy && memHealthy ? "ok" : "degraded";

  res.status(isHealthy ? 200 : 503).json({
    status: overall,
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    version: process.env.npm_package_version ?? "unknown",
    services: {
      database: dbStatus,
      redis: redisStatus,
      memory: {
        status: memHealthy ? "ok" : "high",
        usedPct: memUsedPct,
        totalMb: Math.round(memTotal / 1024 / 1024),
        freeMb: Math.round(memFree / 1024 / 1024),
      },
    },
  });
});

export default router;
