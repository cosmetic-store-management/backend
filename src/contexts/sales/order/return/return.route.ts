import { Router } from "express";
import { container } from "tsyringe";
import {
  authenticate,
  isAuthenticated,
  requirePermission,
} from "../../../../middlewares/auth.middleware.js";
import { idempotencyMiddleware } from "../../../../middlewares/idempotency.middleware.js";
import { validate } from "../../../../middlewares/validate.middleware.js";
import {
  CreateReturnRequestSchema,
  ReceiveReturnRequestSchema,
  RejectReturnRequestSchema,
} from "./dto/return.request.dto.js";
import { ReturnController } from "./return.controller.js";

const router = Router();
const controller = container.resolve(ReturnController);

router.post(
  "/",
  authenticate,
  isAuthenticated,
  idempotencyMiddleware(),
  validate(CreateReturnRequestSchema),
  controller.createReturn,
);
router.get(
  "/admin/list",
  authenticate,
  requirePermission("orders.view"),
  controller.listReturns,
);
router.get(
  "/:id",
  authenticate,
  isAuthenticated,
  controller.getReturnById,
);
router.patch(
  "/admin/:id/approve",
  authenticate,
  requirePermission("orders.manage"),
  controller.approveReturn,
);
router.patch(
  "/admin/:id/reject",
  authenticate,
  requirePermission("orders.manage"),
  validate(RejectReturnRequestSchema),
  controller.rejectReturn,
);
router.patch(
  "/admin/:id/receive",
  authenticate,
  requirePermission("orders.manage"),
  validate(ReceiveReturnRequestSchema),
  controller.receiveReturn,
);
router.patch(
  "/admin/:id/refund",
  authenticate,
  requirePermission("orders.manage"),
  controller.refundReturn,
);

export default router;
