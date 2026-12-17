import { createNoopSession } from "../../../../shared/database/prisma.js";
import Stripe from "stripe";
import crypto from "crypto";
import {
  notFound,
  badRequest,
} from "../../../../shared/errors/httpErrors.js";
import { sendOrderSuccessEmail } from "../../../../shared/email/email.service.js";
import { injectable, inject, container } from "tsyringe";
import { UserService } from "../../../identity/user/user.service.js";
import { OrderRepository } from "../order.repository.js";
import { TransactionRepository } from "../transaction/transaction.repository.js";
import { SettingRepository } from "../../../shared/setting/setting.repository.js";
import { InventoryRepository } from "../../../catalog/inventory/inventory.repository.js";

import { logger } from "../../../../shared/logger/index.js";
import {
  assertPaymentStatusTransition,
} from "./domain/payment-state-machine.js";
import type { PaymentStatus } from "../models/order.schema.js";

// Lazy initialize Stripe so that dotenv has time to populate process.env
let stripeInstance: Stripe | null = null;
const getStripe = () => {
  if (!stripeInstance) {
    stripeInstance = new Stripe(
      process.env.STRIPE_SECRET_KEY || "sk_test_mock",
      {
        apiVersion: "2024-04-10" as any,
      },
    );
  }
  return stripeInstance;
};

@injectable()
export class PaymentService {
  private transitionPaymentStatus(order: { paymentStatus: PaymentStatus }, next: PaymentStatus): void {
    assertPaymentStatusTransition(order.paymentStatus, next);
    order.paymentStatus = next;
  }

  constructor(
    @inject(OrderRepository) private readonly orderRepo: OrderRepository,
    @inject(TransactionRepository) private readonly transactionRepo: TransactionRepository,
    @inject(UserService) private readonly userService: UserService,
    @inject(SettingRepository) private readonly settingRepo: SettingRepository,
    @inject(InventoryRepository) private readonly inventoryRepo: InventoryRepository,
  ) {}

  createStripePaymentIntent = async (orderId: string) => {
  const order = await this.orderRepo.findOrderById(orderId);
  if (!order) throw notFound("Order not found");

  if (order.orderStatus !== "pending") {
    throw badRequest("The order is not in pending payment status");
  }

  // VND is a zero-decimal currency in Stripe
  const amount = Math.round(order.totalAmount);

  // Create a PaymentIntent with the order amount and currency
  const paymentIntent = await getStripe().paymentIntents.create({
    amount,
    currency: "vnd",
    metadata: {
      orderId: order._id.toString(),
    },
  });

  return {
    clientSecret: paymentIntent.client_secret,
  };
};

  handleStripeWebhook = async (payload: any, signature: string) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  let event: Stripe.Event;

