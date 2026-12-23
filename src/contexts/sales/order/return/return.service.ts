import { injectable, inject } from "tsyringe";
import { generateUniqueCode } from "../../../../shared/helpers/crypto-code.js";
import { badRequest, forbidden, notFound } from "../../../../shared/errors/httpErrors.js";
import { OrderRepository } from "../order.repository.js";
import { TransactionRepository } from "../transaction/transaction.repository.js";
import { ReturnRepository } from "./return.repository.js";
import { InventoryService } from "../../../catalog/inventory/inventory.service.js";
import { invalidateReportCache } from "../../../shared/report/report.repository.js";
import type {
  CreateReturnRequestInput,
  ReceiveReturnRequestInput,
} from "./dto/return.request.dto.js";
import type { ReturnItemDraft } from "./types/return.types.js";

@injectable()
export class ReturnService {
  constructor(
    @inject(ReturnRepository) private readonly returnRepo: ReturnRepository,
    @inject(InventoryService) private readonly inventoryService: InventoryService,
    @inject(OrderRepository) private readonly orderRepo: OrderRepository,
    @inject(TransactionRepository) private readonly transactionRepo: TransactionRepository,
  ) {}

  createReturnRequest = async (
    actor: { _id: any; role?: string },
    input: CreateReturnRequestInput,
  ) => {
    const order = await this.orderRepo.findOrderById(String(input.orderId));
    if (!order) throw notFound("Đơn hàng không tồn tại");

    const isAdminOrStaff = actor.role && actor.role !== "customer";
    if (!isAdminOrStaff && order.userId?.toString() !== actor._id.toString()) {
      throw forbidden("Bạn không có quyền tạo yêu cầu đổi trả cho đơn hàng này");
    }

    if (order.orderStatus !== "completed") {
      throw badRequest("Chỉ có thể đổi trả đơn hàng đã hoàn thành");
    }

    // Calculate already requested/returned quantities per variant
    const existingReturns = await this.returnRepo.findByOrderId(order._id);
    const alreadyReturnedMap = new Map<string, number>();
    for (const ret of existingReturns) {
      for (const item of ret.items) {
        const key = item.variantId.toString();
        alreadyReturnedMap.set(key, (alreadyReturnedMap.get(key) || 0) + item.quantity);
      }
    }

    const returnItems: ReturnItemDraft[] = [];
    let totalRefundAmount = 0;

    for (const reqItem of input.items) {
      const orderItem = order.items.find(
        (i: any) => i.variantId.toString() === reqItem.variantId,
      );
      if (!orderItem) {
        throw badRequest(`Sản phẩm ${reqItem.variantId} không có trong đơn hàng`);
      }

      const prevReturned = alreadyReturnedMap.get(reqItem.variantId) || 0;
      const maxReturnable = orderItem.quantity - prevReturned;
      if (reqItem.quantity > maxReturnable) {
        throw badRequest(
          `Sản phẩm "${orderItem.productName}" chỉ còn tối đa ${maxReturnable} sản phẩm có thể đổi trả`,
        );
      }

      const refundAmount = orderItem.price * reqItem.quantity;
      totalRefundAmount += refundAmount;

      returnItems.push({
        productId: orderItem.productId.toString(),
        variantId: orderItem.variantId.toString(),
        productName: orderItem.productName,
        variantName: orderItem.variantName,
        quantity: reqItem.quantity,
        unitPrice: orderItem.price,
        refundAmount,
        condition: reqItem.condition || "resellable",
        batchId: reqItem.batchId || null,
      });
    }

    const code = generateUniqueCode("RMA");
    const defaultRefundMethod =
      order.paymentMethod === "stripe"
        ? "stripe"
        : order.paymentMethod === "cash"
          ? "cash"
          : order.paymentMethod === "pos_card"
            ? "pos_card"
            : "transfer";

    const created = await this.returnRepo.create({
      code,
      orderId: order._id as string,
      orderCode: order.code,
      userId: order.userId,
      channel: order.channel,
      status: "pending",
      reason: input.reason,
      images: input.images || [],
      items: returnItems,
      totalRefundAmount,
      refundMethod: input.refundMethod || defaultRefundMethod,
    });

    return created;
  };

