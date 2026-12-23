import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

function mapAuditLog(row: any) {
  return {
    ...row,
    _id: row.id,
    domain: row.module,
    description: row.detail,
  };
}

@injectable()
export class AuditLogRepository {
  countLogsBefore(date: Date) {
    return prisma.auditLog.count({
      where: { createdAt: { lt: date } },
    });
  }

  async findLogsBefore(date: Date) {
    const rows = await prisma.auditLog.findMany({
      where: { createdAt: { lt: date } },
    });
    return rows.map(mapAuditLog);
  }

  async deleteLogsBefore(date: Date) {
    const result = await prisma.auditLog.deleteMany({
      where: { createdAt: { lt: date } },
    });
    return { deletedCount: result.count };
  }

  async createLog(data: {
    userId?: string;
    userName: string;
    action:
      | "create"
      | "update"
      | "delete"
      | "login"
      | "logout"
      | "import"
      | "checkout"
      | "export";
    domain: "identity" | "catalog" | "inventory" | "sales" | "settings" | "system";
    description: string;
    ipAddress: string;
  }) {
    const row = await prisma.auditLog.create({
      data: {
        userId: data.userId || null,
        userName: data.userName,
        action: data.action,
        module: data.domain,
        detail: data.description,
        ipAddress: data.ipAddress,
      },
    });
    return mapAuditLog(row);
  }

  async findByQuery(query: Record<string, any>, page: number, limit: number) {
    const where: Record<string, any> = {};
    if (query.domain) where.module = query.domain;
    if (query.action) where.action = query.action;
    if (query.userId) where.userId = String(query.userId);
    if (query.createdAt) {
      where.createdAt = {};
      if (query.createdAt.$gte) where.createdAt.gte = query.createdAt.$gte;
      if (query.createdAt.$lte) where.createdAt.lte = query.createdAt.$lte;
    }

    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);
    return { logs: rows.map(mapAuditLog), total, limit, page, totalPages };
  }
}
