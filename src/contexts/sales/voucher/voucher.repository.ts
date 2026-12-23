/**
 * voucher.repository.ts
 * Data access layer cho Voucher module (Prisma + PostgreSQL).
 */
import { injectable, inject } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";
import { UserRepository } from "../../identity/user/user.repository.js";

function mapVoucherRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    discountValue: Number(row.discountValue),
    minOrderValue: Number(row.minOrderValue),
    maxDiscountAmount:
      row.maxDiscountAmount !== null && row.maxDiscountAmount !== undefined
        ? Number(row.maxDiscountAmount)
        : undefined,
    usedBy: [],
    ttlMinutes: 0,
  };
}

function buildVoucherWhere(query: Record<string, any> = {}) {
  const where: Record<string, any> = {};
  if (query.isActive !== undefined) where.isActive = Boolean(query.isActive);
  if (query.code) {
    where.code =
      typeof query.code === "string"
        ? query.code
        : { contains: query.code.$regex || "", mode: "insensitive" };
  }
  if (query.discountType) where.discountType = String(query.discountType);
  return where;
}

@injectable()
export class VoucherRepository {
  constructor(
    @inject(UserRepository) private readonly userRepository: UserRepository,
  ) {}

  findAll = async (query: Record<string, any> = {}, skip = 0, limit = 0) => {
    const rows = await prisma.voucher.findMany({
      where: buildVoucherWhere(query),
      orderBy: { createdAt: "desc" },
      ...(skip > 0 ? { skip } : {}),
      ...(limit > 0 ? { take: limit } : {}),
    });
    return rows.map(mapVoucherRow);
  };

  countDocuments = (query: Record<string, any> = {}) =>
    prisma.voucher.count({ where: buildVoucherWhere(query) });

  findById = async (id: string) => {
    const row = await prisma.voucher.findUnique({ where: { id } });
    return mapVoucherRow(row);
  };

  findByCode = async (code: string) => {
    const row = await prisma.voucher.findUnique({
      where: { code: code.toUpperCase() },
    });
    return mapVoucherRow(row);
  };

  findByCodeExact = async (code: string) => {
    const row = await prisma.voucher.findUnique({ where: { code } });
    return mapVoucherRow(row);
  };

  create = async (data: any) => {
    const row = await prisma.voucher.create({
      data: {
        code: String(data.code).toUpperCase(),
        discountType: data.discountType || "fixed",
        discountValue: Number(data.discountValue),
        minOrderValue: Number(data.minOrderValue || 0),
        maxDiscountAmount:
          data.maxDiscountAmount !== undefined
            ? Number(data.maxDiscountAmount)
            : null,
        usageLimit: Number(data.usageLimit || 0),
        usedCount: Number(data.usedCount || 0),
        startDate: new Date(data.startDate || Date.now()),
        endDate: new Date(data.endDate || Date.now() + 30 * 86400 * 1000),
        isActive: data.isActive ?? true,
      },
    });
    return mapVoucherRow(row);
  };

  save = async (voucher: any) => {
    const id = String(voucher.id || voucher._id);
    const row = await prisma.voucher.update({
      where: { id },
      data: {
        code: voucher.code ? String(voucher.code).toUpperCase() : undefined,
        discountType: voucher.discountType,
        discountValue:
          voucher.discountValue !== undefined
            ? Number(voucher.discountValue)
            : undefined,
        minOrderValue:
          voucher.minOrderValue !== undefined
            ? Number(voucher.minOrderValue)
            : undefined,
        maxDiscountAmount:
          voucher.maxDiscountAmount !== undefined
            ? Number(voucher.maxDiscountAmount)
            : null,
        usageLimit:
          voucher.usageLimit !== undefined ? Number(voucher.usageLimit) : undefined,
        usedCount:
          voucher.usedCount !== undefined ? Number(voucher.usedCount) : undefined,
        startDate: voucher.startDate ? new Date(voucher.startDate) : undefined,
        endDate: voucher.endDate ? new Date(voucher.endDate) : undefined,
        isActive: voucher.isActive,
      },
    });
    return mapVoucherRow(row);
  };