  try {
    if (!webhookSecret) {
      if (process.env.NODE_ENV === "production") {
        throw badRequest("Missing STRIPE_WEBHOOK_SECRET in the production environment");
      }
      // For local testing without signature verification if secret is missing
      event = JSON.parse(payload.toString());
    } else {
      event = getStripe().webhooks.constructEvent(
        payload,
        signature,
        webhookSecret,
      );
    }
  } catch (err: any) {
    throw badRequest(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case "payment_intent.succeeded": {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const orderId = paymentIntent.metadata.orderId;

      if (orderId) {
        const order = await this.orderRepo.findOrderById(orderId);
      if (orderId) {
        // Start transaction FIRST to ensure Atomicity and use findOneAndUpdate to prevent Race Condition
        const session = createNoopSession();
        session.startTransaction();
        try {
          // Only fetch and update if the order is still pending
          const order: any = await this.orderRepo.findOneAndUpdateOrder(
            { _id: orderId, orderStatus: "pending" },
            { 
              $set: {
                orderStatus: "processing",
                paymentStatus: "paid",
                transactionId: paymentIntent.id
              }
            },
            { session, new: true }
          );

          if (order) {
            // Create payment transaction record
            await this.transactionRepo.createTransactions([{
              orderId: order._id,
              amount: paymentIntent.amount,
              method: "stripe",
              status: "success",
              type: "charge",
              transactionId: paymentIntent.id,
              details: {
                paymentIntentId: paymentIntent.id,
                receiptUrl:
                  (paymentIntent.latest_charge as any)?.receipt_url ?? null,
              },
            }], session);

            await session.commitTransaction();
            await this.inventoryRepo.updateStockReservationsForOrder(
              order._id.toString(),
              "reserved",
              "confirmed",
            );

            // Ghi log thanh toán thành công
            logger.info(`[Stripe Webhook] Order ${order.code} has been paid.`);

            // Gửi email xác nhận thanh toán thành công
            const res = await this.userService.getUserEmail(order.userId!.toString());
            if (res.email) {
              sendOrderSuccessEmail(res.email, order.code, order.totalAmount).catch(logger.error);
            }
          } else {
            // The order does not exist or is not pending (it may already have been handled by the cancellation cron)
            const existingOrder = await this.orderRepo.findOrderById(orderId);
            if (existingOrder && existingOrder.orderStatus !== "pending" && existingOrder.paymentStatus !== "paid") {
              // Payment succeeded but the order was cancelled -> move it to refund flow
              this.transitionPaymentStatus(existingOrder, "refund_pending");
              await this.orderRepo.saveOrder(existingOrder, session);
              
              await this.transactionRepo.createTransactions([{
                orderId: existingOrder._id,
                amount: paymentIntent.amount,
                method: "stripe",
                status: "success", // Funds have been received
                type: "charge",
                transactionId: paymentIntent.id,
                details: {
                  paymentIntentId: paymentIntent.id,
                  note: `Customer paid successfully but the order is currently in ${existingOrder.orderStatus} status. Refund required.`
                },
              }], session);
            }
            await session.commitTransaction();
          }
        } catch (error) {
          await session.abortTransaction();
          logger.error({ err: error }, "Error while processing the Stripe webhook succeeded event:");
          throw error;
        } finally {
          await session.endSession();
        }
      }
      }
      break;
    }
    case "payment_intent.payment_failed": {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const orderId = paymentIntent.metadata.orderId;

      if (orderId) {
        await this.transactionRepo.createTransactions([{
          orderId,
          amount: paymentIntent.amount,
          method: "stripe",
          status: "failed",
          type: "charge",
          transactionId: paymentIntent.id,
          details: { error: paymentIntent.last_payment_error?.message },
        }]);
      }
      break;
    }
    default:
      logger.info(`Unhandled event type ${event.type}`);
  }

  return true;
};

  // --- SEPAY WEBHOOK (AUTO-CONFIRM BANK TRANSFER) ---

