import { z } from "zod";

export const CreateReturnRequestSchema = z.object({
  orderId: z.string().min(1, "orderId là bắt buộc"),
  reason: z.string().min(3, "Lý do đổi trả tối thiểu 3 ký tự").max(500),
  images: z.array(z.string().url()).max(5).optional().default([]),
  refundMethod: z.enum(["stripe", "cash", "transfer", "pos_card"]).optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().min(1),
        condition: z.enum(["resellable", "damaged"]).optional().default("resellable"),
        batchId: z.string().optional(),
      }),
    )
    .min(1, "Phải chọn ít nhất 1 sản phẩm để đổi trả"),
});

export const RejectReturnRequestSchema = z.object({
  rejectReason: z.string().min(3, "Lý do từ chối tối thiểu 3 ký tự").max(500),
});

export const ReceiveReturnRequestSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        condition: z.enum(["resellable", "damaged"]),
        batchId: z.string().optional(),
      }),
    )
    .optional(),
});

export type CreateReturnRequestInput = z.infer<typeof CreateReturnRequestSchema>;
export type RejectReturnRequestInput = z.infer<typeof RejectReturnRequestSchema>;
export type ReceiveReturnRequestInput = z.infer<typeof ReceiveReturnRequestSchema>;
