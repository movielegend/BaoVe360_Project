# MovieLegend HRM Backend

Backend API Phase 1 cho he thong quan ly nhan su Movie Legend. Project nay la project moi hoan toan, dung NestJS, TypeScript strict, Prisma ORM va PostgreSQL.

## Yeu Cau Moi Truong

- Node.js 22 tro len
- npm 10 tro len
- PostgreSQL 15/16, cai truc tiep tren Windows hoac dung Docker

## Cau Hinh PostgreSQL

Tao database development:

```bash
createdb movielegend_hrm
```

Neu dung Docker:

```bash
docker compose up -d postgres
```

## Cai Dat

```bash
npm install
```

Tao file `.env` tu `.env.example` va tu dien password PostgreSQL, JWT secret, admin seed:

```bash
cp .env.example .env
```

Bien quan trong:

```env
DATABASE_URL=postgresql://postgres:<password>@127.0.0.1:5432/movielegend_hrm?schema=public
JWT_ACCESS_SECRET=<random-secret>
JWT_REFRESH_SECRET=<random-secret>
SEED_ADMIN_PHONE=<admin-phone>
SEED_ADMIN_PASSWORD=<admin-password>
SEED_ADMIN_EMAIL=<admin-email>
```

Khong commit `.env`.

## Prisma

```bash
npx prisma format
npx prisma validate
npx prisma generate
npx prisma migrate dev --name init_phase_1
npx prisma db seed
```

Migration Phase 1 tao 19 bang va sequence `user_code_seq` de sinh `NV000001`, `NV000002` theo cach transaction-safe.

## Chay Local

```bash
npm run start:dev
```

API:

- Health: `GET http://127.0.0.1:3001/health`
- Swagger: `http://127.0.0.1:3001/api/docs`
- API prefix: `/api/v1`

## Test API Chinh

```bash
curl http://127.0.0.1:3001/health
```

Endpoints Phase 1:

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- `GET /api/v1/departments`
- `POST /api/v1/departments`
- `GET /api/v1/approvals/accounts`
- `POST /api/v1/approvals/accounts/:id/approve`
- `POST /api/v1/approvals/accounts/:id/reject`
- `POST /api/v1/admin/leader-assignments`
- `DELETE /api/v1/admin/leader-assignments/:id`
- `GET /api/v1/admin/users`

## Test Va Build

```bash
npm run build
npm run test
npm run test:e2e
```

## Docker

Chay PostgreSQL development:

```bash
docker compose up -d postgres
```

Build image backend:

```bash
docker build -t movielegend-hrm-backend .
```

Container production se chay:

```bash
npx prisma migrate deploy && node dist/main.js
```

## Deploy Render

1. Tao PostgreSQL tren Render.
2. Tao Web Service tu repository backend.
3. Cau hinh environment variables:
   - `NODE_ENV=production`
   - `PORT` de Render tu cap
   - `DATABASE_URL`
   - `JWT_ACCESS_SECRET`
   - `JWT_REFRESH_SECRET`
   - `JWT_ACCESS_EXPIRES_IN=15m`
   - `JWT_REFRESH_EXPIRES_IN=30d`
   - `CORS_ORIGINS=<expo-or-admin-origin>`
4. Build command:

```bash
npm ci && npx prisma generate && npm run build
```

5. Start command:

```bash
npx prisma migrate deploy && npm run start:prod
```

App listen `0.0.0.0` va lay port tu `process.env.PORT`, phu hop Render.

## Ghi Chu Phase 1

Da chuan bi:

- Auth register/login/refresh/logout/me
- PostgreSQL transaction cho dang ky va duyet
- Role/permission qua `user_roles` va `role_permissions`
- Leader scope theo department
- Approval request va approval history
- Refresh session co revoke
- StorageService abstraction cho file/anh
- Swagger Bearer Auth
- Health check query PostgreSQL that
