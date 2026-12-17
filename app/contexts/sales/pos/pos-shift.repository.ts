import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";
import { assertPosShiftTransition, type PosShiftStatus } from "./pos-shift.domain.js";

@injectable()
export class PosShiftRepository {
  async findOpenByOperator(operatorId: string) {
    return prisma.posShift.findFirst({ where: { operatorId, status: "open" } });
  }

  async open(operatorId: string, openingCash: number, code: string) {
    if (await this.findOpenByOperator(operatorId)) {
      throw new Error("Operator already has an open POS shift");
    }
    return prisma.posShift.create({ data: { operatorId, openingCash, code } });
  }

  async close(id: string, actualCash: number, closingNote?: string) {
    const shift = await prisma.posShift.findUnique({ where: { id } });
    if (!shift) throw new Error("POS shift not found");
    assertPosShiftTransition(shift.status as PosShiftStatus, "closed");

    const sales = await prisma.order.aggregate({
      where: { posShiftId: id, channel: "pos", paymentStatus: "paid" },
      _sum: { totalAmount: true },
    });
    const expectedCash = Number(shift.openingCash) + Number(sales._sum.totalAmount || 0);
    return prisma.posShift.update({
      where: { id },
      data: {
        status: "closed",
        closedAt: new Date(),
        expectedCash,
        actualCash,
        variance: actualCash - expectedCash,
        closingNote,
      },
    });
  }

  async reconcile(id: string, note?: string) {
    const shift = await prisma.posShift.findUnique({ where: { id } });
    if (!shift) throw new Error("POS shift not found");
    assertPosShiftTransition(shift.status as PosShiftStatus, "reconciled");
    return prisma.posShift.update({
      where: { id },
      data: { status: "reconciled", closingNote: note ?? shift.closingNote },
    });
  }

  async summary(id: string) {
    const [shift, paymentTotals] = await Promise.all([
      prisma.posShift.findUnique({ where: { id }, include: { orders: { select: { id: true, code: true, totalAmount: true, paymentMethod: true, paymentStatus: true } } } }),
      prisma.order.groupBy({ by: ["paymentMethod"], where: { posShiftId: id, channel: "pos" }, _sum: { totalAmount: true }, _count: { _all: true } }),
    ]);
    if (!shift) throw new Error("POS shift not found");
    return { shift, paymentTotals };
  }
}

