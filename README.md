# Cosmetic Shop Commerce Backend

Commerce Backend là nguồn sự thật cho catalog, giá, tồn kho, giỏ hàng, đơn
hàng, thanh toán, vận chuyển và đổi trả. Repository này được build và deploy
độc lập với Frontend và AI Shopping Assistant.

## Runtime và cấu trúc

- Express 5 + TypeScript + Prisma/PostgreSQL.
- Redis cho idempotency, reservation và BullMQ.
- HTTP API và worker là hai process dùng chung một image.
- `app/contexts/` chứa identity, catalog, sales, engagement và shared.
- `prisma/schema/` chứa schema/migrations; `tests/` chứa unit/integration.

Backend không import code từ Frontend hoặc AI. Hai repository đó chỉ giao tiếp
qua HTTP contract.

---

## Cài đặt & Chạy

```bash
# Cài dependencies
npm install

# Dev server (hot reload)
npm run dev

# TypeScript check
npm run typecheck

# Build production
npm run build
```

---

## Biến môi trường

Copy `.env.example` thành `.env` tại root repository:

```env
PORT=3001
NODE_ENV=development
DATABASE_URL="postgresql://cosmetic:cosmetic_secret@localhost:5432/cosmetic_shop?schema=public"
REDIS_URL=redis://localhost:6379
JWT_SECRET=your_jwt_secret_min_32_chars
JWT_REFRESH_SECRET=your_refresh_secret_min_32_chars
JWT_EXPIRES_IN=15m
CORS_ORIGIN=http://localhost:5173
FRONTEND_URL=http://localhost:5173
SHIPPING_WEBHOOK_SECRET=change-me
```

Sau khi PostgreSQL hoạt động, đồng bộ schema bằng:

```bash
npx prisma migrate deploy
```

---

## Chạy Tests

```bash
# Production schema migration
npm run prisma:migrate:deploy
```

```bash
# Tất cả tests (unit + integration)
npm test

# Chỉ unit tests (nhanh, không cần DB)
npm run test:unit

# Chỉ integration tests (cần DATABASE_URL)
npm run test:integration

# Watch mode (phát triển)
npm run test:watch

# Coverage report
npm run test:coverage
```

## Deployment contract

Frontend gọi backend qua `VITE_API_URL`; AI gọi backend qua `BACKEND_URL`.
Production cần cấu hình `CORS_ORIGIN` và `FRONTEND_URL` bằng URL thật của
Frontend. Không dùng hostname Docker như `backend`, `postgres` hoặc `qdrant`
trong deployment độc lập trừ khi các container thực sự cùng network.

```bash
docker build -t cosmetic-commerce-backend .
docker run --env-file .env.docker -p 3001:5000 cosmetic-commerce-backend
```

Worker dùng cùng image nhưng override command:

```bash
node dist/worker.js
```

---

## API Endpoints

### Auth (`/api/auth`)

| Method | Path               | Mô tả                         |
| ------ | ------------------ | ----------------------------- |
| POST   | `/register`        | Đăng ký tài khoản             |
| POST   | `/public/login`    | Đăng nhập khách hàng          |
| POST   | `/admin/login`     | Đăng nhập quản trị            |
| POST   | `/refresh`         | Làm mới access token          |
| POST   | `/logout`          | Đăng xuất                     |
| GET    | `/me`              | Thông tin người dùng hiện tại |
| POST   | `/change-password` | Đổi mật khẩu                  |
| POST   | `/forgot-password` | Quên mật khẩu                 |
| POST   | `/reset-password`  | Đặt lại mật khẩu              |

### Products (`/api/products`)

| Method | Path         | Mô tả                        |
| ------ | ------------ | ---------------------------- |
| GET    | `/`          | Danh sách sản phẩm công khai |
| GET    | `/:slug`     | Chi tiết sản phẩm            |
| GET    | `/admin/all` | Danh sách admin (auth)       |
| POST   | `/admin`     | Tạo sản phẩm (admin)         |
| PUT    | `/admin/:id` | Cập nhật sản phẩm (admin)    |
| DELETE | `/admin/:id` | Xóa sản phẩm (admin)         |

### Orders (`/api/orders`)