  findByIdAndDelete = async (id: string) => {
    const row = await prisma.voucher.delete({ where: { id } }).catch(() => null);
    return mapVoucherRow(row);
  };

  atomicIncrementUsage = async (
    code: string,
    _userId?: string,
    session?: Prisma.TransactionClient,
    maxAllowed?: number,
  ) => {
    const upper = code.toUpperCase();
    const db = session ?? prisma;
    const voucher = await db.voucher.findUnique({ where: { code: upper } });
    if (!voucher) {
      throw new Error("Voucher is out of uses or does not exist.");
    }
    const limit =
      maxAllowed !== undefined && maxAllowed !== -1
        ? maxAllowed
        : voucher.usageLimit;
    if (limit > 0 && voucher.usedCount >= limit) {
      throw new Error("Voucher is out of uses or does not exist.");
    }

    const updated = await db.voucher.updateMany({
      where: {
        id: voucher.id,
        ...(limit > 0 ? { usedCount: { lt: limit } } : {}),
      },
      data: { usedCount: { increment: 1 } },
    });
    if (updated.count === 0) {
      throw new Error("Voucher is out of uses or does not exist.");
    }
    const row = await db.voucher.findUnique({ where: { id: voucher.id } });
    return mapVoucherRow(row);
  };

  atomicDecrementUsage = async (
    code: string,
    _userId?: string,
    session?: Prisma.TransactionClient,
  ) => {
    const upper = code.toUpperCase();
    const db = session ?? prisma;
    await db.voucher.updateMany({
      where: { code: upper, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
    const row = await db.voucher.findUnique({ where: { code: upper } });
    return mapVoucherRow(row);
  };

  setUsedBy = async (voucherId: any, _objectIds: any[]) => {
    return this.findById(String(voucherId));
  };

  // ── Wallet (User's saved vouchers) ──────────────────────────────────────────

  findUserWithVouchers = (userId: string) =>
    this.userRepository.findById(userId);

  addVoucherToWallet = (userId: string, voucherId: any) =>
    this.userRepository.addSavedVoucher(userId, voucherId);

  removeVoucherFromWallet = (userId: string, voucherId: any) =>
    this.userRepository.removeSavedVoucher(userId, voucherId);

  // ── Voucher Reservation ─────────────────────────────────────────────────────

  checkReservationExists = async (voucherId: any, userId: string) => {
    const found = await prisma.voucherReservation.findFirst({
      where: { voucherId: String(voucherId), userId: String(userId) },
      select: { id: true },
    });
    return found ? { _id: found.id } : null;
  };

  deleteReservation = async (
    voucherId: any,
    userId: string,
    session?: Prisma.TransactionClient,
  ) => {
    const db = session ?? prisma;
    const res = await db.voucherReservation.deleteMany({
      where: { voucherId: String(voucherId), userId: String(userId) },
    });
    return { deletedCount: res.count };
  };

  findActiveReservations = async (voucherId: any) => {
    const rows = await prisma.voucherReservation.findMany({
      where: { voucherId: String(voucherId), expiresAt: { gt: new Date() } },
    });
    return rows.map((r) => ({ ...r, _id: r.id }));
  };

  findUserReservations = async (userId: string) => {
    const rows = await prisma.voucherReservation.findMany({
      where: { userId: String(userId), expiresAt: { gt: new Date() } },
    });
    return rows.map((r) => ({ ...r, _id: r.id }));
  };

  countActiveReservations = (voucherId: any) =>
    prisma.voucherReservation.count({
      where: { voucherId: String(voucherId), expiresAt: { gt: new Date() } },
    });

  findUserById = (userId: string) => this.userRepository.findById(userId);

  createReservation = async (data: any) => {
    const row = await prisma.voucherReservation.create({
      data: {
        voucherId: String(data.voucherId),
        userId: String(data.userId),
        orderCode: data.orderCode ?? null,
        expiresAt: new Date(data.expiresAt || Date.now() + 15 * 60 * 1000),
      },
    });
    return { ...row, _id: row.id };
  };
}
