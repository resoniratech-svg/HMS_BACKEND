# Gap Analysis: Hospital Admin Portal Backend

## 1. Executive Summary

This document presents a comprehensive gap analysis between the existing **Super Admin Backend** (Node.js 20, Express, TypeScript, PostgreSQL 16, Prisma ORM) and the requirements for the **Hospital Admin Portal Backend** (Multi-tenant SaaS Hospital Management System – hospital side).

The Hospital Admin Portal is designed to operate within the **same codebase** and the **same database** as the Super Admin backend, structured as a dedicated application area under `src/modules/hospital/`. It reuses the proven authentication engine, session handling, audit logging, email transport, file storage, PDF generation, Excel import/export, rate limiting, and error handling from the Super Admin platform, while introducing tenant isolation (Row-Level Security), branch scoping, granular role-based access control, statutory clinical safeguards, price versioning, and unified operational workflows.

---

## 2. Existing Architecture & Reusable Components

The existing Super Admin backend provides robust, production-grade infrastructure that will be leveraged directly:

| Component | Existing Implementation | Reusability for Hospital Admin Portal |
|---|---|---|
| **Runtime & Framework** | Node.js 20 LTS, Express 4/5, TypeScript strict | 100% shared. |
| **ORM & Database** | PostgreSQL 16, Prisma ORM 5.22, migrations in `prisma/migrations` | Same schema and migrations directory. |
| **Authentication & Tokens** | Bcrypt (cost 12), JWT access tokens (15-min TTL), rotating refresh tokens stored in `refresh_tokens` table | Reused. Access token payload extended with `{ sub, hospitalId, role, roleId, branchId }`. |
| **Audit Logging** | Centralized `audit()` in `src/utils/audit.ts` writing to `audit_logs` with redaction of secrets | Reused directly. Hospital-scoped audit queries will read from `audit_logs` where `hospital_id = current_hospital`. |
| **Email Transport** | Nodemailer with platform SMTP settings (`src/utils/mailer.ts`), templated HTML rendering (`src/utils/templateRenderer.ts`) | Reused directly for welcome emails, temporary passwords, alerts, and report delivery. |
| **File Storage** | Multer memory storage (`src/middleware/upload.ts`), local disk in dev, S3-compatible structure | Reused. Files will be organized under `uploads/hospitals/:hospitalId/:module/`. |
| **Excel Import / Export** | `exceljs` utility in `src/utils/excel.ts` with buffer parsing and styled sheet generation | Reused for importing/exporting staff, locations, departments, price lists, items, and compliance records. |
| **PDF Generation** | `pdfkit` in `src/utils/pdf.ts` (invoice and document rendering) | Reused for print templates, reports, certificate generation, and inspection reports. |
| **Scheduled Jobs** | `node-cron` runner in `src/jobs/index.ts` with Asia/Kolkata timezone | Hospital-specific scheduled jobs will be added under `src/jobs/hospital/` and registered with the runner. |
| **Security & Middleware** | `helmet`, `cors`, `express-rate-limit`, Zod validation middleware (`validate.ts`), UUID param validation (`uuidParams.ts`) | Reused across all Hospital Admin routes. |
| **API Documentation** | OpenAPI 3.0 specification (`docs/openapi.yaml`) served via Swagger UI at `/api/docs` | Extended with a dedicated `Hospital Admin` tag and schema definitions. |
| **Entitlement Service** | Package validation rules in `src/utils/packageEntitlements.ts` | Reused in-process to enforce plan limits on users, role caps, beds, branches, modules, and features. |
| **Role Templates** | 13 system role templates and sub-roles defined in `src/config/roleTemplates.ts` | Reused to seed and initialize tenant-specific `roles` records. |

---

## 3. Detailed Gap Analysis by Domain

### 3.1 Multi-Tenancy & Tenant Isolation

* **Existing State:**
  * Multi-tenancy exists at the data model level for hospital-scoped tables (`users`, `invoices`, `support_tickets`, `data_imports`), but queries in the Super Admin backend rely exclusively on application-level filtering (`where: { hospitalId }`).
  * PostgreSQL Row-Level Security (RLS) is not currently enabled.
