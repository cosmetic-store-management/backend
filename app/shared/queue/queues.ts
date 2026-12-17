import { Queue } from "bullmq";

export const QUEUE_NAMES = {
  EMAIL: "email-queue",
  AUDIT_LOG: "audit-log-queue",
  ORDER_POST_PROCESS: "order-post-process-queue",
  STOCK_SYNC: "stock-sync-queue",
  MAINTENANCE: "maintenance-queue",
} as const;

export interface EmailJobPayload {
  to: string;
  subject: string;
  html: string;
}

export interface AuditLogJobPayload {
  userId?: string;
  userName: string;
  action: string;
  domain: string;
  description: string;
  ipAddress: string;
}

export interface OrderPostProcessPayload {
  orderId: string;
  orderCode: string;
  userId?: string | null;
}

export function getBullConnection() {
  const url = new URL(process.env.REDIS_URL || "redis://localhost:6379");
  return {
    host: url.hostname,
    port: Number(url.port) || 6379,
    password: url.password || undefined,
    maxRetriesPerRequest: null,
  };
}

let queuesInitialized = false;
let emailQueueInstance: Queue<EmailJobPayload> | null = null;
let auditLogQueueInstance: Queue<AuditLogJobPayload> | null = null;
let orderPostProcessQueueInstance: Queue<OrderPostProcessPayload> | null = null;

function initQueues() {
  if (queuesInitialized || !process.env.REDIS_URL) return;
  const connection = getBullConnection();
  const defaultJobOptions = {
    attempts: 3,
    backoff: { type: "exponential" as const, delay: 2000 },
    removeOnComplete: 500,
    removeOnFail: 1000,
  };

  emailQueueInstance = new Queue<EmailJobPayload>(QUEUE_NAMES.EMAIL, {
    connection,
    defaultJobOptions,
  });
  auditLogQueueInstance = new Queue<AuditLogJobPayload>(QUEUE_NAMES.AUDIT_LOG, {
    connection,
    defaultJobOptions,
  });
  orderPostProcessQueueInstance = new Queue<OrderPostProcessPayload>(
    QUEUE_NAMES.ORDER_POST_PROCESS,
    { connection, defaultJobOptions },
  );
  queuesInitialized = true;
}

export function getEmailQueue() {
  initQueues();
  return emailQueueInstance;
}

export function getAuditLogQueue() {
  initQueues();
  return auditLogQueueInstance;
}

export function getOrderPostProcessQueue() {
  initQueues();
  return orderPostProcessQueueInstance;
}