  handleSepayWebhook = async (payload: any, authHeader: string) => {
  // 1. Check the security token to ensure the request comes from SePay
  const webhookSetting = await this.settingRepo.findByKey("global_settings");
  const configuredToken = webhookSetting?.value?.sepayWebhookToken;
  
  if (!configuredToken) {
    throw badRequest("The system has not configured a security token for SePay");
  }

  // SePay gửi API Key dạng "Apikey [TOKEN]" trong header Authorization
  const requestToken = authHeader?.replace("Apikey ", "")?.trim();
  if (requestToken !== configuredToken) {
    throw badRequest("Invalid webhook token");
  }

  const { content, transferAmount } = payload;
  if (!content || !transferAmount) {
    throw badRequest("Payload is missing content or transferAmount");
  }

  // 2. Parse the content to find the order code.
  // The default VietQR syntax we generate is: GLOWUP [Order Code]
  const match = content.match(/GLOWUP\s+([A-Z0-9]+)/i);
  if (!match) {
    // No valid order code was found in the transfer content
    logger.info(`[SePay Webhook] Skipping transaction: order code does not match - "${content}"`);
    return true; // Return true so SePay does not resend the webhook
  }

  const orderCode = match[1].toUpperCase();

  // 3. Update the order
  const order = await this.orderRepo.findOne({ code: orderCode });
  if (!order) {
    logger.info(`[SePay Webhook] Order code ${orderCode} was not found in the system.`);
    return true; 
  }

  if (order.orderStatus !== "pending") {
    logger.info(`[SePay Webhook] Order ${orderCode} is not in pending payment status (current: ${order.orderStatus}). Admin manual review is required.`);
    
    // If the order was cancelled but the customer still transferred money, record it in PaymentTransaction for review
    if (order.paymentStatus !== "paid") {
      const session = createNoopSession();
      session.startTransaction();
      try {
        this.transitionPaymentStatus(order, "refund_pending");
        await this.orderRepo.saveOrder(order, session);
        
        await this.transactionRepo.createTransactions([{
          orderId: order._id,
          amount: Number(transferAmount),
          method: "transfer",
          status: "success", // Funds have been received
          type: "charge",
          transactionId: payload.referenceCode || payload.id || `SEPAY_${Date.now()}`,
          details: { rawPayload: payload, note: `Customer transferred late while the order was in ${order.orderStatus} status. Refund required.` },
        }], session);
        await session.commitTransaction();
        await this.inventoryRepo.updateStockReservationsForOrder(
          order._id.toString(),
          "reserved",
          "confirmed",
        );
      } catch (error) {
        await session.abortTransaction();
        logger.error({ err: error }, "[SePay Webhook] Error while saving late transaction log:");
      } finally {
        await session.endSession();
      }
    }
    return true;
  }

  if (order.paymentStatus === "paid") {
    return true;
  }

  // If the transfer amount is greater than or equal to the amount due
  if (Number(transferAmount) >= order.totalAmount) {
    const session = createNoopSession();
    session.startTransaction();
    try {
      // Use findOneAndUpdate to lock and avoid race conditions if SePay sends two webhooks at once
      const updatedOrder: any = await this.orderRepo.findOneAndUpdateOrder(
        { _id: order._id, orderStatus: "pending" },
        { 
          $set: { 
            orderStatus: "processing",
            paymentStatus: "paid"
          }
        },
        { session, new: true }
      );

      if (updatedOrder) {
        // Lưu transaction
        await this.transactionRepo.createTransactions([{
          orderId: order._id,
          amount: Number(transferAmount),
          method: "transfer",
          status: "success",
          type: "charge",
          transactionId: payload.referenceCode || payload.id || `SEPAY_${Date.now()}`,
          details: { rawPayload: payload },
        }], session);

        await session.commitTransaction();
        await this.inventoryRepo.updateStockReservationsForOrder(
          order._id.toString(),
          "reserved",
          "confirmed",
        );
        logger.info(`[SePay Webhook] Payment confirmed successfully for order ${orderCode}!`);

        if (order.userId) {
          const userService = container.resolve(UserService);
          this.userService.getUserEmail(order.userId.toString())
            .then(res => {
              if (res.email) {
                sendOrderSuccessEmail(res.email, updatedOrder.code, updatedOrder.totalAmount)
                  .catch(err => logger.error({ err: err }, "Error sending order success email:"));
              }
            });
        }
      } else {
        await session.commitTransaction(); // It may already have been updated
      }
    } catch (error) {
      await session.abortTransaction();
      logger.error({ err: error }, "[SePay Webhook] Error while updating the order:");
      throw error;
    } finally {
      await session.endSession();
    }
  } else {
    logger.info(`[SePay Webhook] Transfer amount (${transferAmount}) is lower than the order total (${order.totalAmount}). Admin manual review is required.`);
    // Record the underpayment transaction in the DB for admin review
    const session = createNoopSession();
    session.startTransaction();
    try {
      await this.transactionRepo.createTransactions([{
        orderId: order._id,
        amount: Number(transferAmount),
        method: "transfer",
        status: "pending",
        type: "charge",
        transactionId: payload.referenceCode || payload.id || `SEPAY_${Date.now()}`,
        details: { rawPayload: payload, note: `Underpaid transfer: sent ${transferAmount}, required ${order.totalAmount}` },
      }], session);
      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction();
      logger.error({ err: error }, "[SePay Webhook] Error while saving underpayment transaction log:");
    } finally {
      await session.endSession();
    }
  }

  return true;
};

// --- LOOKUP BANK ACCOUNT NAME ---
  lookupBankAccount = async (bin: string, accountNumber: string) => {
  const clientId = process.env.VIETQR_CLIENT_ID;
  const apiKey = process.env.VIETQR_API_KEY;

  if (!clientId || !apiKey) {
    // Nếu dev chưa cấu hình key thì mock ra tên demo
    return { accountName: "NGUYEN VAN A (DEMO)" };
  }

  try {
    const response = await fetch("https://api.vietqr.io/v2/lookup", {
      method: "POST",
      headers: {
        "x-client-id": clientId,
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ bin, accountNumber }),
    });
    
    const data = await response.json();
    if (data.code === "00" && data.data?.accountName) {
      return { accountName: data.data.accountName };
    }
    if (data.code === "47" || (data.desc && data.desc.includes("Free Plan"))) {
      throw new Error("The free VietQR API plan no longer supports lookup. Please upgrade your Casso/VietQR account.");
    }
    throw new Error(data.desc || "Account information not found");
  } catch (error: any) {
    throw badRequest(error.message || "Error while looking up account information");
  }
};

