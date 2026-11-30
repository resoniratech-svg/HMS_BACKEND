# HMS Super Admin Portal — Backend

Node.js + TypeScript + PostgreSQL backend for the HMS SaaS platform's Super Admin control centre.

---

## Tech Stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 20 LTS (v24 tested) |
| Framework | Express 4 + TypeScript (strict) |
| Database | PostgreSQL 16 |
| ORM | Prisma |
| Validation | Zod |
| Auth | bcrypt (cost 12), JWT access + httpOnly refresh cookie |
| Email | Nodemailer (platform's own SMTP) |
| Files | Multer → `uploads/` |
| Excel | exceljs |
| PDF | pdfkit |
| Scheduler | node-cron |
| Logging | pino |
| API Docs | Swagger UI at `/api/docs` |
| Tests | Jest + Supertest |

---

## Prerequisites

- Node.js ≥ 20
- PostgreSQL 16 running locally **or** Docker
- npm ≥ 9

---

## Quick Start

### 1. Start PostgreSQL

```bash
docker compose up -d postgres
```

Or point `DATABASE_URL` in `.env` to your own instance.

### 2. Install dependencies

```bash
# Production deps
npm install express prisma @prisma/client zod bcrypt jsonwebtoken cookie-parser \
  nodemailer multer exceljs pdfkit node-cron pino pino-http helmet cors \
  express-rate-limit swagger-ui-express yamljs uuid crypto-js

# Dev deps
npm install --save-dev typescript ts-node ts-node-dev @types/node @types/express \
  @types/bcrypt @types/jsonwebtoken @types/cookie-parser @types/nodemailer \
  @types/multer @types/cors @types/uuid pino-pretty eslint \
  @typescript-eslint/eslint-plugin @typescript-eslint/parser prettier jest \
  @types/jest supertest @types/supertest ts-jest dotenv
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env with your values — especially:
#   DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, SETTINGS_ENCRYPTION_KEY
```

> **SETTINGS_ENCRYPTION_KEY** must be a 32-byte value, base64-encoded.
> Generate one: `node -e "require('crypto').randomBytes(32).toString('base64') |> console.log"`

### 4. Run migrations and generate Prisma client

```bash
npm run db:generate
npm run db:migrate       # creates the schema
```

### 5. Seed the database

```bash
# Set SEED_SUPERADMIN_EMAIL in .env first
npm run db:seed
```

The seed creates:
- 10 platform settings rows (smtp, billing, security, etc.)
- 10 system email templates
- 3 sample plans (Basic, Standard, Premium)
- First super_admin user — **temp password printed to console**

### 6. Start development server

```bash
npm run dev
```

Server starts at `http://localhost:3000`  
Swagger UI: `http://localhost:3000/api/docs`

---

## First-Time Setup Order

```
1. Login → Settings → SMTP (configure + test)
2. Settings → Company details
3. Templates (review/edit system templates)
4. Settings → Billing rules
5. Plans → create your plan(s)
6. Hospitals → create first hospital
```

> **Hospital creation requires SMTP to be configured and tested.**  
> The system emails the admin's temporary password immediately after creation.

---

## API Endpoints

Base URL: `/api/v1/superadmin`

### Authentication
| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/login` | Login with email/mobile + password |
| POST | `/auth/refresh` | Refresh access token (httpOnly cookie) |
| POST | `/auth/logout` | Revoke current session |
| POST | `/auth/logout-all` | Revoke all sessions |
| POST | `/auth/forgot-password` | Send temporary password by email |
| POST | `/auth/change-password` | Change password |
| GET | `/auth/me` | Get current user profile |
| PATCH | `/auth/me` | Update name/mobile |

### Dashboard
| Method | Path | Description |
|--------|------|-------------|
| GET | `/dashboard` | Cards, charts, renewal/overdue lists |

### Hospitals
| Method | Path | Description |
|--------|------|-------------|
| GET | `/hospitals` | List (paginated, searchable) |
| POST | `/hospitals` | Create hospital + first admin (transactional) |
| GET | `/hospitals/export` | Excel export |
| GET | `/hospitals/check-subdomain` | Availability check |
| GET | `/hospitals/:id` | Detail |
| PATCH | `/hospitals/:id` | Update profile |
| POST | `/hospitals/:id/logo` | Upload logo |
| PATCH | `/hospitals/:id/plan` | Change plan |
| PATCH | `/hospitals/:id/modules` | Update enabled modules |
| PATCH | `/hospitals/:id/status` | Suspend / terminate / reactivate |
| GET | `/hospitals/:id/admins` | List admin users |
| POST | `/hospitals/:id/admins` | Add admin user |
| POST | `/hospitals/:id/admins/:userId/resend-login` | Resend login email |

### Plans & Modules
| Method | Path | Description |
|--------|------|-------------|
| GET | `/modules` | Module catalogue (16 modules) |
| GET | `/plans` | List plans |
| POST | `/plans` | Create plan |
| GET | `/plans/:id` | Plan detail |
| PATCH | `/plans/:id` | Update plan |
| POST | `/plans/:id/duplicate` | Duplicate plan |
| PATCH | `/plans/:id/status` | Activate / deactivate |

### Subscription Billing
| Method | Path | Description |
|--------|------|-------------|
| GET | `/invoices` | List invoices |
| POST | `/invoices` | Create invoice |
| POST | `/invoices/generate-renewals` | Auto-generate renewal drafts |
| GET | `/invoices/export` | Excel export |
| GET | `/invoices/:id` | Invoice detail |
| PATCH | `/invoices/:id` | Edit draft invoice |
| POST | `/invoices/:id/issue` | Issue invoice (emails PDF) |
| GET | `/invoices/:id/pdf` | Download PDF |
| POST | `/invoices/:id/email` | Re-email invoice |
| POST | `/invoices/:id/payment` | Record payment |
| POST | `/invoices/:id/reminder` | Send payment reminder |
| POST | `/invoices/:id/cancel` | Cancel invoice |
| POST | `/payments/webhook` | Razorpay webhook (no auth) |

### Global Masters
| Method | Path | Description |
|--------|------|-------------|
| GET | `/masters/:type` | List items (type: diagnosis, drug, lab_test, radiology, speciality, department) |
| POST | `/masters/:type` | Create item |
| PATCH | `/masters/:type/:id` | Update item |
| PATCH | `/masters/:type/:id/status` | Activate/deactivate |
| GET | `/masters/:type/template` | Download Excel template |
| POST | `/masters/:type/import` | Upload + validate Excel |
| POST | `/masters/:type/import/confirm` | Apply validated import |
| GET | `/masters/:type/export` | Excel export |

### Templates
| Method | Path | Description |
|--------|------|-------------|
| GET | `/templates` | List templates |
| POST | `/templates` | Create template |
| GET | `/templates/:id` | Template detail |
| PATCH | `/templates/:id` | Update (system templates protected) |
| POST | `/templates/:id/preview` | Preview with sample variables |
| POST | `/templates/:id/test` | Send test email |
| POST | `/templates/:id/duplicate` | Duplicate |
| PATCH | `/templates/:id/status` | Activate/deactivate |

### Support
| Method | Path | Description |
|--------|------|-------------|
| GET | `/tickets` | List tickets (SLA tracking) |
| POST | `/tickets` | Create ticket |
| GET | `/tickets/:id` | Ticket detail + conversation |
| PATCH | `/tickets/:id` | Assign / update status/priority |
| POST | `/tickets/:id/messages` | Add reply or internal note |
| POST | `/tickets/:id/access-request` | Request support access |
| POST | `/tickets/:id/access-revoke` | Revoke support access |
| GET | `/imports` | List data imports |
| GET | `/imports/template/:type` | Download import template |
| POST | `/imports` | Upload + validate Excel |
| POST | `/imports/:id/confirm` | Confirm import (runs in the background, in batches) |
| POST | `/imports/:id/cancel` | Cancel an import that has not started |
| GET | `/imports/:id/errors` | Download error report |

### Settings & Integrations
| Method | Path | Description |
|--------|------|-------------|
| GET | `/settings` | All settings (secrets masked) |
| GET | `/settings/:key` | One group |
| PUT | `/settings/:key` | Save (secrets auto-encrypted AES-256-GCM) |
| POST | `/settings/smtp/test` | Test SMTP + send test email |
| POST | `/settings/sms/test` | Test SMS gateway |
| POST | `/settings/whatsapp/test` | Test WhatsApp |
| POST | `/settings/payment_gateway/test` | Test payment gateway |
| POST | `/settings/abdm/test` | Test ABDM |

### Platform Users
| Method | Path | Description |
|--------|------|-------------|
| GET | `/users` | List platform staff |
| POST | `/users` | Create user (emails temp password) |
| GET | `/users/:id` | User detail |
| PATCH | `/users/:id` | Update user |
| POST | `/users/:id/reset-password` | Send new temp password |
| POST | `/users/:id/unlock` | Unlock locked account |
| PATCH | `/users/:id/status` | Activate / deactivate |
| POST | `/users/:id/logout-all` | Terminate all sessions |

### Audit Log
| Method | Path | Description |
|--------|------|-------------|
| GET | `/audit-logs` | List logs (user, action, module, hospital, IP, date range — default last 7 days) |
| GET | `/audit-logs/export` | Export CSV (same filters) |
| GET | `/audit-logs/:id` | Single log entry with old and new values |

### Password Requests (super admin only)
Hospital admins' forgot-password requests wait here for approval (owner's addition; see `docs/ASSUMPTIONS.md` §1a).

| Method | Path | Description |
|--------|------|-------------|
| GET | `/password-requests` | List (filter by status, hospital, search) |
| GET | `/password-requests/:id` | Detail |
| POST | `/password-requests/:id/approve` | Generate a temporary password, email it, return it once |
| POST | `/password-requests/:id/reject` | Reject with a reason (admin is emailed) |

### Hospital-side endpoint
Used by the hospital Admin portal (base `/api/v1/hospital`, `hospital_admin` only):

| Method | Path | Description |
|--------|------|-------------|
| POST | `/support-access/:ticketId/decision` | Approve or reject a support access request (`{ decision: 'approve' \| 'reject' }`) |

---

## Platform Roles

| Role | Permissions |
|------|-------------|
| `super_admin` | Full access to everything |
| `support_engineer` | Dashboard (view), Hospitals (view), Support (full), Masters (view), Templates (view) |
| `platform_finance` | Dashboard (view), Hospitals (view), Plans (view), Billing (full) |

---

## Background Jobs

One file per job in `src/jobs/`, scheduled with node-cron in IST. Every job is safe to run twice and writes audit rows with role `system`.

| Job | Schedule (IST) | What it does |
|-----|----------------|--------------|
| `invoice-overdue` | Daily 01:00 | `issued` invoices past their due date → `overdue` |
| `hospital-status` | Daily 01:15 | Ended trial without a paid invoice → `suspended`; overdue invoice → `grace`; grace longer than `billing.grace_days` → `suspended` (emails `HOSPITAL_SUSPENDED`) |
| `payment-reminders` | Daily 09:00 | `PAYMENT_REMINDER` on the configured days before/after the due date |
| `trial-ending` | Daily 09:00 | `TRIAL_ENDING` 7, 3 and 1 days before the trial ends |
| `support-access-expiry` | Every 15 min | Approved support access past its window → `expired`, noted on the ticket |
| `ticket-sla` | Every 15 min | Flags tickets past their SLA (note on the ticket) and emails the assignee and super admins |
| `temp-password-cleanup` | Every 15 min | Clears expired temporary passwords |
| `session-cleanup` | Daily 02:00 | Deletes refresh tokens that expired more than 30 days ago |

Run a job by hand (needs server access and `.env`):

```bash
npm run job -- invoice-overdue
npm run job -- all
```

---

## Security

- Passwords hashed with bcrypt (cost 12)
- JWT access tokens: 15-minute lifetime
- Refresh tokens: 64-byte random, SHA-256 hashed in DB, httpOnly Secure SameSite=Strict cookie
- Refresh token rotation on every use; reuse detection revokes ALL sessions
- Platform settings secrets encrypted with AES-256-GCM; never returned in plaintext
- Lockout: 5 failed logins → 15-minute lock
- Anti-enumeration: login and forgot-password return generic errors
- Rate limits: login (10/15 min per IP, 5/15 min per account), forgot-password (3/hr per IP and per account), API (300/min per user)
- Helmet security headers + CORS

---

## Database Schema

12 tables (the spec's 11 plus `password_reset_requests`):

| Table | Purpose |
|-------|---------|
| `users` | Platform staff + hospital admins (single table) |
| `refresh_tokens` | Hashed refresh tokens with rotation tracking |
| `plans` | Subscription plans |
| `hospitals` | Hospital accounts |
| `invoices` | Billing invoices |
| `master_items` | Global masters (diagnosis, drug, lab, radiology, etc.) |
| `templates` | Email/SMS/print templates |
| `support_tickets` | Support tickets with JSONB conversation thread |
| `data_imports` | Data import jobs |
| `platform_settings` | JSONB key-value settings store |
| `audit_logs` | Immutable audit trail (bigserial PK) |
| `password_reset_requests` | Hospital admin forgot-password requests awaiting super admin approval |

---

## Postman

`docs/postman/HMS-SuperAdmin.postman_collection.json` holds every endpoint and rule as a runnable test case, with sample upload files in `docs/postman/files/`; `docs/postman/TEST-CASES.md` lists each case's URL, headers and body. For a full run set `DISABLE_RATE_LIMITS=true` in `.env` (development only) and restart.

## Tests

Tests run against the database named by `TEST_DATABASE_URL`. This project currently points it at the main database `hms_platform_db` with `ALLOW_TESTS_ON_MAIN_DB=true` (without that flag the tests refuse to run on the main database). Emails are mocked, every test removes the records it creates, settings it changes are restored, renewal drafts it generates are deleted, and after the run the number counters are reset to the highest numbers in use, so real invoice/hospital/ticket numbering has no gaps. Note: the background-job tests run the jobs over the whole database, so real hospitals and invoices are processed exactly as the nightly jobs would.

```bash
npm run test:db:setup   # once: creates, migrates and seeds the test database
npm test
```

Covered: auth (login, lockout, forgot password, temporary password, forced change, refresh rotation and reuse, logout), hospital create transaction and rollback, status transitions, invoice GST split and payment, payment webhook signature, permissions per role, settings encryption, audit rows and CSV export, background jobs, support tickets and access, data and masters imports.

---

## Scripts

```bash
npm run dev           # Start dev server with hot reload
npm run build         # Compile TypeScript → dist/
npm run start         # Run compiled production build
npm run db:generate   # Generate Prisma client
npm run db:migrate    # Run migrations
npm run db:seed       # Seed database
npm run db:studio     # Open Prisma Studio
npm run test:db:setup # Create + migrate + seed the test database (TEST_DATABASE_URL)
npm test              # Run Jest tests against the test database
npm run test:coverage # Tests with coverage report
npm run job -- <name> # Run a background job by hand (or `all`)
npm run lint          # ESLint
npm run format        # Prettier
```

---

## Environment Variables

See [`.env.example`](.env.example) for the full list with descriptions.

Key variables:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | ≥ 32 char secret for access tokens |
| `JWT_REFRESH_SECRET` | ≥ 32 char secret (for future use) |
| `SETTINGS_ENCRYPTION_KEY` | 32-byte base64 key for AES-256-GCM |
| `SEED_SUPERADMIN_EMAIL` | Email of the first super_admin |
| `PORTAL_BASE_DOMAIN` | Domain for hospital portals (e.g. `yourhms.com`) |

---

## Project Structure

```
src/
├── app.ts                  # Express app (middleware + routes)
├── server.ts               # Entry point (listen, jobs, graceful shutdown)
├── config/
│   ├── env.ts              # Zod env validation
│   ├── constants.ts        # MODULE_CATALOGUE, enums, SLA_HOURS, etc.
│   └── permissions.ts      # Role permission matrix + canAccess()
├── db/
│   └── prisma.ts           # Prisma client singleton
├── middleware/
│   ├── authenticate.ts     # JWT Bearer token verification
│   ├── authorize.ts        # Role-module-action permission guard
│   ├── validate.ts         # Zod body/query validation
│   ├── rateLimits.ts       # express-rate-limit configs
│   ├── upload.ts           # Multer configs (logo, excel, tickets)
│   └── errorHandler.ts     # Global error handler + 404
├── utils/
│   ├── audit.ts            # audit() helper → audit_logs
│   ├── crypto.ts           # bcrypt, JWT helpers, AES-256-GCM, temp passwords
│   ├── excel.ts            # exceljs build/parse helpers
│   ├── gst.ts              # GST calculation (CGST+SGST vs IGST)
│   ├── logger.ts           # pino logger with secret redaction
│   ├── mailer.ts           # Nodemailer with DB-stored SMTP config
│   ├── numbering.ts        # Sequential codes (HSP/INV/TKT/IMP) via FOR UPDATE
│   ├── pagination.ts       # parsePagination, paginatedResponse
│   ├── pdf.ts              # pdfkit invoice PDF generator
│   └── templateRenderer.ts # {{variable}} template renderer
├── modules/
│   ├── auth/               # Login, refresh, forgot password, change password
│   ├── dashboard/          # Summary cards + charts
│   ├── hospitals/          # Hospital CRUD + admin management
│   ├── plans/              # Plan CRUD + module catalogue
│   ├── billing/            # Invoices, payments, renewals, webhook
│   ├── masters/            # Global master data (6 types)
│   ├── templates/          # Email/SMS/print templates
│   ├── support/            # Tickets, data imports
│   ├── settings/           # Platform settings + integration tests
│   ├── users/              # Platform staff management
│   └── audit/              # Audit log viewer
└── jobs/
    └── index.ts            # 5 node-cron background jobs
prisma/
├── schema.prisma           # 11 Prisma models
├── migrations/             # SQL migrations
└── seed.ts                 # Seed data
docs/
└── openapi.yaml            # Full OpenAPI 3.0 spec (Swagger)
tests/
└── auth/
    └── auth.test.ts        # Auth integration tests
```
# HMS_BACKEND
