import { Request, Response } from "express";
import { injectable, inject } from "tsyringe";
import { PosShiftRepository } from "./pos-shift.repository.js";
import { catchAsync } from "../../../shared/helpers/catchAsync.js";

@injectable()
export class PosShiftController {
  constructor(@inject(PosShiftRepository) private readonly repo: PosShiftRepository) {}

  openCurrent = catchAsync(async (req: Request, res: Response) => {
    const shift = await this.repo.findOpenByOperator(String((req as any).user._id));
    res.json({ success: true, data: { shift } });
  });

  open = catchAsync(async (req: Request, res: Response) => {
    const shift = await this.repo.open(String((req as any).user._id), Number(req.body.openingCash), req.body.code);
    res.status(201).json({ success: true, data: shift });
  });

  close = catchAsync(async (req: Request, res: Response) => {
    const shift = await this.repo.close(String(req.params.id), Number(req.body.actualCash), req.body.closingNote);
    res.json({ success: true, data: shift });
  });

  reconcile = catchAsync(async (req: Request, res: Response) => {
    const shift = await this.repo.reconcile(String(req.params.id), req.body.note);
    res.json({ success: true, data: shift });
  });

  summary = catchAsync(async (req: Request, res: Response) => {
    res.json({ success: true, data: await this.repo.summary(String(req.params.id)) });
  });
}