* **Requirements:**
  * Every new table must have `hospital_id uuid NOT NULL REFERENCES hospitals(id)`.
  * Enable PostgreSQL Row-Level Security (RLS) on all 16 new tables:
    ```sql
    ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;
    ALTER TABLE <table_name> FORCE ROW LEVEL SECURITY;
    CREATE POLICY <table_name>_tenant_isolation ON <table_name>
      USING (hospital_id = current_setting('app.hospital_id', true)::uuid);
    ```
  * Request middleware must set `app.hospital_id` and `app.user_id` on the database session before executing tenant queries.
  * Application-level filtering (`where: { hospitalId }`) must still be enforced as defense-in-depth.
  * Support engineers from the platform must only access hospital data if a support access request has been explicitly approved by the Hospital Admin and is currently active.
* **Gaps to Implement:**
  1. Create `tenantContext` middleware in `src/modules/hospital/common/tenantContext.ts` to extract `hospitalId` from JWT, verify hospital status, and attach DB session variables.
  2. Implement Prisma extension / transaction helper that executes `SET LOCAL app.hospital_id = '<id>'` for tenant operations.
  3. Create migration adding RLS policies and `FORCE ROW LEVEL SECURITY` to all 16 new tables.

---

### 3.2 Authentication & User Profiles

* **Existing State:**
  * Super Admin auth routes are mounted at `/api/v1/superadmin/auth`.
  * Only `super_admin`, `support_engineer`, `platform_finance`, and `hospital_admin` roles exist.
  * Hospital admins are forced through an approval workflow for password resets (stored in `password_reset_requests`).
* **Requirements:**
  * Hospital staff auth routes mounted at `/api/v1/hospital/auth`:
    * `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`, `POST /auth/forgot-password`, `POST /auth/change-password`, `GET /auth/me`, `PATCH /auth/me`.
  * All hospital staff live in the existing `users` table (`hospital_id NOT NULL`).
  * Access token payload must include `{ sub, hospitalId, role, roleId, branchId }`.
  * Hospital status checks:
    * `terminated` $\rightarrow$ refuse all requests with `403 HOSPITAL_TERMINATED`.
    * `suspended` $\rightarrow$ refuse non-clinical requests with `403 HOSPITAL_SUSPENDED` (Subscription & Support and Auth endpoints remain accessible).
  * Staff forgot-password generates a temporary password (valid 30 minutes) sent via platform SMTP; forces password change upon next login.
* **Gaps to Implement:**
  1. Implement `src/modules/hospital/auth/auth.controller.ts`, `auth.service.ts`, `auth.routes.ts`, `auth.schemas.ts`.
  2. Update JWT generation to issue token payload containing `{ sub, hospitalId, role, roleId, branchId }`.
  3. Add `requireHospitalActive` middleware checking hospital status against allowed routes.

---

### 3.3 Permissions, Branch Scoping & Entitlements

* **Existing State:**
  * Platform permissions are hardcoded in `src/config/permissions.ts` based on static roles.
  * Hospital users currently have no fine-grained module permissions in the platform.
* **Requirements:**
  * Effective user permissions are dynamic:
    $$\text{Effective Permissions} = (\text{roles.permissions} \cup \text{users.extra\_access}) \cap \text{hospitals.enabled\_modules}$$
  * Permitted actions: `view`, `create`, `edit`, `approve`, `delete`, `export`, `print`.
  * Route middleware chain:
    `authenticate` $\rightarrow$ `tenantContext` $\rightarrow$ `requirePasswordChanged` $\rightarrow$ `requireHospitalActive` $\rightarrow$ `authorize(moduleKey, action)` $\rightarrow$ `branchScope` $\rightarrow$ `validate(zod)` $\rightarrow$ `controller`.
  * Branch scope: If user is `branch_admin` or has a `branch_id` set, automatically restrict query results to `branch_id = user.branchId`.
  * Statutory Clinical Writing Guard:
    * Granting clinical writing permissions (`create`, `edit`, `approve` on clinical modules) requires a verified statutory council registration number and a future expiration date in `users.profile.clinical`.
  * Lockout Prevention:
    * The last active `hospital_admin` cannot be deactivated.
    * The `hospital_admin` role cannot be stripped of `users`, `access`, or `audit` permissions.
  * In-process package entitlement checks:
    * Before creating users, changing roles, assigning modules, enabling features, or adding beds/branches, call the platform entitlement service directly (in-process). If exceeded, return `409 PACKAGE_LIMIT` with `{ limit, used, upgradeHint }`.
