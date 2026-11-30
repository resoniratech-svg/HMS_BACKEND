# Spec compliance checklist

Every endpoint and rule in *Super Admin Portal – Backend Build Specification* mapped to the code that implements it. Paths are relative to `/api/v1/superadmin` unless noted. Endpoint rows are generated from the route files (line numbers as of 3 Oct 2026). Design decisions behind these rules are in [ASSUMPTIONS.md](ASSUMPTIONS.md).

## Endpoints

### Section 3.5

| Endpoint | Implemented in |
|---|---|
| `POST /auth/login` | `src/modules/auth/auth.routes.ts:21` |
| `POST /auth/refresh` | `src/modules/auth/auth.routes.ts:22` |
| `POST /auth/logout` | `src/modules/auth/auth.routes.ts:26` |
| `POST /auth/logout-all` | `src/modules/auth/auth.routes.ts:27` |
| `POST /auth/forgot-password` | `src/modules/auth/auth.routes.ts:23` |
| `POST /auth/change-password` | `src/modules/auth/auth.routes.ts:30` |
| `GET /auth/me` | `src/modules/auth/auth.routes.ts:31` |
| `PATCH /auth/me` | `src/modules/auth/auth.routes.ts:32` |

### Section 4

| Endpoint | Implemented in |
|---|---|
| `GET /dashboard` | `src/modules/dashboard/dashboard.routes.ts:7` |

### Section 5.5

| Endpoint | Implemented in |
|---|---|
| `GET /hospitals` | `src/modules/hospitals/hospitals.routes.ts:19` |
| `POST /hospitals` | `src/modules/hospitals/hospitals.routes.ts:20` |
| `GET /hospitals/:id` | `src/modules/hospitals/hospitals.routes.ts:22` |
| `PATCH /hospitals/:id` | `src/modules/hospitals/hospitals.routes.ts:23` |
| `POST /hospitals/:id/logo` | `src/modules/hospitals/hospitals.routes.ts:24` |
| `PATCH /hospitals/:id/plan` | `src/modules/hospitals/hospitals.routes.ts:25` |
| `PATCH /hospitals/:id/modules` | `src/modules/hospitals/hospitals.routes.ts:26` |
| `PATCH /hospitals/:id/status` | `src/modules/hospitals/hospitals.routes.ts:27` |
| `GET /hospitals/:id/admins` | `src/modules/hospitals/hospitals.routes.ts:29` |
| `POST /hospitals/:id/admins` | `src/modules/hospitals/hospitals.routes.ts:30` |
| `POST /hospitals/:id/admins/:userId/resend-login` | `src/modules/hospitals/hospitals.routes.ts:32` |
| `GET /hospitals/export` | `src/modules/hospitals/hospitals.routes.ts:16` |
| `GET /hospitals/check-subdomain` | `src/modules/hospitals/hospitals.routes.ts:17` |

### Section 6.4

| Endpoint | Implemented in |
|---|---|
| `GET /modules` | `src/modules/plans/plans.routes.ts:22` |
| `GET /plans` | `src/modules/plans/plans.routes.ts:12` |
| `POST /plans` | `src/modules/plans/plans.routes.ts:13` |
| `GET /plans/:id` | `src/modules/plans/plans.routes.ts:14` |
| `PATCH /plans/:id` | `src/modules/plans/plans.routes.ts:15` |
| `POST /plans/:id/duplicate` | `src/modules/plans/plans.routes.ts:16` |
| `PATCH /plans/:id/status` | `src/modules/plans/plans.routes.ts:17` |

### Section 7.5

