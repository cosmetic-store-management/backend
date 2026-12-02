# Backend Module Architecture Standard

Mọi module nghiệp vụ trong `backend/app/contexts/<context>/<module>/` tuân thủ cấu trúc chuẩn 2 tầng: **Main Flow** và **Support Layers**.

```text
<module>/
├── <module>.route.ts         # [Main Flow] Định nghĩa route, auth, permission, validate, idempotency
├── <module>.controller.ts    # [Main Flow] Parse req, gọi service, trả response chuẩn + audit log
├── <module>.service.ts       # [Main Flow] Điều phối nghiệp vụ (không viết query DB trực tiếp)
├── <module>.repository.ts    # [Main Flow] Truy cập dữ liệu (Prisma / PostgreSQL ACID)
├── dto/                      # [Support] Zod request schemas & response mappers (Single Source of Truth)
├── domain/                   # [Support] Pure business rules, State Machines, constants (không phụ thuộc DB/HTTP)
├── types/                    # [Support] Strict TypeScript interfaces & Discriminated Unions (0 `any`)
├── adapters/ (optional)      # [Support] GoF Adapter/Strategy cho bên thứ 3 (Payment, Shipping)
└── <module>.cron.ts (opt)    # [Support] Scheduled jobs (hoặc chuyển sang BullMQ worker)
```

## Quy tắc bắt buộc
1. **Chiều phụ thuộc một chiều**: `route` → `controller` → `service` → `repository` (không đi ngược, không bỏ qua tầng).
2. **Không cross-context DB import**: Context A không import trực tiếp model/schema của Context B; giao tiếp qua Service interface hoặc BullMQ Queue.
3. **Pure `domain/`**: Logic trong `domain/` (như `order-state-machine.ts`) phải thuần TypeScript, unit-test được trong < 10ms không cần DB.
4. **Zero `any`**: Mọi input lấy từ `z.infer<typeof XxxSchema>` trong `dto/`.