* **Gaps to Implement:**
  1. Build `hospitalAuthorize(moduleKey, action)` middleware evaluating effective permissions against role, extra access, and hospital package.
  2. Build `branchScope` middleware enforcing branch boundaries on requests and queries.
  3. Build in-process entitlement helper in `src/modules/hospital/common/entitlementClient.ts`.
  4. Build clinical credential validator in `src/modules/hospital/common/clinicalGuard.ts`.

---

### 3.4 Database Schema Changes & New Tables

* **Existing State:**
  * 12 tables in PostgreSQL: `plans`, `hospitals`, `users`, `refresh_tokens`, `invoices`, `master_items`, `templates`, `support_tickets`, `data_imports`, `platform_settings`, `audit_logs`, `password_reset_requests`.
* **Requirements:**
  * **T3.1 Alter existing tables:**
    * `users`: Alter role CHECK constraint to allow hospital role codes; add `role_id`, `sub_role`, `branch_id`, `department_id`, `employee_code`, `profile` (JSONB), `extra_access` (JSONB), `login_channels` (text[]), `exit_date` (date). Add indexes `(hospital_id, role)` and `(hospital_id, branch_id)`.
    * `templates`: Add `hospital_id uuid NULL REFERENCES hospitals(id)`; replace unique constraint on `code` with `UNIQUE(code, hospital_id)` (using COALESCE or partial index).
    * `master_items`: Add `hospital_id uuid NULL REFERENCES hospitals(id)`; replace unique constraint on `(master_type, code)` with `UNIQUE(master_type, code, hospital_id)`.
  * **T3.2 Exactly 16 new tables:**
    1. `locations` (hierarchy: branch $\rightarrow$ building $\rightarrow$ floor $\rightarrow$ ward $\rightarrow$ room $\rightarrow$ bed, plus counter, store, ot, queue_screen)
    2. `departments`
    3. `hospital_settings` (versioned JSON by section, with locked counters for numbering)
    4. `roles` (hospital-level copies of role templates and custom roles)
    5. `parties` (corporates, insurers, TPAs, schemes, suppliers)
    6. `price_items` (versioned pricing catalog with effective dates)
    7. `rules` (discount limits, doctor payouts, commissions, targets, etc.)
    8. `approvals` (unified inbox for all multi-department approvals)
    9. `coupons` (issued referral and promotional coupons)
    10. `compliance_records` (inspections and statutory licenses)
    11. `tasks` (housekeeping, MRD deficiencies, inspection actions)
    12. `mrd_entries` (medical records, registers, certificates, file audits)
    13. `items` (central store items and drug master)
    14. `stock_documents` (requisitions, POs, GRNs, issues, transfers, adjustments)
    15. `stock_movements` (stock transaction ledger)
    16. `notifications` (in-app user notifications)
    * Plus SQL View: `stock_balances`.
* **Gaps to Implement:**
  1. Author Prisma schema updates in `prisma/schema.prisma` reflecting all 16 new tables and existing table modifications.
  2. Create migration script with SQL CHECK constraints, RLS policies, indexes, and initial data backfill.

---

### 3.5 Hospital Modules & Service Interfaces

The Hospital Admin portal comprises 15 sidebar modules plus Auth and Top Bar features:

