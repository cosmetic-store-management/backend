# GlowUp Cosmetics — Commerce Backend

Commerce API and background worker for **GlowUp Cosmetics**, serving as the source of truth for catalog, FEFO batch inventory, online & POS orders, payments, shipping, and returns.

- **Production API:** https://glowup-api.chqv.tech/api
- **Healthcheck:** https://glowup-api.chqv.tech/api/health
- **Frontend Repository:** https://github.com/cosmetic-store-management/frontend

---

## 1. System Architecture

```mermaid
flowchart LR
  FE["Frontend (Vercel)"] -->|HTTPS| CF["Cloudflare Tunnel"]
  CF --> API["Express 5 API"]
  API --> PG["PostgreSQL 16 (Prisma)"]
  API --> RD["Redis 7 (Idempotency / Cache / Queue)"]
  RD --> WK["BullMQ Worker"]
  WK --> PG
```

---

## 2. Key Engineering Decisions

### FEFO Batch Inventory (Cosmetics Domain)
- **Problem:** Cosmetics expire; tracking a single flat stock count causes expired batches to ship or go unnoticed.
- **Approach:** Model inventory at the batch level with expiry dates and deduct stock using **First Expired, First Out (FEFO)** during checkout and POS fulfillment, paired with expiry/low-stock alerts.
- **Trade-off:** Higher query complexity on fulfillment than flat stock counters, justified by inventory accuracy and zero-expired-goods compliance.

### Transactional Checkout & Idempotency
- **Problem:** Concurrent online/POS checkouts and retried requests can oversell limited stock or create duplicate orders.
- **Approach:** Wrap order creation, voucher consumption, and batch deduction in **PostgreSQL transactions**, guarded by **Redis idempotency keys** and atomic stock reservation.
- **Trade-off:** Requires Redis availability for idempotency/locks, while keeping financial and stock state strictly consistent in PostgreSQL.

### Modular Monolith (Bounded Contexts)
- **Problem:** Early microservices add network latency, distributed transactions, and operational overhead without team scale to justify them.
- **Approach:** Split `src/contexts/` into clear bounded contexts (`catalog`, `sales`, `identity`, `engagement`, `shared`) with enforced import rules via `dependency-cruiser`.
- **Trade-off:** Single deployment unit, while preserving clean seams if any context later needs extraction.

### Dedicated Background Worker (Shared Image)
- **Problem:** Running emails, audit logs, and unpaid-order expiration jobs inside the HTTP process degrades API latency and complicates scaling.
- **Approach:** Offload async jobs to **BullMQ** and run `dist/worker.js` as a separate container built from the exact same multi-stage `Dockerfile` as `dist/server.js`.
- **Trade-off:** One extra process to monitor, with zero duplicate build pipelines.

---

## 3. Tech Stack & Module Boundaries

- **Core:** Node.js 22 · Express 5 · TypeScript (ESM)
- **Data & Async:** PostgreSQL 16 · Prisma (multi-file schema) · Redis 7 · BullMQ
- **Security & QA:** Zod · Helmet · JWT (access + refresh rotation) · Vitest · Oxlint · Knip

```text
src/contexts/     -> Bounded contexts: catalog, sales, identity, engagement, shared
src/middlewares/  -> Auth, idempotency, rate-limit, Zod validation, error handling
src/shared/       -> Prisma client, Redis, BullMQ queues, logger, helpers
src/server.ts     -> HTTP API entrypoint (-> dist/server.js)
src/worker.ts     -> Background worker entrypoint (-> dist/worker.js)
prisma/schema/    -> Multi-file Prisma schema & migrations
config/           -> Oxlint, dependency-cruiser, jscpd, knip, Vitest
```

---

## 4. Run & Verify

```bash
npm ci
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run dev
```

| Variable | Description |
| :--- | :--- |
| `PORT` | HTTP server port (dev: `3001`, Docker: `5000`) |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Access & refresh token signing secrets |
| `CORS_ORIGIN` / `FRONTEND_URL` | Allowed frontend origins and redirect base URL |

```bash
npm run test:unit         # Fast unit tests (no DB required)
npm run test:integration  # Integration tests (requires PostgreSQL)
npm run verify:ci         # Oxlint, dependency-cruiser, jscpd, typecheck, build
```

- **CI/CD (`.github/workflows/deploy.yml`):** Runs `npm ci` → `prisma generate` → `typecheck` → `build` on PR/push, and automatically deploys Docker containers + runs `prisma migrate deploy` + verifies `/api/health` on `main`.