// --- REFUND PAYMENT ---
  refundPayment = async (orderId: string, session?: any) => {
  const order = await this.orderRepo.findOrderById(orderId);
  if (!order) throw notFound("Order not found");

  if (order.paymentStatus !== "paid") {
    return; // No refund is needed if payment has not succeeded
  }

  // Tìm giao dịch thanh toán thành công gần nhất
  const transactions = await this.transactionRepo.findTransactionsByOrderId(orderId);
  let transaction = null;
  if (transactions && transactions.length > 0) {
    // sort by createdAt descending
    transactions.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    transaction = transactions[0];
  }

  if (!transaction) {
    logger.info(`[Refund] No original payment transaction was found for order ${order.code}. Marking for manual handling.`);
    this.transitionPaymentStatus(order, "refund_pending");
    if (!session) {
      await this.orderRepo.saveOrder(order, session);
    }
    return;
  }

  try {
    if ((transaction as any).paymentMethod === "stripe") {
      const paymentIntentId = (transaction as any).details?.paymentIntentId;
      if (paymentIntentId) {
        // Stripe Refund API
        const refund = await getStripe().refunds.create({
          payment_intent: paymentIntentId,
          reason: "requested_by_customer"
        });

        // Tạo giao dịch Refund
        await this.transactionRepo.createTransactions([{
          orderId,
          amount: refund.amount,
          method: (transaction as any).paymentMethod,
          status: "success",
          type: "refund",
          transactionId: refund.id,
          details: { refundId: refund.id },
        }], session);

        this.transitionPaymentStatus(order, "refunded");
      } else {
        this.transitionPaymentStatus(order, "refund_pending");
      }
    } else {
      // For SePay / bank transfers, auto refund is not possible, so mark it for manual refund
      this.transitionPaymentStatus(order, "refund_pending");
      
      await this.transactionRepo.createTransactions([{
        orderId: order._id,
        amount: transaction.amount,
        paymentMethod: (transaction as any).paymentMethod,
        status: "pending", // Awaiting manual admin processing
        type: "refund",
        transactionId: `REFUND_${Date.now()}`,
        details: { note: "Manual refund requested because the customer cancelled the order." },
      }], session);
    }
    
    if (!session) {
      await this.orderRepo.saveOrder(order, session);
    }
  } catch (error: any) {
    logger.error({ err: error.message }, `[Refund] Error while refunding order ${order.code}:`);
    this.transitionPaymentStatus(order, "refund_pending");
    if (!session) {
      await this.orderRepo.saveOrder(order, session);
    }
  }
};

  handlePayosWebhook = async (payload: any, signatureHeader: string) => {
  const { code, desc, data, signature } = payload;
  
  if (!data) {
    throw badRequest("PayOS Payload is missing data");
  }

  // 1. Check signature if Checksum Key is configured
  const webhookSetting = await this.settingRepo.findByKeyLean("general_settings");
  const checksumKey = process.env.PAYOS_CHECKSUM_KEY || webhookSetting?.value?.payosChecksumKey;

  if (checksumKey) {
    // Sort keys alphabetically
    const sortedKeys = Object.keys(data).sort();
    const queryParts = sortedKeys.map(key => {
      let value = data[key];
      if (value === null || value === undefined) {
        value = "";
      }
      return `${key}=${value}`;
    });
    const queryString = queryParts.join("&");
    const computedSignature = crypto
      .createHmac("sha256", checksumKey)
      .update(queryString)
      .digest("hex");

    if (computedSignature !== signature && computedSignature !== signatureHeader) {
      throw badRequest("Invalid PayOS signature");
    }
  } else {
    console.warn("⚠️ PayOS Checksum Key is not configured — signature verification skipped.");
  }

  if (code !== "00" && desc !== "success") {
    logger.info(`[PayOS Webhook] Payment failed or pending: code = ${code}, desc = ${desc}`);
    return true;
  }

  // 2. Parse the description to find the order code
  const description = data.description || "";
  const match = description.match(/(ONL|OFF|ORD)\d+/i);
  let orderCode = "";

  if (match) {
    orderCode = match[0].toUpperCase();
  } else if (data.orderCode) {
    orderCode = String(data.orderCode);
  }

  if (!orderCode) {
    logger.info(`[PayOS Webhook] Skipping: could not extract order code from description "${description}" or data "${data.orderCode}"`);
    return true;
  }

  // 3. Update the order
  const order = await this.orderRepo.findOne({
    $or: [
      { code: orderCode },
      { code: new RegExp(orderCode, "i") }
    ]
  });

  if (!order) {
    logger.info(`[PayOS Webhook] Order code ${orderCode} was not found in the system.`);
    return true;
  }

  if (order.orderStatus !== "pending") {
    logger.info(`[PayOS Webhook] Order ${order.code} is not in pending status (current: ${order.orderStatus}).`);
    return true;
  }

  if (order.paymentStatus === "paid") {
    return true;
  }

  const transferAmount = data.amount || 0;
  if (Number(transferAmount) >= order.totalAmount) {
    const session = createNoopSession();
    session.startTransaction();
    try {
      const updatedOrder: any = await this.orderRepo.findOneAndUpdateOrder(
        { _id: order._id, orderStatus: "pending" },
        { 
          $set: { 
            orderStatus: "processing",
            paymentStatus: "paid"
          }
        },
        { session, new: true }
      );

      if (updatedOrder) {
        await this.transactionRepo.createTransactions([{
          orderId: order._id,
          amount: Number(transferAmount),
          method: "transfer",
          status: "success",
          type: "charge",
          transactionId: data.reference || `PAYOS_${Date.now()}`,
          details: { rawPayload: payload },
        }], session);

        await session.commitTransaction();
        logger.info(`[PayOS Webhook] Payment confirmed successfully for order ${order.code}!`);

        if (order.userId) {
          const userService = container.resolve(UserService);
          this.userService.getUserEmail(order.userId.toString())
            .then(res => {
              if (res.email) {
                sendOrderSuccessEmail(res.email, updatedOrder.code, updatedOrder.totalAmount)
                  .catch(err => logger.error({ err: err }, "Error sending order success email:"));
              }
            });
        }
      } else {
        await session.commitTransaction();
      }
    } catch (error) {
      await session.abortTransaction();
      logger.error({ err: error }, "[PayOS Webhook] Error while updating order status:");
      throw error;
    } finally {
      await session.endSession();
    }
  } else {
    logger.info(`[PayOS Webhook] Received amount (${transferAmount}) is lower than order total (${order.totalAmount}). Manual audit required.`);
  }

  return true;
  };
}