| Module | Core Functional Scope | Unconnected Domain Handling |
|---|---|---|
| **1. Dashboard** | Aggregated occupancy, revenue, cash collections, pending approvals, overdue compliance, expiring licenses, stock alerts. Onboarding wizard checklist. | Clinical metrics, billing transactions, and live OPD/IPD queues return structured zero/empty aggregates with `notConnected: true`. |
| **2. Hospital Setup** | Profile & branches, departments, ward/room/bed hierarchy, shifts, escalation chains, clinical rules, billing rules, cash ledger rules, pharmacy rules, numbering formats, print templates, notifications, live tracking, OPD counters. | Numbering uses `SELECT ... FOR UPDATE` on `hospital_settings` section `counters`. Bed transitions use a strict state machine. |
| **3. Users & Roles** | Full staff management, clinical credential tracking, doctor OPD schedules, cashier counter assignments, bulk Excel import/export, package limits enforcement. | Deactivating doctors with admitted patients or cashiers with unclosed ledgers requires handover checks. |
| **4. Module Access** | Matrix grid (modules in package $\times$ roles), custom role creation, per-user extra access, template reset, permission preview. | Validates package entitlement and clinical writing registration rules. |
| **5. Charges & Price Lists** | Consultation fees, OPD procedures, bed/IPD charges, surgery/OT fees, packages, lab/radiology tariffs, corporate/insurance payer tariffs, doctor payout rules, referral commissions. | Prices are versioned with `effective_from` and `effective_to`. Adding a new version automatically closes the prior version in the same transaction. |
| **6. Doctor Targets** | Monthly revenue and volume targets per doctor, revenue attribution rules, target progress tracking. | Revenue attribution connects to billing via service interface (returns `notConnected: true` until billing portal is active). |
| **7. Approvals** | Unified approval inbox for discounts, refunds, bill cancellations, credit discharges, write-offs, POs, stock adjustments, cash differences. | Dual-control check: requester cannot approve own request (enforced in both DB check constraint and service). |
| **8. Coupons** | Coupon rules, manual coupon issuance, patient referral coupon generation (pair creation for referrer and referee), billing validation. | Billing validation endpoint checks coupon validity, services, expiry, and remaining uses. |
| **9. Inspections** | External and internal inspections, checklist scoring, findings, action items linked to `tasks`, statutory licenses and certificate expiry tracking. | Action items automatically create tasks of type `inspection_action`. |
| **10. Housekeeping** | Bed turnaround management, bed released event trigger (`Cleaning` status), manual cleaning tasks, proof upload, task verification (`Available` status). | Bed status transition: Available $\rightarrow$ Reserved $\rightarrow$ Occupied $\rightarrow$ Cleaning $\rightarrow$ Available. |
| **11. Medical Records (MRD)** | Discharge file audit checklists, deficiency tasks for doctors/nurses, certificate issuance (birth, death, MLC, medical fitness), restricted access audit. | Restricted records (MLC, VIP) require a reason to open; full payload is audited and hidden from default list views. |
| **12. Store & Purchase** | Central store items, supplier master, purchase requisitions, PO creation and email delivery, GRN receiving, stock issues, stock adjustments with approval. | Stock movements update `stock_movements`; inventory balances are computed dynamically from `stock_movements`. |
| **13. Reports** | 11 report categories (hospital census, financial, doctor targets, clinical quality, pharmacy, lab/radiology, inspections, store, HR, marketing, package usage) with Excel/PDF export and email scheduling. | Scheduled reports persist configuration in `hospital_settings` under section `notifications` (no separate table). |
| **14. Audit Log** | Tenant-scoped read-only audit log viewer with action, module, date range, user filters and export. | Reads from existing `audit_logs` table where `hospital_id = current_hospital`. Secrets redacted. |
| **15. Subscription & Support** | View current package limits vs usage, raise package upgrade request ticket, view platform invoices, pay online, manage support access requests, announcements. | Reads from existing `hospitals`, `plans`, `invoices`, and `support_tickets` tables. |
| **Notifications** | In-app notification inbox, mark as read, read all, preference management. | Stored in `notifications` table; multi-channel dispatch (SMS, email, WhatsApp) respects `users.profile.notification_prefs`. |

