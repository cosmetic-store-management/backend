# GlowUp Cosmetics — Commerce Backend

Production commerce API and background worker for **GlowUp Cosmetics**, handling catalog, FEFO batch inventory, online checkout, in-store POS, payments, shipping, and returns.

- **Production API:** https://glowup-api.chqv.tech/api
- **Healthcheck:** https://glowup-api.chqv.tech/api/health
- **Frontend Repository:** https://github.com/cosmetic-store-management/frontend

---

## 1. Architecture

```mermaid
flowchart LR
  FE["Frontend (Vercel)"] -->|HTTPS| CF["Cloudflare Tunnel"]
  CF --> API["Express 5 API"]
  API --> PG["PostgreSQL 16 (Prisma)"]
  API --> RD["Redis 7 (Cache / Idempotency / Queue)"]
  RD --> WK["Dedicated BullMQ Worker"]
  WK --> PG
```

---

## 2. Engineering Highlights

- **FEFO Batch Inventory:** Tracks stock by expiry batch (First Expired, First Out) with automated expiry alerts and stocktake adjustments tailored for cosmetics.
- **Transactional Checkout & Idempotency:** Prevents overselling and duplicate orders using PostgreSQL transactions, Redis idempotency keys, and atomic stock reservation.
- **Modular Monolith (Bounded Contexts):** Domain logic cleanly separated into `catalog`, `sales`, `identity`, `engagement`, and `shared` with enforced dependency boundaries (`dependency-cruiser`).
- **Dedicated Background Worker:** Decouples async workloads (emails, audit logs, unpaid order expiration) into a standalone BullMQ worker sharing the same Docker image.

---

## 3. Tech Stack & Project Structure

| Layer | Technology |
| :--- | :--- |
| Runtime & API | Node.js 22, Express 5, TypeScript (ESM) |
| Database & ORM | PostgreSQL 16, Prisma (multi-file schema) |
| Cache & Queue | Redis 7, ioredis, BullMQ |
| Validation & Security | Zod, Helmet, JWT (access + refresh rotation), bcryptjs, rate limiting |
| Testing & QA | Vitest, Supertest, Oxlint, Dependency Cruiser, Knip |

```text
backend/
├── .github/workflows/      # CI/CD pipeline (deploy.yml)
├── config/                 # Quality & test configs (oxlint, depcruise, jscpd, knip, vitest)
├── prisma/
│   ├── schema/             # Multi-file Prisma schema & migrations
│   └── seed.ts             # Sample seed script
├── src/
│   ├── bootstrap/          # Express app setup & graceful shutdown
│   ├── config/             # Environment config & health endpoint
│   ├── contexts/           # Bounded contexts: catalog, engagement, identity, sales, shared
│   ├── middlewares/        # Auth, rate-limit, idempotency, validation, error handler
│   ├── shared/             # Prisma, Redis, BullMQ queues, logger, helpers
│   ├── server.ts           # HTTP API entrypoint -> dist/server.js
│   └── worker.ts           # Worker entrypoint -> dist/worker.js
├── tests/                  # Unit & integration tests
├── Dockerfile              # Multi-stage build shared by API & Worker
├── package.json
└── tsconfig.json
```

---

## 4. Quick Start

```bash
npm ci
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run dev
```

### Core Environment Variables

See `.env.example` for the complete list:

| Variable | Purpose |
| :--- | :--- |
| `PORT` | HTTP server port (dev: `3001`, Docker: `5000`) |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Signing secrets for access & refresh tokens |
| `CORS_ORIGIN` / `FRONTEND_URL` | Allowed frontend origins and redirect base URL |

### Common Scripts

```bash
npm run typecheck         # TypeScript check
npm run test:unit         # Fast unit tests (no DB required)
npm run test:integration  # Integration tests (requires PostgreSQL)
npm run verify:ci         # Full check: oxlint, depcruise, jscpd, typecheck, build
npm run build             # Compile src/ -> dist/
```

---

## 5. Deployment & CI/CD

- **Docker:** Single multi-stage image runs both API (`node dist/server.js`) and Worker (`node dist/worker.js`).
- **GitHub Actions (`.github/workflows/deploy.yml`):**
  - **CI (PR & `main`):** `npm ci` → `prisma generate` → `typecheck` → `build`.
  - **CD (`main`):** Automated SSH deploy, Docker Compose rebuild, `prisma migrate deploy`, and `/api/health` verification.
