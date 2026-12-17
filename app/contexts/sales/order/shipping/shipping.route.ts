import { Router } from "express";
import * as controller from "./shipping.controller.js";
import { authenticate, requirePermission } from "../../../../middlewares/auth.middleware.js";
const router = Router();
router.post("/calculate", controller.postCalculate);
router.post("/orders/:orderId/create", authenticate, requirePermission("orders.manage"), controller.postCreateShipment);
router.post("/webhook", controller.postWebhook);

export default router;