---

### 3.6 Scheduled Jobs (Hospital Side)

* **Existing State:**
  * Super Admin runs 8 cron jobs in `src/jobs/index.ts` (invoice overdue, hospital status, payment reminders, trial ending, support access expiry, ticket SLA, temp password cleanup, session cleanup).
* **Requirements:**
  * The Hospital Admin portal requires 7 scheduled jobs:
    1. **Every 15 min:** Approvals waiting beyond SLA $\rightarrow$ reminder alerts; beds in `cleaning` beyond SLA $\rightarrow$ housekeeping alert; counters with ended shifts and unclosed ledgers $\rightarrow$ alert.
    2. **Daily 06:00 IST:** Statutory licenses/certificates and staff council registrations expiring in 30/7/1 days $\rightarrow$ alerts; expired registrations $\rightarrow$ auto-suspend clinical writing; overdue inspection action tasks $\rightarrow$ alert.
    3. **Daily 07:00 IST:** Items below reorder level and near-expiry batches $\rightarrow$ store alerts; expired stock $\rightarrow$ block sale.
    4. **Daily 23:55 IST:** Daily revenue and collection snapshot; check all counter ledgers closed; midnight census snapshot.
    5. **Daily 00:00 IST:** Post daily bed charges for occupied beds according to billing charge rules.
    6. **Monthly 1st 00:01 IST:** Doctor target period rollover (copy from previous month if configured); generate doctor payout and referral commission statements for approval.
    7. **Daily (HR Exit Date check):** Deactivate staff accounts on their `exit_date` and notify Admin.
  * All jobs must be idempotent (safe to run multiple times without duplicating data) and write audit rows with `userRole: 'system'`.
* **Gaps to Implement:**
  * Create `src/jobs/hospital/` directory with individual job handlers and register them in the main job scheduler.

---

## 4. Shared Code vs. New Code Map

```
src/
├── app.ts                                 [MODIFY: Mount /api/v1/hospital routes]
├── server.ts                              [NO CHANGE]
├── config/
│   ├── constants.ts                       [MODIFY: Add hospital-side enums and constants]
│   ├── permissions.ts                     [REUSE: Platform permissions remain untouched]
│   └── roleTemplates.ts                   [REUSE: Templates used to initialize tenant roles]
├── db/
│   └── prisma.ts                          [REUSE: Shared Prisma client instance]
├── middleware/
│   ├── authenticate.ts                    [MODIFY/EXTEND: Handle hospital tokens & tenant context]
│   ├── authorize.ts                       [REUSE: For superadmin routes]
│   └── ...                                [REUSE: upload, rateLimits, errorHandler, validate]
├── utils/
│   ├── audit.ts                           [REUSE: Used for all hospital writes]
│   ├── crypto.ts                          [REUSE: Password and token hashing]
│   ├── mailer.ts                          [REUSE: Outgoing notification emails]
│   ├── excel.ts                           [REUSE: Excel imports and exports]
│   ├── pdf.ts                             [REUSE: Document and report PDFs]
│   └── packageEntitlements.ts             [REUSE & EXTEND: Direct in-process entitlement checks]
├── jobs/
│   ├── index.ts                           [MODIFY: Register hospital jobs]
│   └── hospital/                          [NEW: 7 scheduled jobs]
└── modules/
    ├── [existing superadmin modules]      [REUSE / MAINTAIN INTEGRITY]
    └── hospital/                          [NEW: Hospital Admin Portal Backend]
        ├── common/                        [Tenant context, branch scope, dynamic authz, bed guard]
        ├── auth/                          [Hospital login, refresh, logout, profile]
        ├── dashboard/                     [Cards, charts, onboarding checklist]
        ├── setup/                         [Settings, locations, departments, print templates]
        ├── users/                         [Staff management, credentials, limits]
        ├── access/                        [Module matrix, custom roles, extra access]
        ├── pricing/                       [Tariffs, price items, versioning, rules]
        ├── targets/                       [Doctor monthly revenue and clinical targets]
        ├── approvals/                     [Unified multi-department approval inbox]
        ├── coupons/                       [Promotional & referral coupon rules and coupons]
        ├── inspections/                   [Inspections, findings, statutory licenses]
        ├── housekeeping/                  [Bed cleaning tasks, bed turnaround, proof]
        ├── mrd/                           [Medical records, discharge audits, registers]
        ├── store/                         [Item master, suppliers, PO, GRN, stock movements]
        ├── reports/                       [11 report suites, exports, email schedules]
        ├── audit/                         [Tenant-filtered audit logs viewer and export]
        ├── subscription/                  [Plan details, upgrade requests, support tickets]
        └── notifications/                 [In-app alerts, read status, notification preferences]
```

