import { injectable } from "tsyringe";
import { prisma } from "../../../../shared/database/prisma.js";

function mapTx(row: any): any {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    amount: Number(row.amount),
  };
}

@injectable()
export class TransactionRepository {
  async createTransaction(data: any, _session?: any): Promise<any> {
    const providerTransactionId = String(
      data.providerTransactionId || data.transactionId || `TX-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    const row = await prisma.paymentTransaction.upsert({
      where: { providerTransactionId },
      create: {
        orderId: String(data.orderId),
        paymentMethod: String(data.paymentMethod || data.method || "unknown"),
        providerTransactionId,
        amount: Number(data.amount),
        currency: data.currency || "VND",
        type: data.type || "charge",
        status: data.status || "pending",
        metaData: data.metaData ?? data.details ?? undefined,
      },
      update: {
        status: data.status || undefined,
        metaData: data.metaData ?? data.details ?? undefined,
      },
    });
    return mapTx(row);
  }

  async createTransactions(data: any[], _session?: any): Promise<any[]> {
    const results = await prisma.$transaction(
      data.map((d) => {
        const providerTransactionId = String(
          d.providerTransactionId || d.transactionId || `TX-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        );
        return prisma.paymentTransaction.upsert({
          where: { providerTransactionId },
          create: {
            orderId: String(d.orderId),
            paymentMethod: String(d.paymentMethod || d.method || "unknown"),
            providerTransactionId,
            amount: Number(d.amount),
            currency: d.currency || "VND",
            type: d.type || "charge",
            status: d.status || "pending",
            metaData: d.metaData ?? d.details ?? undefined,
          },
          update: {
            status: d.status || undefined,
            metaData: d.metaData ?? d.details ?? undefined,
          },
        });
      }),
    );
    return results.map(mapTx);
  }

  async findTransactionsByOrderId(orderId: any): Promise<any[]> {
    const rows = await prisma.paymentTransaction.findMany({
      where: { orderId: String(orderId) },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapTx);
  }

  async findOneAndUpdate(
    query: Record<string, any>,
    update: Record<string, any>,
    _options?: any,
  ): Promise<any> {
    const where: Record<string, any> = {};
    if (query.providerTransactionId) {
      where.providerTransactionId = String(query.providerTransactionId);
    }
    if (query.orderId) where.orderId = String(query.orderId);
    if (query._id) where.id = String(query._id);

    const existing = await prisma.paymentTransaction.findFirst({ where });
    if (!existing) return null;

    const setData = update.$set || update;
    const row = await prisma.paymentTransaction.update({
      where: { id: existing.id },
      data: {
        ...(setData.status !== undefined ? { status: setData.status } : {}),
        ...(setData.metaData !== undefined ? { metaData: setData.metaData } : {}),
      },
    });
    return mapTx(row);
  }

  async findOne(query: Record<string, any>): Promise<any> {
    const where: Record<string, any> = {};
    if (query.providerTransactionId) {
      where.providerTransactionId = String(query.providerTransactionId);
    }
    if (query.orderId) where.orderId = String(query.orderId);
    if (query.type) where.type = String(query.type);
    if (query.status) where.status = String(query.status);

    const row = await prisma.paymentTransaction.findFirst({ where });
    return mapTx(row);
  }
}
