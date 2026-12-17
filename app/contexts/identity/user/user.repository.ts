import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import type { Prisma } from "@prisma/client";

function mapUserRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    password: row.passwordHash,
    avatarUrl: row.avatar || "",
    loyaltyPoints: row.points ?? 0,
    savedVouchers: [],
  };
}

@injectable()
export class UserRepository {
  async findAll() {
    const rows = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => {
      const { passwordHash: _pw, ...safe } = r;
      return { ...safe, _id: r.id, avatarUrl: r.avatar || "" };
    });
  }

  async findStaffs(
    page: number = 1,
    limit: number = 20,
    search?: string,
    status?: string,
    role?: string,
    _hiringStatus?: string,
    _workingShift?: string,
  ) {
    const where: Record<string, any> = {
      role: role ? role : { in: ["owner", "manager", "staff"] },
    };
    if (status) where.isActive = status === "active";
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ];
    }

    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    const rolePriority: Record<string, number> = { owner: 3, manager: 2, staff: 1 };
    const sortedUsers = rows
      .map(mapUserRow)
      .sort((a, b) => (rolePriority[b.role] ?? 0) - (rolePriority[a.role] ?? 0));

    return {
      users: sortedUsers,
      total,
      limit,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findById(id: any, _select?: string): Promise<any> {
    const row = await prisma.user.findUnique({ where: { id: String(id) } });
    return mapUserRow(row);
  }

  async findActiveManagers() {
    return prisma.user.findMany({
      where: { role: { in: ["owner", "manager"] }, isActive: true },
      select: { email: true },
    });
  }

  async findByEmail(email: string, _session?: any): Promise<any> {
    const row = await prisma.user.findUnique({ where: { email } });
    return mapUserRow(row);
  }

  async findByPhone(phone: string, _session?: any): Promise<any> {
    const row = await prisma.user.findFirst({ where: { phone } });
    return mapUserRow(row);
  }

  async findOneBy(query: any, _session?: any): Promise<any> {
    const where: Record<string, any> = {};
    if (query.email) where.email = String(query.email);
    if (query.phone) where.phone = String(query.phone);
    if (query._id) where.id = String(query._id);
    const row = await prisma.user.findFirst({ where });
    return mapUserRow(row);
  }

  async create(data: Record<string, any>): Promise<any> {
    const row = await prisma.user.create({
      data: {
        name: data.name || "Guest",
        email:
          data.email ||
          `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@cosmetic.local`,
        passwordHash: data.password ?? data.passwordHash ?? null,
        phone: data.phone ?? null,
        avatar: data.avatarUrl ?? data.avatar ?? null,
        role: (data.role === "guest" ? "customer" : data.role) || "customer",
        isActive: data.isActive ?? true,
        points: Number(data.points ?? data.loyaltyPoints ?? 0),
        tier: data.tier || "bronze",
      },
    });
    return mapUserRow(row);
  }

  async createPointHistories(data: any[], session?: Prisma.TransactionClient) {
    const db = session ?? prisma;
    const rows = await Promise.all(
      data.map((d) =>
        db.pointHistory.create({
          data: {
            userId: String(d.userId),
            points: Number(d.points),
            type: d.type || "earn",
            reason: d.reason || d.description || "",
            orderId: d.orderId ? String(d.orderId) : null,
          },
        }),
      ),
    );
    return rows.map((r) => ({ ...r, _id: r.id }));
  }

  async findPointHistories(query: any, skip: number = 0, limit: number = 10) {
    const where: Record<string, any> = {};
    if (query.userId) where.userId = String(query.userId);
    const rows = await prisma.pointHistory.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });
    return rows.map((r) => ({ ...r, _id: r.id }));
  }

  countPointHistories(query: any) {
    const where: Record<string, any> = {};
    if (query.userId) where.userId = String(query.userId);
    return prisma.pointHistory.count({ where });
  }

  async save(user: any): Promise<any> {
    const id = String(user.id || user._id);
    const row = await prisma.user.update({
      where: { id },
      data: {
        name: user.name,
        email: user.email,
        passwordHash: user.password ?? user.passwordHash,
        phone: user.phone ?? null,
        avatar: user.avatarUrl ?? user.avatar ?? null,
        role: user.role === "guest" ? "customer" : user.role,
        isActive: user.isActive,
        points: user.points ?? user.loyaltyPoints,
        tier: user.tier,
      },
    });
    return mapUserRow(row);
  }

  async findOneAndUpdate(query: any, update: any, options?: { session?: Prisma.TransactionClient; returnDocument?: "before" | "after" }): Promise<any> {
    const inc = update.$inc || {};
    const set = update.$set || update;
    const db = options?.session ?? prisma;
    const where: Prisma.UserWhereInput = {};
    if (query._id) where.id = String(query._id);
    if (query.email) where.email = String(query.email);
    if (query.phone) where.phone = String(query.phone);
    if (query.points?.$gte !== undefined) where.points = { gte: Number(query.points.$gte) };
    const existing = await db.user.findFirst({ where, select: { id: true } });
    if (!existing) return null;
    const row = await db.user.update({
      where: { id: existing.id },
      data: {
        ...(set.name !== undefined ? { name: set.name } : {}),
        ...(set.isActive !== undefined ? { isActive: set.isActive } : {}),
        ...(set.tier !== undefined ? { tier: set.tier } : {}),
        ...(inc.points || inc.loyaltyPoints
          ? { points: { increment: Number(inc.points || inc.loyaltyPoints) } }
          : {}),
      },
    });
    return mapUserRow(row);
  }

  async aggregate(_pipeline: any[]): Promise<any[]> {
    return [];
  }

  async findLatestStaff(): Promise<any> {
    return null;
  }

  async createWithSession(data: any[], _session?: any): Promise<any[]> {
    const created = await Promise.all(data.map((d) => this.create(d)));
    return created;
  }

  async deleteById(id: string) {
    const row = await prisma.user.delete({ where: { id } }).catch(() => null);
    return mapUserRow(row);
  }

  async updateById(id: string, data: Record<string, any>): Promise<any> {
    const row = await prisma.user.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.email !== undefined ? { email: data.email } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.role !== undefined
          ? { role: data.role === "guest" ? "customer" : data.role }
          : {}),
        ...(data.points !== undefined ? { points: Number(data.points) } : {}),
      },
    });
    return mapUserRow(row);
  }

  async addSavedVoucher(userId: string, _voucherId: any): Promise<any> {
    return this.findById(userId);
  }

  async removeSavedVoucher(userId: string, _voucherId: any): Promise<any> {
    return this.findById(userId);
  }

  async findCustomers() {
    const rows = await prisma.user.findMany({
      where: { role: "customer", isActive: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => {
      const { passwordHash: _pw, ...safe } = r;
      return { ...safe, _id: r.id, avatarUrl: r.avatar || "" };
    });
  }

  async findOtpByPhone(phone: string) {
    const row = await prisma.otpCode.findFirst({
      where: { email: phone, purpose: "phone_otp" },
      orderBy: { createdAt: "desc" },
    });
    if (!row) return null;
    return { ...row, _id: row.id, phone, otpCode: row.code, isVerified: row.used };
  }

  async upsertOtp(phone: string, otpCode: string, expiresAt: Date) {
    await prisma.otpCode.deleteMany({ where: { email: phone, purpose: "phone_otp" } });
    const row = await prisma.otpCode.create({
      data: { email: phone, code: otpCode, purpose: "phone_otp", expiresAt, used: false },
    });
    return { ...row, _id: row.id, phone, otpCode: row.code, isVerified: false };
  }

  async markOtpVerified(phone: string) {
    const latest = await prisma.otpCode.findFirst({
      where: { email: phone, purpose: "phone_otp" },
      orderBy: { createdAt: "desc" },
    });
    if (!latest) return null;
    const row = await prisma.otpCode.update({
      where: { id: latest.id },
      data: { used: true },
    });
    return { ...row, _id: row.id, phone, otpCode: row.code, isVerified: true };
  }

  async deleteOtp(phone: string) {
    const res = await prisma.otpCode.deleteMany({
      where: { email: phone, purpose: "phone_otp" },
    });
    return { deletedCount: res.count };
  }
}
