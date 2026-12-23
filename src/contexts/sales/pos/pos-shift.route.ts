import { Router } from "express";
import { container } from "tsyringe";
import { authenticate, authorize } from "../../../middlewares/auth.middleware.js";
import { PosShiftController } from "./pos-shift.controller.js";

const router = Router();
const controller = container.resolve(PosShiftController);
const staff = ["owner", "manager", "staff"] as const;

router.use(authenticate, authorize(...staff));
router.get("/open", controller.openCurrent);
router.post("/", controller.open);
router.patch("/:id/close", controller.close);
router.patch("/:id/reconcile", authorize("owner", "manager"), controller.reconcile);
router.get("/:id/summary", controller.summary);

export default router;