| Endpoint | Implemented in |
|---|---|
| `GET /invoices` | `src/modules/billing/billing.routes.ts:16` |
| `POST /invoices` | `src/modules/billing/billing.routes.ts:17` |
| `POST /invoices/generate-renewals` | `src/modules/billing/billing.routes.ts:18` |
| `GET /invoices/:id` | `src/modules/billing/billing.routes.ts:20` |
| `PATCH /invoices/:id` | `src/modules/billing/billing.routes.ts:21` |
| `POST /invoices/:id/issue` | `src/modules/billing/billing.routes.ts:22` |
| `GET /invoices/:id/pdf` | `src/modules/billing/billing.routes.ts:23` |
| `POST /invoices/:id/email` | `src/modules/billing/billing.routes.ts:24` |
| `POST /invoices/:id/payment` | `src/modules/billing/billing.routes.ts:25` |
| `POST /invoices/:id/reminder` | `src/modules/billing/billing.routes.ts:26` |
| `POST /invoices/:id/cancel` | `src/modules/billing/billing.routes.ts:27` |
| `POST /payments/webhook` | `src/modules/billing/billing.routes.ts:30` |
| `GET /invoices/export` | `src/modules/billing/billing.routes.ts:19` |

### Section 8.3

| Endpoint | Implemented in |
|---|---|
| `GET /masters/:type` | `src/modules/masters/masters.routes.ts:14` |
| `POST /masters/:type` | `src/modules/masters/masters.routes.ts:15` |
| `PATCH /masters/:type/:id` | `src/modules/masters/masters.routes.ts:16` |
| `PATCH /masters/:type/:id/status` | `src/modules/masters/masters.routes.ts:17` |
| `GET /masters/:type/template` | `src/modules/masters/masters.routes.ts:18` |
| `POST /masters/:type/import` | `src/modules/masters/masters.routes.ts:19` |
| `POST /masters/:type/import/confirm` | `src/modules/masters/masters.routes.ts:20` |
| `GET /masters/:type/export` | `src/modules/masters/masters.routes.ts:21` |

### Section 9.4

| Endpoint | Implemented in |
|---|---|
| `GET /templates` | `src/modules/templates/templates.routes.ts:11` |
| `POST /templates` | `src/modules/templates/templates.routes.ts:12` |
| `GET /templates/:id` | `src/modules/templates/templates.routes.ts:13` |
| `PATCH /templates/:id` | `src/modules/templates/templates.routes.ts:14` |
| `POST /templates/:id/preview` | `src/modules/templates/templates.routes.ts:15` |
| `POST /templates/:id/test` | `src/modules/templates/templates.routes.ts:16` |
| `POST /templates/:id/duplicate` | `src/modules/templates/templates.routes.ts:17` |
| `PATCH /templates/:id/status` | `src/modules/templates/templates.routes.ts:18` |

### Section 10.4

| Endpoint | Implemented in |
|---|---|
| `GET /tickets` | `src/modules/support/support.routes.ts:13` |
| `POST /tickets` | `src/modules/support/support.routes.ts:14` |
| `GET /tickets/:id` | `src/modules/support/support.routes.ts:15` |
| `POST /tickets/:id/messages` | `src/modules/support/support.routes.ts:16` |
| `PATCH /tickets/:id` | `src/modules/support/support.routes.ts:17` |
| `POST /tickets/:id/access-request` | `src/modules/support/support.routes.ts:18` |
| `POST /tickets/:id/access-revoke` | `src/modules/support/support.routes.ts:19` |
| `GET /imports` | `src/modules/imports/imports.routes.ts:13` |
| `GET /imports/template/:type` | `src/modules/imports/imports.routes.ts:14` |
| `POST /imports` | `src/modules/imports/imports.routes.ts:15` |
| `POST /imports/:id/confirm` | `src/modules/imports/imports.routes.ts:16` |
| `GET /imports/:id/errors` | `src/modules/imports/imports.routes.ts:18` |
| `POST /api/v1/hospital/support-access/:ticketId/decision` (absolute path) | src/modules/support/support.routes.ts:35 |

### Section 11.3

| Endpoint | Implemented in |
|---|---|
| `GET /settings` | `src/modules/settings/settings.routes.ts:10` |
| `PUT /settings/:key` | `src/modules/settings/settings.routes.ts:12` |
| `POST /settings/smtp/test` | `src/modules/settings/settings.routes.ts:13` |
| `POST /settings/sms/test` | `src/modules/settings/settings.routes.ts:14` |
| `POST /settings/whatsapp/test` | `src/modules/settings/settings.routes.ts:15` |
| `POST /settings/payment_gateway/test` | `src/modules/settings/settings.routes.ts:16` |
| `POST /settings/abdm/test` | `src/modules/settings/settings.routes.ts:17` |

