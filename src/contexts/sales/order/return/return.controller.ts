import { injectable, inject } from "tsyringe";
import { catchAsync } from "../../../../shared/helpers/catchAsync.js";
import * as response from "../../../../shared/helpers/response.js";
import { ReturnService } from "./return.service.js";
import { AuditLogService } from "../../../identity/audit-log/audit-log.service.js";

@injectable()
export class ReturnController {
  constructor(
    @inject(ReturnService) private readonly returnService: ReturnService,
    @inject(AuditLogService) private readonly auditService: AuditLogService,
  ) {}

  createReturn = catchAsync(async (req, res) => {
    const returnRequest = await this.returnService.createReturnRequest(
      req.user!,
      req.body,
    );
    return response.created(res, {
      message: "Tạo yêu cầu đổi trả thành công",
      returnRequest,
    });
  });

  listReturns = catchAsync(async (req, res) => {
    const { page, limit, status, orderCode } = req.query as Record<string, string>;
    const result = await this.returnService.listReturnRequests({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      status,
      orderCode,
    });
    return response.success(res, result);
  });

  getReturnById = catchAsync(async (req, res) => {
    const returnRequest = await this.returnService.getReturnRequestById(
      req.params.id as string,
    );
    return response.success(res, { returnRequest });
  });

  approveReturn = catchAsync(async (req, res) => {
    const returnRequest = await this.returnService.approveReturnRequest(
      req.params.id as string,
      req.user!._id.toString(),
    );
    await this.auditService.logAction(
      req.user!._id.toString(),
      req.user!.name,
      "update",
      "sales",
      `Duyệt yêu cầu đổi trả ${returnRequest?.code}`,
      req.ip || "127.0.0.1",
    );
    return response.success(res, {
      message: "Đã duyệt yêu cầu đổi trả",
      returnRequest,
    });
  });

  rejectReturn = catchAsync(async (req, res) => {
    const returnRequest = await this.returnService.rejectReturnRequest(
      req.params.id as string,
      req.body.rejectReason,
      req.user!._id.toString(),
    );
    await this.auditService.logAction(
      req.user!._id.toString(),
      req.user!.name,
      "update",
      "sales",
      `Từ chối yêu cầu đổi trả ${returnRequest?.code}`,
      req.ip || "127.0.0.1",
    );
    return response.success(res, {
      message: "Đã từ chối yêu cầu đổi trả",
      returnRequest,
    });
  });

  receiveReturn = catchAsync(async (req, res) => {
    const returnRequest = await this.returnService.receiveReturnRequest(
      req.params.id as string,
      req.body || {},
      req.user!._id.toString(),
    );
    await this.auditService.logAction(
      req.user!._id.toString(),
      req.user!.name,
      "update",
      "inventory",
      `Nhận hàng hoàn trả ${returnRequest?.code} và cập nhật kho theo lô`,
      req.ip || "127.0.0.1",
    );
    return response.success(res, {
      message: "Đã nhận hàng trả về và cập nhật tồn kho",
      returnRequest,
    });
  });

  refundReturn = catchAsync(async (req, res) => {
    const returnRequest = await this.returnService.refundReturnRequest(
      req.params.id as string,
      req.user!._id.toString(),
    );
    await this.auditService.logAction(
      req.user!._id.toString(),
      req.user!.name,
      "update",
      "sales",
      `Hoàn tiền yêu cầu đổi trả ${returnRequest?.code}`,
      req.ip || "127.0.0.1",
    );
    return response.success(res, {
      message: "Hoàn tiền thành công",
      returnRequest,
    });
  });
}
