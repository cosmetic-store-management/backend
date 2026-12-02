import { PrismaClient } from "@prisma/client";
import { logger } from "../logger/index.js";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function connectPostgres(): Promise<void> {
  await prisma.$connect();
  logger.info("🐘 Connected to PostgreSQL via Prisma");
}

export async function disconnectPostgres(): Promise<void> {
  await prisma.$disconnect();
  logger.info("🐘 Disconnected from PostgreSQL");
}