| Method | Path                | Mô tả                         |
| ------ | ------------------- | ----------------------------- |
| GET    | `/my-orders`        | Đơn hàng của tôi              |
| POST   | `/preview`          | Xem trước đơn hàng (checkout) |
| POST   | `/`                 | Tạo đơn hàng                  |
| POST   | `/:id/cancel`       | Hủy đơn hàng                  |
| GET    | `/admin/all`        | Tất cả đơn hàng (admin)       |
| PATCH  | `/admin/:id/status` | Cập nhật trạng thái (admin)   |

### Vouchers (`/api/vouchers`)

| Method | Path              | Mô tả                           |
| ------ | ----------------- | ------------------------------- |
| POST   | `/validate`       | Kiểm tra voucher trước checkout |
| GET    | `/wallet`         | Ví voucher của tôi              |
| POST   | `/wallet/collect` | Lưu voucher vào ví              |
| GET    | `/admin/all`      | Tất cả vouchers (admin)         |
| POST   | `/admin`          | Tạo voucher (admin)             |
| PUT    | `/admin/:id`      | Cập nhật voucher (admin)        |

### Reviews (`/api/reviews`)

| Method | Path           | Mô tả                                |
| ------ | -------------- | ------------------------------------ |
| GET    | `/product/:id` | Reviews của sản phẩm                 |
| POST   | `/`            | Tạo review (auth, verified purchase) |
| PUT    | `/:id`         | Cập nhật review (chủ review)         |
| DELETE | `/:id`         | Xóa review                           |
| GET    | `/admin/all`   | Tất cả reviews (admin)               |

### Inventory (`/api/inventory`)

| Method | Path              | Mô tả                         |
| ------ | ----------------- | ----------------------------- |
| GET    | `/suppliers`      | Danh sách nhà cung cấp        |
| POST   | `/suppliers`      | Tạo nhà cung cấp              |
| POST   | `/goods-receipts` | Nhập kho                      |
| GET    | `/goods-receipts` | Lịch sử nhập kho              |
| POST   | `/stock/adjust`   | Điều chỉnh tồn kho (kiểm kho) |
| GET    | `/stock/low`      | Cảnh báo hàng sắp hết         |

---

## Kiến trúc

### 3-Tier Architecture

```
HTTP Request
    ↓
Controller (routing, request parsing, response)
    ↓
Service (business logic, validation, orchestration)
    ↓
Repository (data access, DB queries)
    ↓
Prisma Schema (PostgreSQL)
```

### DTOs (Data Transfer Objects)

- **Request DTOs**: Zod schemas cho input validation (`*.request.dto.ts`)
- **Response DTOs**: Interface + mapper function để transform DB documents (`*.response.dto.ts`)

Ví dụ chuẩn:

```typescript
// product.response.dto.ts
export interface ProductResponse { id: string; name: string; slug: string; ... }
export const mapProduct = (p: ProductDocument): ProductResponse => ({ ... });

// product.service.ts
const products = await productRepo.findPublic(query, skip, limit);
return products.map(mapProduct); // Luôn map qua DTO
```

### Error Handling

```typescript
// shared/errors/httpErrors.ts
throw badRequest("Validation error"); // 400
throw unauthorized("Token hết hạn"); // 401
throw forbidden("Không có quyền"); // 403
throw notFound("Không tìm thấy"); // 404
throw conflict("Đã tồn tại"); // 409
```

---

## Bảo mật

- **Helmet** - Security headers
- **express-mongo-sanitize** - NoSQL injection protection
- **express-rate-limit** - Rate limiting
- **bcryptjs** - Password hashing (salt rounds: 12)
- **JWT** - Stateless auth với access token (15m) + refresh token (7d) rotation
- **sanitize-html** - XSS protection cho rich text (product description)
- **Zod** - Schema validation cho tất cả input

---

## Luồng Checkout

```
Preview Order → Validate Voucher → Check Stock → Create Order
→ Increment Voucher Usage → Deduct Stock → Send Confirmation Email
```

Khi hủy/trả hàng:

```
Cancel/Return Order → Restore Stock → Decrement Voucher Usage
→ Restore Points → Refund (if paid)
```