### Section 12

| Endpoint | Implemented in |
|---|---|
| `GET /users` | `src/modules/users/users.routes.ts:11` |
| `POST /users` | `src/modules/users/users.routes.ts:12` |
| `GET /users/:id` | `src/modules/users/users.routes.ts:13` |
| `PATCH /users/:id` | `src/modules/users/users.routes.ts:14` |
| `POST /users/:id/reset-password` | `src/modules/users/users.routes.ts:15` |
| `POST /users/:id/unlock` | `src/modules/users/users.routes.ts:16` |
| `PATCH /users/:id/status` | `src/modules/users/users.routes.ts:17` |
| `POST /users/:id/logout-all` | `src/modules/users/users.routes.ts:18` |

### Section 13

| Endpoint | Implemented in |
|---|---|
| `GET /audit-logs` | `src/modules/audit/audit.routes.ts:61` |
| `GET /audit-logs/:id` | `src/modules/audit/audit.routes.ts:97` |
| `GET /audit-logs/export` | `src/modules/audit/audit.routes.ts:77` |

**89 of 89 spec endpoints implemented.**

Endpoints beyond the spec list (each backs a button the spec describes):

- `GET /settings/:key` — src/modules/settings/settings.routes.ts:11
- `PATCH /hospitals/:id/admins/:userId/status` — `src/modules/hospitals/hospitals.routes.ts:31` ("Deactivate" on the Admin users tab, spec 5.3)
- `POST /settings/company/logo` — `src/modules/settings/settings.routes.ts` ("Logo" on the Company card, spec 11.2)
- `POST /imports/:id/cancel` — src/modules/imports/imports.routes.ts:17

## Rules and behaviour