---

## 5. Risk Assessment & Mitigations

| Risk | Impact | Mitigation Strategy |
|---|---|---|
| **Cross-Tenant Data Leakage** | Critical | 1. PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) on all new tables.<br>2. Tenant middleware setting `app.hospital_id` in database session.<br>3. Application-level `where: { hospitalId }` on every Prisma query.<br>4. Comprehensive tenant isolation test suite in Jest verifying Hospital A cannot access Hospital B data. |
| **Numbering Sequence Race Conditions** | High | Numbering sequence counters stored in `hospital_settings` section `counters` updated within database transactions using `SELECT ... FOR UPDATE`. |
| **Overlapping Price Range Anomalies** | Medium | Transactional price versioning: creating a new version of a price item automatically sets `effective_to = new_version.effective_from - 1 day` on the previous active row. |
| **Unauthorized Clinical Writing** | High | Enforced statutory validation: users without an active statutory council registration number and future expiration date are prevented from receiving clinical writing actions (`create`, `edit`, `approve` on clinical modules). |
| **Admin Lockout** | High | System rules enforce that at least one active `hospital_admin` user exists per hospital and that the `hospital_admin` role cannot lose access to Users & Roles, Module Access, or Audit Log. |

---

## 6. Implementation Phases (Roadmap)

* **Phase 0:** Read codebase and schema; produce `docs/GAP_ANALYSIS_ADMIN.md`, `docs/DATA_MODEL_ADMIN.md`, and `docs/ASSUMPTIONS_ADMIN.md` (no code; await user review).
* **Phase 1:** Migrations (changes to `users`, `templates`, `master_items`; 16 new tables; RLS policies), tenant context, branch scope, permission middleware, entitlement checks, hospital auth & profile, first-login bootstrap.
* **Phase 2:** Hospital Setup (`hospital_settings` sections, `locations` hierarchy, bed board and bed flow guard, `departments`, print templates, notification settings, numbering engine).
* **Phase 3:** Users & Roles and Module Access (staff CRUD, credential checks, doctor extras, module access grid, custom roles, extra access).
* **Phase 4:** Charges & Price Lists (`price_items`, `parties`, `rules`, versioning engine) and Doctor Targets (`rules` doctor targets, progress calculations).
* **Phase 5:** Approvals (unified inbox, dual-control checks, delegation) and Coupons (coupon rules, manual & referral issuance, billing validation).
* **Phase 6:** Inspections (`compliance_records` + `tasks`), Housekeeping (`tasks` + bed flow triggers), Medical Records (`mrd_entries` + restricted access audit).
* **Phase 7:** Store & Purchase (`items`, `stock_documents`, `stock_movements`, `stock_balances` view, reorder & near-expiry).
* **Phase 8:** Dashboard & Onboarding, Reports (11 suites with `notConnected` handlers), Notifications, Subscription & Support, Scheduled Jobs (`src/jobs/hospital/`).
* **Phase 9:** Full test run, OpenAPI/Swagger documentation update (`docs/openapi.yaml`), `docs/ADMIN_FLOW.md`, and final checklist verification.
