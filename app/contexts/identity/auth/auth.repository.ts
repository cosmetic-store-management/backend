import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

function mapUserRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    password: row.passwordHash,
    refreshTokens: [],
  };
}

@injectable()
export class AuthRepository {
  async findByPhone(phone: string) {
    const row = await prisma.user.findFirst({ where: { phone } });
    return mapUserRow(row);
  }

  async findByEmail(email: string) {
    const row = await prisma.user.findUnique({ where: { email } });
    return mapUserRow(row);
  }

  async findByIdWithPassword(id: string) {
    const row = await prisma.user.findUnique({ where: { id } });
    return mapUserRow(row);
  }

  async findByIdSafe(id: string) {
    const row = await prisma.user.findUnique({ where: { id } });
    if (!row) return null;
    const { passwordHash: _pw, ...safe } = row;
    return { ...safe, _id: row.id };
  }

  async findByEmailWithResetToken(email: string) {
    return this.findByEmail(email);
  }

  async findByPhoneWithResetToken(phone: string) {
    return this.findByPhone(phone);
  }

  async findByResetToken(_token: string): Promise<any> {
    return null;
  }

  async create(data: Record<string, any>) {
    const row = await prisma.user.create({
      data: {
        name: data.name || "User",
        email: data.email,
        passwordHash: data.password ?? data.passwordHash ?? null,
        phone: data.phone ?? null,
        avatar: data.avatarUrl ?? data.avatar ?? null,
        role: data.role || "customer",
        googleId: data.googleId ?? null,
        facebookId: data.facebookId ?? null,
      },
    });
    return mapUserRow(row);
  }

  async save(user: any) {
    const id = String(user.id || user._id);
    const row = await prisma.user.update({
      where: { id },
      data: {
        name: user.name,
        email: user.email,
        passwordHash: user.password ?? user.passwordHash,
        phone: user.phone ?? null,
        avatar: user.avatarUrl ?? user.avatar ?? null,
        role: user.role,
        isActive: user.isActive,
      },
    });
    return mapUserRow(row);
  }

  async findByIdWithRefreshToken(id: string) {
    return this.findByIdWithPassword(id);
  }

  async findOtpByEmail(email: string) {
    const row = await prisma.otpCode.findFirst({
      where: { email },
      orderBy: { createdAt: "desc" },
    });
    if (!row) return null;
    return {
      ...row,
      _id: row.id,
      otpCode: row.code,
      isVerified: row.used,
      attempts: 0,
    };
  }

  async upsertOtp(email: string, otpCode: string, expiresAt: Date) {
    await prisma.otpCode.deleteMany({ where: { email } });
    const row = await prisma.otpCode.create({
      data: { email, code: otpCode, expiresAt, used: false },
    });
    return { ...row, _id: row.id, otpCode: row.code, isVerified: false, attempts: 0 };
  }

  async markOtpVerified(email: string) {
    const latest = await prisma.otpCode.findFirst({
      where: { email },
      orderBy: { createdAt: "desc" },
    });
    if (!latest) return null;
    const row = await prisma.otpCode.update({
      where: { id: latest.id },
      data: { used: true },
    });
    return { ...row, _id: row.id, otpCode: row.code, isVerified: true, attempts: 0 };
  }

  async deleteOtp(email: string) {
    const res = await prisma.otpCode.deleteMany({ where: { email } });
    return { deletedCount: res.count };
  }

  async incrementOtpAttempts(email: string) {
    return this.findOtpByEmail(email);
  }
}