  listReturnRequests = async (query: {
    page?: number;
    limit?: number;
    status?: string;
    orderCode?: string;
  }) => {
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.orderCode) {
      filter.orderCode = { $regex: query.orderCode, $options: "i" };
    }
    return this.returnRepo.findPaginated(
      filter,
      Number(query.page) || 1,
      Math.min(Number(query.limit) || 20, 100),
    );
  };

  getReturnRequestById = async (id: string) => {
    const doc = await this.returnRepo.findById(id);
    if (!doc) throw notFound("Yêu cầu đổi trả không tồn tại");
    return doc;
  };

  approveReturnRequest = async (id: string, operatorId: string) => {
    const doc = await this.returnRepo.findById(id);
    if (!doc) throw notFound("Yêu cầu đổi trả không tồn tại");
    if (doc.status !== "pending") {
      throw badRequest("Chỉ có thể duyệt yêu cầu đang ở trạng thái pending");
    }
    return this.returnRepo.updateStatus(id, "approved", {
      processedBy: String(operatorId),
      approvedAt: new Date(),
    });
  };

  rejectReturnRequest = async (
    id: string,
    rejectReason: string,
    operatorId: string,
  ) => {
    const doc = await this.returnRepo.findById(id);
    if (!doc) throw notFound("Yêu cầu đổi trả không tồn tại");
    if (doc.status !== "pending") {
      throw badRequest("Chỉ có thể từ chối yêu cầu đang ở trạng thái pending");
    }
    return this.returnRepo.updateStatus(id, "rejected", {
      rejectReason,
      processedBy: String(operatorId),
    });
  };

  receiveReturnRequest = async (
    id: string,
    input: ReceiveReturnRequestInput,
    operatorId: string,
  ) => {
    const doc = await this.returnRepo.findById(id);
    if (!doc) throw notFound("Yêu cầu đổi trả không tồn tại");
    if (doc.status !== "approved") {
      throw badRequest("Yêu cầu đổi trả phải được duyệt trước khi nhận hàng");
    }

    // Apply inspector condition/batch overrides if provided
    if (input.items && input.items.length > 0) {
      const overrideMap = new Map(input.items.map((i) => [i.variantId, i]));
      for (const item of doc.items) {
        const override = overrideMap.get(item.variantId.toString());
        if (override) {
          item.condition = override.condition;
          if (override.batchId) {
            item.batchId = override.batchId;
          }
        }
      }
    }

    for (const item of doc.items) {
      await this.inventoryService.restockFromReturn({
        productId: item.variantId.toString(),
        variantId: item.variantId.toString(),
        quantity: item.quantity,
        condition: (item.condition as "resellable" | "damaged") || "resellable",
        batchId: item.batchId?.toString() || null,
        unitPrice: Number(item.unitPrice),
        operatorId,
      });
    }

    return this.returnRepo.updateStatus(id, "received", {
      receivedAt: new Date(),
      processedBy: operatorId,
    });
  };

  refundReturnRequest = async (id: string, operatorId: string) => {
    const doc = await this.returnRepo.findById(id);
    if (!doc) throw notFound("Yêu cầu đổi trả không tồn tại");
    if (doc.status !== "received") {
      throw badRequest("Cần xác nhận đã nhận hàng trả về trước khi hoàn tiền");
    }

    await this.transactionRepo.createTransaction({
      orderId: doc.orderId,
      paymentMethod: doc.refundMethod,
      providerTransactionId: `REFUND-${doc.code}`,
      amount: Number(doc.totalRefundAmount),
      currency: "VND",
      type: "refund",
      status: "success",
      metaData: {
        returnRequestId: doc.id,
        returnCode: doc.code,
        processedBy: operatorId,
      },
    });

    const updated = await this.returnRepo.updateStatus(id, "refunded", {
      refundedAt: new Date(),
      processedBy: operatorId,
    });

    const order = await this.orderRepo.findOrderById(String(doc.orderId));
    if (order) {
      const returns = await this.returnRepo.findByOrderId(String(doc.orderId));
      const returnedByVariant = new Map<string, number>();
      for (const request of returns) {
        if (request.status === "rejected") continue;
        for (const item of request.items) {
          const key = String(item.variantId);
          returnedByVariant.set(key, (returnedByVariant.get(key) || 0) + item.quantity);
        }
      }
      const isFullyReturned = order.items.every(
        (item: any) => (returnedByVariant.get(String(item.variantId)) || 0) >= item.quantity,
      );
      await this.orderRepo.findOneAndUpdateOrder(
        { _id: String(doc.orderId) },
        {
          $set: {
            orderStatus: isFullyReturned ? "returned" : "completed",
            paymentStatus: isFullyReturned ? "refunded" : "partially_refunded",
          },
        },
        { new: true },
      );
    }

    invalidateReportCache();
    return updated;
  };
}