| Spec | Rule | Implemented in | Tested in |
|---|---|---|---|
| 3.2 | Login by email or mobile; lockout after 5 failures for 15 min (from `security` settings) | `src/modules/auth/auth.service.ts:137` | `tests/auth/auth.flows.test.ts` |
| 3.2 | Temporary password sets `must_change_password`, audited `auth.temp_password_used` | `src/modules/auth/auth.service.ts:174` | `tests/auth/auth.flows.test.ts` |
| 3.3 | Forgot password: generic masked message, 10-char temp password, 30 min, `TEMP_PASSWORD` email to registered address, old password keeps working | `src/modules/auth/auth.service.ts:273`, `src/modules/auth/auth.service.ts:76` | `tests/auth/auth.flows.test.ts` |
| 3.3 / 3.4 | Change password: strength rules, not equal to last, clears temp password, revokes other sessions, `PASSWORD_CHANGED` email | `src/modules/auth/auth.service.ts:319` | `tests/auth/auth.flows.test.ts` |
| 3.4 | Refresh rotation; reuse of an old token revokes all sessions | `src/modules/auth/auth.service.ts:208` | `tests/auth/auth.flows.test.ts` |
| 3.5 | `PASSWORD_CHANGE_REQUIRED` on every endpoint except change-password, GET /me, logout | `src/middleware/authenticate.ts:50` | `tests/auth/auth.flows.test.ts` |
| 4 / 11.1 | Dashboard cards, 12-month series, three lists; SMTP warning | `src/modules/dashboard/dashboard.service.ts:137` | `tests/permissions/permissions.test.ts` |
| 5.2 / 15.2.2 | Hospital + first Admin in one transaction; welcome email after commit | `src/modules/hospitals/hospitals.service.ts:89`, `src/modules/hospitals/hospitals.service.ts:164` | `tests/hospitals/hospitals.test.ts` |
| 3.5 | `GET /auth/me` returns the profile plus the role's per-module permissions | `src/modules/auth/auth.controller.ts` | `tests/auth/auth.flows.test.ts` |
| 5.2 | Subscription start date required unless starting as trial; duplicate admin email/mobile → 409 | `src/modules/hospitals/hospitals.schemas.ts`, `src/modules/hospitals/hospitals.service.ts` | `tests/hospitals/hospitals.test.ts` |
| 5.3 | Detail shows usage vs limits and plan modules; "Reset to plan"; deactivate admin (never the last) | `src/modules/hospitals/hospitals.service.ts` | `tests/hospitals/hospitals.test.ts` |
| 15.2.3 | Enabled modules default to the plan's; a plan change brings the new plan's modules | `src/modules/hospitals/hospitals.service.ts:122` | `tests/hospitals/hospitals.test.ts` |
| 5.4 | Status transitions only as in the state diagram; reason for suspend/terminate; code to confirm terminate | `src/modules/hospitals/hospitals.service.ts:17`, `src/modules/hospitals/hospitals.service.ts:333` | `tests/hospitals/hospitals.test.ts` |
| 5.4 / 15.2.7 | Suspended / terminated hospital admins cannot log in | `src/modules/auth/auth.service.ts:63` | `tests/hospitals/hospitals.test.ts` |
| 11.1 / 15.2.1 | Hospitals and users blocked until SMTP is configured **and tested** | `src/utils/mailer.ts:128` | `tests/hospitals/hospitals.test.ts` |
| 7.2 | Server-side totals; CGST+SGST same state, IGST otherwise; spec defaults | `src/utils/gst.ts:29`, `src/modules/billing/billing.service.ts:33` | `tests/billing/billing.test.ts` |
| 7.3 / 15.2.6 | Payment equals total; reference required except cash; invoice paid; hospital reactivated; subscription extended; `PAYMENT_RECEIPT` | `src/modules/billing/billing.service.ts:244`, `src/modules/billing/billing.service.ts:271` | `tests/billing/billing.test.ts` |
| 7.4 / 15.2.5 | Paid invoices cannot be edited or cancelled | `src/modules/billing/billing.service.ts:155`, `src/modules/billing/billing.service.ts:332` | `tests/billing/billing.test.ts` |
| 7.5 / 15.4 | Webhook signature verified on the raw body before any change | `src/modules/billing/billing.service.ts:448` | `tests/billing/billing.test.ts` |
| 14.2 | Numbers from `counters` with `SELECT … FOR UPDATE` in the insert's own transaction; invoice prefix setting; IST financial year | `src/utils/numbering.ts` | `tests/numbering/numbering.test.ts` |
| 14.1 | Live schema matches the spec SQL column for column (types, lengths, defaults, CHECKs, indexes, FKs) | `prisma/migrations/20261001000000_init/migration.sql` | verified against the database |
| 6.3 | Plan modules must be catalogue keys incl. registration and billing; duplicate gives unique name/code | `src/modules/plans/plans.schemas.ts`, `src/modules/plans/plans.service.ts` | `tests/plans/plans.test.ts` |
| 7.1 | Renewal invoices for active/grace/trial hospitals, no duplicates; email only issued/overdue/paid | `src/modules/billing/billing.service.ts` | `tests/billing/billing.test.ts` |
| 8.2 | Import maps template headers; type filters; code conflicts 409; only known fields stored | `src/modules/masters/masters.service.ts` | `tests/masters/masters.test.ts` |
| 9.3 | Variables validated against body; HTML-escaped values; per-type rules; preview samples; test to own email | `src/modules/templates/templates.service.ts`, `src/utils/templateRenderer.ts` | `tests/templates/templates.test.ts` |
| 11 | Per-card validation; masked secrets kept; re-test after connection change; Razorpay/WhatsApp/ABDM tests; security card applied | `src/modules/settings/settings.schemas.ts`, `src/modules/settings/settings.service.ts`, `src/utils/platformSettings.ts` | `tests/settings/settings.rules.test.ts` |
| 12 | Locked status/filter; email edit; platform-only scope; deactivate signs out; reset like forgot | `src/modules/users/users.service.ts` | `tests/users/users.test.ts` |
| 15.6 | Seed is re-runnable without overwriting; spec field names; emails first super admin | `prisma/seed.ts` | `npm run test:db:setup` (run twice) |
| 8.2 / 15.2.9 | Masters: never hard-deleted (status only); import validate → confirm server-validated rows only | `src/modules/masters/masters.routes.ts`, `src/modules/masters/masters.controller.ts` | `tests/masters/masters.test.ts` |
| 9.2 / 15.2.9 | System templates cannot be deactivated; all 10 seeded | `src/modules/templates/templates.service.ts:79`, `prisma/seed.ts` | — |
| 10.1 | SLA by priority (72/24/8/2 h); `TICKET_UPDATE` on reply and status change; internal notes not emailed | `src/config/constants.ts:26`, `src/modules/support/support.service.ts` | `tests/support/support.test.ts` |
| 10.2 | Support access request → hospital decision → expiry/revoke, one active per ticket, noted on ticket | `src/modules/support/support.service.ts:229` | `tests/support/support.test.ts`, `tests/jobs/jobs.test.ts` |
| 10.3 | Data import: validate every row, error file, background batches, cancel | `src/modules/imports/imports.service.ts` | `tests/support/support.test.ts` |
| 11 / 15.4 | Secrets AES-256-GCM encrypted, never returned or logged | `src/utils/crypto.ts:53`, `src/modules/settings/settings.service.ts:25` | `tests/settings/settings.test.ts`, `tests/audit/audit.test.ts` |
| 12 / 15.2.8 | At least one active super_admin; no self-deactivation or own role change | `src/modules/users/users.service.ts:22`, `:110`, `:174` | — |
| 13 / 15.2.10 | `audit()` on every write and auth event; role/IP/agent filled; secrets redacted; read-only; CSV export | `src/utils/audit.ts:25`, `src/modules/audit/audit.routes.ts` | `tests/audit/audit.test.ts` |
| 15.1 | 8 jobs on the spec schedule (IST), idempotent, audited as `system`; manual runner | `src/jobs/index.ts:20`, `scripts/run-job.ts` | `tests/jobs/jobs.test.ts` |
| 15.3 | Permission matrix; middleware order authenticate → requirePasswordChanged → authorize → validate | `src/config/permissions.ts:18`, every `*.routes.ts` | `tests/permissions/permissions.test.ts` |
| 15.4 | bcrypt 12; temp passwords from `crypto.randomInt` | `src/utils/crypto.ts:5`, `:20` | — |
| 15.4 | Rate limits: login 10/15 min/IP + 5/15 min/account; forgot 3/h/IP + 3/h/account; API 300/min/user | `src/middleware/rateLimits.ts` | — (disabled under test) |
| 15.4 | helmet, CORS allow-list (`CORS_ORIGINS`), 1 MB JSON limit, uploads checked by MIME type **and** extension | `src/app.ts:35`, `src/app.ts:43`, `src/middleware/upload.ts:31` | — |
| 14.1 | Exactly 11 tables, CHECK constraints in SQL migration (29 CHECKs) | `prisma/schema.prisma`, `prisma/migrations/20261001000000_init/migration.sql` | — |
| 15.6 | Seed: first super_admin with printed temp password, settings, counters, 10 templates, 3 plans | `prisma/seed.ts` | `npm run test:db:setup` |
| 16 | Swagger at `/api/docs` | `src/app.ts`, `docs/openapi.yaml` | — |
| 16 | Separate test database | `tests/setup/env.ts`, `scripts/test-db-setup.js` | all suites |

## Owner additions beyond the spec

| Feature | Endpoints | Implemented in | Tested in |
|---|---|---|---|
| Hospital admin forgot-password needs super admin approval; temporary password emailed and shown once | `GET /password-requests`, `GET /password-requests/:id`, `POST /password-requests/:id/approve`, `POST /password-requests/:id/reject`; dashboard card and list | `src/modules/password-requests/`, `src/modules/auth/auth.service.ts` (forgot-password), `prisma/migrations/20261003000000_password_reset_requests` | `tests/password-requests/password-requests.test.ts` |

## Not implemented / outside this backend

- SMS "Send test" reports "not connected" until an SMS provider is chosen. WhatsApp (Meta Cloud API), Razorpay and ABDM tests call the real services.
- Data import hand-off: batches go to `deliverBatch()` in `src/modules/imports/imports.service.ts`; writing them into the hospital-side tables belongs to the hospital backend.
- Hospital-side limit enforcement (users, beds, branches) and admitted-patient clinical access are the hospital backend's job (spec 15.2 rules 4 and 7).
