# GlowUp Cosmetics — Backend

Commerce backend for **GlowUp Cosmetics**.

---

## Scope

- **Catalog:** Products, categories, brands, suppliers, and batch inventory.
- **Sales:** Cart, online checkout, in-store POS, payments, shipping, and returns.
- **Engagement:** Flash sales, vouchers, and reviews.
- **Operations:** Authentication, users, roles, reports, audit logs, and store settings.

---

## Architecture

```mermaid
flowchart LR
  C["Client"] --> NG["Nginx"]
  NG --> API["Backend"]
  API --> PG["PostgreSQL"]
  API --> RD["Redis"]
```

---

## Local Setup

```bash
npm ci
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run dev
```

| Variable | Purpose |
| :--- | :--- |
| `PORT` | HTTP port (dev: `3001`, Docker: `5000`) |
| `DATABASE_URL` | PostgreSQL connection URL |
| `REDIS_URL` | Redis connection URL |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Access and refresh token secrets |
| `CORS_ORIGIN` / `FRONTEND_URL` | Allowed frontend origins and redirect URL |

---

## Verification

```bash
npm run typecheck         # TypeScript check
npm run test:unit         # Unit tests
npm run test:integration  # Integration tests (requires PostgreSQL)
npm run verify:ci         # Oxlint, dependency-cruiser, jscpd, typecheck, build
```

---

## Deployment

- **Docker:** Built from `Dockerfile` (`node dist/server.js`).
- **CI/CD:** `.github/workflows/deploy.yml` runs typecheck and build on PR/push, and deploys on `main`.

---

© 2026 Ngo Tan Thanh. All rights reserved.
