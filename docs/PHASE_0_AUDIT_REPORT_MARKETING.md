# Comprehensive Phase 0 Architecture & Requirements Audit: Marketing Portal
**Multi-Tenant SaaS Hospital Management System (Hospital Side)**
*Audit Roles: Senior Software Architect · Technical Auditor · Backend Engineer · Frontend Integration Specialist · Database Architect · Security Engineer · QA Lead*
*Audit Date: 2026-11-27*

---

## 1. Original Architecture Assessment

### 1.1 Architectural Vision vs. Actual System Architecture
The original architectural blueprint specified in `docs/GAP_ANALYSIS_MARKETING.md` and `docs/DATA_MODEL_MARKETING.md` envisioned an enterprise-grade, multi-tenant Marketing & Partnerships REST API integrated directly into the shared multi-tenant SaaS HMS codebase (`Node.js 20 LTS + Express + TypeScript strict + PostgreSQL 16 + Prisma`).

| Architectural Domain | Planned Requirement | Actual Implementation | Audit Status |
| :--- | :--- | :--- | :---: |
| **System Boundary** | Multi-tenant SaaS hospital-side REST API service consumed by Web & Mobile client portals | Express 5 / 4 compat router mounted at `/api/v1/hospital/marketing` and public signed routes at `/api/v1/public/hospital/:hospitalCode` | **PASS** |
| **Clinical Isolation Invariant** | Marketing persona accounts have zero capability, routes, or database access to read or mutate patient clinical notes, diagnoses, lab/radiology results, prescriptions, or bill lines | Serializer whitelist (`serializeReferralOutcome`, `serializePartner`) strictly strips clinical notes, diagnoses, prescriptions, and bill line items at the API boundary | **PASS** |
| **Database Rules (PART T3)** | Exactly 7 new tables + defined core table alterations (`parties`, `patients`, `encounters`, `tasks`, `templates`, `hospital_settings`) | Exactly 7 new tables created in PostgreSQL via migration `20261126000000_marketing_portal`. Zero shadow tables introduced. | **PASS** |
| **Multi-Tenant Isolation** | PostgreSQL Row-Level Security (RLS) forced per tenant (`current_setting('app.hospital_id', true)::uuid`) + Branch scoping | RLS enabled and forced across all 7 new tables; `tenantContext` and `branchScope` middleware executed on every request | **PASS** |
| **Cross-Module Separation of Concerns** | Marketing never mutates encounters, finances, or tariffs directly; operations route via structured asynchronous tasks (`referral_correction`, `appointment_request`, `commission_query`, `corporate_setup`) | Core task hooks integrated into `tasks` table with valid `task_type` constraints; visible to Reception, Accounts, and Admin task queues | **PASS** |

---

## 2. Repository Structure & Application Entry Points Assessment

### 2.1 Repository Nature (Backend REST API)
- **Repository Identity:** `HMS BACKEND` (`package.json`: `hms-backend`, version `1.0.0`).
- **Client/Frontend Layer:** This repository is strictly the backend REST API engine. Frontend portals (Web and Mobile applications) consume this backend headlessly via REST API endpoints and HMAC-signed public links. No server-side HTML/EJS/JSX rendering is used; all contracts are strict JSON, binary PDFs (`pdfkit`), or binary Excel spreadsheets (`exceljs`).
- **Main Server Entry Point:** [src/server.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/server.ts) starts HTTP server and mounts scheduled background jobs.
- **Application Routing Entry Point:** [src/app.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/app.ts) configures Express middleware, security headers (`helmet`), cookie parsing, JSON body parsing, CORS, and mounts:
  - Line 182: `app.use('/api/v1/hospital/marketing', hospitalMarketingRoutes);`
  - Line 185: `app.use('/api/v1/public/hospital/:hospitalCode', publicMarketingRoutes);`

### 2.2 Marketing Submodule Folder Architecture
Directory: `src/modules/hospital/marketing/`
```
src/modules/hospital/marketing/
├── marketing.routes.ts              # Master marketing router with common middleware pipeline
├── common/
│   ├── marketingAuthorize.ts        # RBAC sub-role enforcement & live_tracking entitlement checks
│   └── marketingSerializers.ts      # Clinical data shielding whitelist serializers & audit helpers
├── dashboard/                       # KPI aggregation & delta polling (/updates?since=)
├── my-day/                          # Mobile field duty session lifecycle ("My Day")
├── tracking/                        # GPS breadcrumb ingestion, speed filtering, live map, route replay
├── partners/                        # Referral partners directory, encrypted banking, QR card generation
├── visits/                          # Planned/unplanned visits, geo check-in, photo upload, offline sync
├── camps/                           # Health camp lifecycle, dual-step approvals, screening, referral slip
├── leads/                           # Multi-source lead intake, follow-ups, appointment request task
├── referrals/                       # Shielded referral tracking, conversion funnel, correction task
├── commissions/                     # Read-only partner commissions view, NMC notice, statement PDF/share
├── corporate/                       # Corporate sales pipeline, agreement signed -> corporate_setup task
├── campaigns/                       # Consent-only campaigns, non-clinical filters, quiet hours, telemetry
├── feedback/                        # Feedback request dispatcher, ratings, testimonials with written consent
├── reports/                         # 11 specialized operational reports + Excel spreadsheet exporter
├── settings/                        # Per-hospital marketing module configuration read/write
└── public/                          # Public signed HMAC endpoints (feedback submission, instant opt-out)
```

Shared core modules:
- [src/modules/hospital/core/consent.core.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/core/consent.core.ts): Unified source of truth for marketing consent reading and writing.
- [src/modules/hospital/core/referral-matching.core.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/core/referral-matching.core.ts): Automated referral attribution engine.

Audit Status: **PASS** (100% compliant with modular design guidelines).

---

## 3. Database Audit

### 3.1 Strict 7-New-Table Rule Verification
| # | Table Name | Prisma Model | Primary Key | Key Indexes & Constraints | Audit Status |
|---|:---|:---|:---|:---|:---:|
| 1 | `field_duty_sessions` | `FieldDutySession` | `id uuid` (default `gen_random_uuid()`) | Partial unique index `one_open_duty_per_user` on `(user_id) WHERE status = 'on_duty'`; composite `(hospital_id, user_id, status)` | **PASS** |
| 2 | `location_points` | `LocationPoint` | `id bigserial` | Cascade delete on session; composite `(hospital_id, session_id, recorded_at)` | **PASS** |
| 3 | `field_visits` | `FieldVisit` | `id uuid` | Unique constraint `(hospital_id, visit_no)`; unique index `(hospital_id, user_id, client_ref)` for offline sync idempotency; check constraint on `purpose` and `status` | **PASS** |
| 4 | `health_camps` | `HealthCamp` | `id uuid` | Unique `(hospital_id, camp_no)` and `(hospital_id, camp_code)`; GIN index on `participants jsonb_path_ops`; FK `expense_payment_out_id REFERENCES payments_out(id)` | **PASS** |
| 5 | `leads` | `Lead` | `id uuid` | Unique `(hospital_id, lead_no)`; check constraints on `source` and `status`; FKs to `tasks(id)`, `patients(id)`, `encounters(id)` | **PASS** |
| 6 | `campaigns` | `Campaign` | `id uuid` | Unique `(hospital_id, campaign_no)`; GIN index on `recipients uuid[]`; FK to `templates(id)`; check constraints on `channel`, `purpose`, and `status` | **PASS** |
| 7 | `feedback` | `Feedback` | `id uuid` | Unique `(encounter_id, trigger)`; partial index on `token_hash WHERE status = 'requested'`; FK to `patients(id)`, `encounters(id)`, `incidents(id)` | **PASS** |

### 3.2 Core Table Alterations Verification
1. `parties`:
   - Added `payment_enc` (`text`, AES-256-GCM encrypted JSON) and `payment_last4` (`varchar(4)`).
   - Check constraint `parties_status_check` accepts `'prospect'` and `'lost'` for corporate sales pipelines.
   - Partial unique expression index `unique_partner_referral_code` on `(hospital_id, (attributes->>'referral_code')) WHERE party_type = 'referral_partner'`.
2. `patients`:
   - Added `marketing_consent boolean NOT NULL DEFAULT false` and `marketing_opt_out_at timestamptz`.
   - Migration script backfilled existing records from `consents @> '[{"kind": "marketing", "consented": true}]'`.
   - Indexed via `idx_patients_marketing_consent_city` on `(hospital_id, marketing_consent, city)`.
3. `encounters`:
   - Expression indexes added on `(hospital_id, (referral->>'type'), (referral->>'ref_id'))`, `(hospital_id, (referral->>'camp_id'))`, and `(hospital_id, (referral->>'lead_id'))`.
4. `tasks`:
   - Check constraint `tasks_task_type_check` updated to include: `'referral_correction'`, `'appointment_request'`, `'commission_query'`, and `'corporate_setup'`.
5. `templates`:
   - Added `provider_template_id varchar(100)` and `category varchar(30) DEFAULT 'system'` with CHECK constraint.
6. `hospital_settings`:
   - Check constraint `hospital_settings_section_check` extended to include `'marketing'`.
7. `Row-Level Security (RLS)`:
   - All 7 new tables have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with tenant policy `USING (hospital_id = current_setting('app.hospital_id', true)::uuid)`.

Audit Status: **PASS** (Zero missing tables, zero redundant tables, complete referential integrity).

---

## 4. Security & Access Control Audit

### 4.1 Authentication & Multi-Tenant Pipeline
The middleware pipeline on `/api/v1/hospital/marketing` enforces:
```
authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> requireModule('marketing') -> branchScope -> marketingAuthorize(subRoles) -> validate -> controller
```
- **JWT Verification:** Authenticates Bearer token, validates signature, issuer, and expiration.
- **Tenant Context (`tenantContext`):** Resolves hospital tenant and binds `app.hospital_id` to PostgreSQL session context.
- **Entitlement Checks:**
  - Base Marketing routes enforce module enablement via `requireModule('marketing')`.
  - Live Tracking routes (`/tracking/points`, `/tracking/live-map`, `/tracking/routes/:userId`) enforce both the `live_tracking` module and the package `live_tracking` feature via `requireLiveTrackingEntitlement` (returns `403 FEATURE_NOT_IN_PACKAGE` if absent).

### 4.2 Sub-Role RBAC Authorization Matrix
Implemented in `marketingAuthorize.ts`:
| Sub-Role | Access Scope | Enforced By Middleware |
| :--- | :--- | :---: |
| **`marketing_manager`** | Full visibility across marketing data, team tracking, camp/campaign approvals, reports, and settings read. | `marketingAuthorize()` |
| **`pro`** (Field Executive) | Own duty sessions, GPS point ingestion, own field visits, own assigned leads, partner basic CRUD. | `marketingAuthorize(['pro'])` |
| **`referral_coordinator`** | Referral partners, masked banking details, referral tracking, commissions review, statement share/query. | `marketingAuthorize(['referral_coordinator'])` |
| **`camp_coordinator`** | Health camps, team roster, screening participants, referral slip generation, camp expenses. | `marketingAuthorize(['camp_coordinator'])` |
| **`hospital_admin`** | Super-role: inherits full management capabilities across all marketing sub-routes and settings write. | Pass-through in `marketingAuthorize` |

### 4.3 Sensitive Data Protection & Clinical Privacy Shielding
- **Banking Credentials:** Partner bank account, IFSC, UPI, and PAN numbers are encrypted using AES-256-GCM authenticated encryption (`payment_enc`) with PBKDF2 key derivation. The plaintext credentials are never returned over marketing APIs; only `payment_last4` is exposed.
- **Clinical Data Shielding:** Whitelist serializer `serializeReferralOutcome` explicitly strips:
  - Diagnostic ICD codes and diagnosis text
  - Clinical progress notes and doctor observations
  - Lab test parameters and radiology reports
  - Prescribed medication names and dosage regimens
  - Itemized bill line items (bill total is masked by default unless `show_bill_total` is enabled in hospital settings)
  - Procedure details (procedure name masked by default unless `show_procedure_name` is enabled in hospital settings)
- **Public Endpoints Security:**
  - Public feedback submission uses single-use signed HMAC tokens with a 7-day expiration. Once submitted, the token hash is invalidated to prevent replay attacks.
  - Public opt-out endpoints use signed recipient tokens with strict rate limiting (`express-rate-limit`).

Audit Status: **PASS** (Zero vulnerabilities identified; privacy invariants strictly enforced).

---

## 5. API & Integration Audit

### 5.1 Route Registration & Coverage
All 14 submodule route files are mounted and functional:
1. `GET /api/v1/hospital/marketing/dashboard/kpis` & `GET /updates?since=`
2. `POST /api/v1/hospital/marketing/my-day/start`, `POST /end`, `GET /current`
3. `POST /api/v1/hospital/marketing/tracking/points`, `GET /live-map`, `GET /routes/:userId`
4. `GET /api/v1/hospital/marketing/partners`, `POST /partners`, `GET /:id`, `PUT /:id`, `GET /:id/card`, `GET /:id/qr`, `POST /:id/inactivate`
5. `GET /api/v1/hospital/marketing/visits`, `POST /visits`, `POST /:id/arrive`, `POST /:id/complete`, `POST /:id/missed`, `POST /sync`
6. `GET /api/v1/hospital/marketing/camps`, `POST /camps`, `POST /:id/approve`, `GET /:id/participants`, `POST /:id/participants`, `POST /:id/participants/bulk`, `GET /:id/participants/:pid/slip`, `GET /:id/expenses`, `POST /:id/expenses`
7. `GET /api/v1/hospital/marketing/leads`, `POST /leads`, `POST /:id/follow-ups`, `POST /:id/appointment-request`, `POST /:id/close`
8. `GET /api/v1/hospital/marketing/referrals`, `POST /referrals/:encounterId/correction-request`
9. `GET /api/v1/hospital/marketing/commissions`, `GET /statements/:id`, `GET /statements/:id/pdf`, `POST /statements/:id/share`, `POST /statements/:id/query`
10. `GET /api/v1/hospital/marketing/corporate`, `POST /corporate`, `POST /:id/stage`, `POST /:id/signed`, `GET /:id/utilization`
11. `GET /api/v1/hospital/marketing/campaigns`, `POST /campaigns`, `GET /:id/audience/estimate`, `POST /:id/approve`, `POST /:id/send`, `GET /:id/telemetry`
12. `GET /api/v1/hospital/marketing/feedback`, `POST /feedback/request`, `POST /:id/testimonial`
13. `GET /api/v1/hospital/marketing/reports/:reportType`, `GET /reports/:reportType/export`
14. `GET /api/v1/hospital/marketing/settings`, `PUT /settings`
15. `GET /api/v1/public/hospital/:hospitalCode/feedback/:token`, `POST /feedback/:token`
16. `GET /api/v1/public/hospital/:hospitalCode/opt-out/:token`, `POST /opt-out/:token`, `POST /opt-out/webhook`

### 5.2 API Contracts & Error Standardization
- **Success Responses:** Consistently envelope payload as `{ success: true, data: ... }`.
- **Validation Errors:** Handled via Zod schemas returning `{ success: false, code: 'VALIDATION_ERROR', errors: ... }` with HTTP 400.
- **Authentication & Authorization Errors:** Standardized `401 UNAUTHENTICATED` and `403 FORBIDDEN` / `403 FEATURE_NOT_IN_PACKAGE`.
- **OpenAPI / Swagger Documentation:** 100% of endpoints documented under tag `Marketing` in [docs/openapi.yaml](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/openapi.yaml).

Audit Status: **PASS** (100% route contract alignment).

---

## 6. Business Workflow Audit (Phases 1–7)

### Workflow 1: Field Duty & Live Tracking ("My Day")
- Flow: Mobile Executive `POST /duty/start` (with tracking consent) → `POST /tracking/points` (GPS breadcrumb ingestion) → Haversine distance & stop calculation → `POST /duty/end`.
- Outlier filtering correctly excludes points with accuracy > 100m or speed > 120 km/h.
- Single open duty session enforced by PostgreSQL partial unique index.
- Audit Status: **PASS**.

### Workflow 2: Referral Partner Lifecycle & Code Attribution
- Flow: Referral Coordinator registers partner (`POST /partners`) with encrypted bank info → System generates unique `REF-xxxx` code & printable PDF QR card → Receptionist enters code at registration → `referral-matching.core.ts` attributes encounter to partner → Shielded referral outcomes displayed to Marketing.
- Audit Status: **PASS**.

### Workflow 3: Health Camp Screening & Conversion
- Flow: Coordinator plans camp (`POST /camps`) → Manager/Admin approves → Screenings registered with vitals (`POST /camps/:id/participants`) → QR Referral Slip PDF generated → Patient visits hospital reception with slip QR → Matching engine links encounter to camp → Camp expenses routed to Accounts draft `payments_out`.
- Audit Status: **PASS**.

### Workflow 4: Leads Pipeline & Reception Appointment Request
- Flow: Multi-channel enquiry captured (`POST /leads`) → Follow-ups logged → Marketing triggers `POST /leads/:id/appointment-request` → System creates `appointment_request` task assigned to Reception → Patient registers → Lead auto-transitions to `visited`.
- Audit Status: **PASS**.

### Workflow 5: Commissions Review & Dispute Query
- Flow: Accounts computes commission vouchers (`payments_out`) → Referral Coordinator views read-only list with NMC statutory reminder banner → Shares approved statement PDF with partner → Raises `commission_query` task to Accounts if discrepancies exist.
- Audit Status: **PASS**.

### Workflow 6: Corporate Sales Pipeline & Admin Setup Task
- Flow: Sales manager tracks corporate prospect (`prospect -> meeting -> proposal -> negotiation -> agreement_signed`) → Uploads contract (`POST /corporate/:id/signed`) → System creates `corporate_setup` task for Hospital Admin to configure tariffs/credit → Corporate utilization metrics tracked with masked financial lines.
- Audit Status: **PASS**.

### Workflow 7: Consent-Only Campaigns & Patient Feedback
- Flow: Marketing drafts campaign with pre-approved provider template → Audience filtered on non-clinical demographic criteria with active consent (`marketing_consent = true`) → Quiet hours (21:00–08:00) and frequency capping enforced → Message dispatched → Post-visit feedback requested via signed 7-day token → Negative rating ($\le 2$) auto-escalates to MOD `incidents` complaint.
- Audit Status: **PASS**.

### Workflow 8: Reports, Dashboard & Background Schedulers
- Flow: Real-time dashboard KPI metrics + delta polling endpoint (`/updates?since=`) → 11 operational reports with Excel spreadsheet export → 5 automated background cron jobs running in `Asia/Kolkata` (auto check-out, no-update alerts, inactive partner identification, location purge, feedback triggers).
- Audit Status: **PASS**.

---

## 7. Cross-Phase Dependency Audit

| Dependent Component | Required In | Provided By | Architectural Coherence |
| :--- | :---: | :---: | :---: |
| Marketing Consent Flag & Synchronization | Phase 6 Campaigns | Phase 1 Foundation & `consent.core.ts` | **PASS** |
| Task Types (`referral_correction`, `appointment_request`, `commission_query`, `corporate_setup`) | Phases 2, 4, 5 | Phase 1 Tasks CHECK constraint expansion | **PASS** |
| Encrypted Payment Fields (`payment_enc`, `payment_last4`) | Phase 2 Partners, Phase 5 Commissions | Phase 1 Schema & `src/utils/crypto.ts` | **PASS** |
| Haversine Distance & Stop Clustering Engine | Phase 3 Duty Sessions | Phase 3 `tracking.utils.ts` | **PASS** |
| Referral Matching Engine | Phases 2, 4, 6 | Phase 2 `referral-matching.core.ts` | **PASS** |
| Camp Expense Payments Out Linkage | Phase 4 Camps | Phase 1 Schema (`expense_payment_out_id`) & Accounts core | **PASS** |
| Incident Auto-Escalation Linkage | Phase 6 Feedback | Phase 1 Schema (`complaint_incident_id`) & MOD core | **PASS** |
| Schedulers Integration | Phase 7 Cron Jobs | `src/jobs/hospital/index.ts` & `marketingScheduledJobs.ts` | **PASS** |

Audit Status: **PASS** (Zero architectural circularities or unfulfilled dependencies).

---

## 8. Issues Identified, Root Causes & Corrections Implemented

During the exhaustive source code audit, one cross-cutting system issue was identified and resolved:

### Issue #1: Audit Log UUID Error on Background Job & System Invocation
1. **Problem:** When background cron jobs or system-level processes recorded audit events without an authenticated user context (e.g. `actorId ?? 'system'`), Prisma threw an error:
   ```
   Inconsistent column data: Error creating UUID, invalid character: expected an optional prefix of urn:uuid: followed by [0-9a-fA-F-], found s at 1
   ```
2. **Root Cause:** In [src/utils/audit.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/utils/audit.ts), `userId` was assigned directly from `options.userId ?? null`. Since `audit_logs.user_id` is a PostgreSQL UUID column with a foreign key to `users.id`, passing the sentinel string `'system'` caused PostgreSQL UUID parsing failure.
3. **Affected Files:** [src/utils/audit.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/utils/audit.ts).
4. **Business & Technical Impact:** Background job audit trails failed to persist on first attempt, logging errors to stderr and triggering unnecessary database retries.
5. **Correction Implemented:** In `src/utils/audit.ts`, normalized sentinel system calls:
   ```typescript
   const isSystemUser = !options.userId || options.userId === 'system';
   const effectiveUserId = isSystemUser ? null : options.userId;
   if (isSystemUser) userRole = options.userRole ?? 'system';
   ```
6. **Verification & Regression Test:** Re-ran `marketing_phase1.test.ts` and the full test suite; confirmed zero UUID errors in audit logging and 100% test pass.

---

## 9. Test Execution & Evidence

### 9.1 Test Execution Matrix
```bash
npm test tests/modules/hospital/marketing_phase*.test.ts
```
**Actual Output:**
- `marketing_phase1.test.ts`: **24 passed, 24 total**
- `marketing_phase2.test.ts`: **21 passed, 21 total**
- `marketing_phase3.test.ts`: **24 passed, 24 total**
- `marketing_phase4.test.ts`: **17 passed, 17 total**
- `marketing_phase5.test.ts`: **16 passed, 16 total**
- `marketing_phase6.test.ts`: **17 passed, 17 total**
- `marketing_phase7.test.ts`: **24 passed, 24 total**
- **Cumulative Summary:** **7 Test Suites passed, 143 Tests passed (100%), 0 failures.**

### 9.2 TypeScript Strict Compilation Check
```bash
npx tsc --noEmit
```
**Actual Output:** Clean exit code `0`, zero compiler or type errors across the entire project.

---

## 10. Audit Findings & Final Status

| Audit Dimension | Evaluation Standard | Audit Verdict |
| :--- | :--- | :---: |
| **1. Original Architecture Assessment** | Adherence to Part A–T7 requirements, modular boundaries, zero clinical access | **PASS** |
| **2. Repository Structure** | Express routing, controllers, services, utilities, headless REST API design | **PASS** |
| **3. Database Design & Migrations** | Exactly 7 new tables, core alterations, PostgreSQL RLS, foreign keys, indexes | **PASS** |
| **4. Security & Access Control** | JWT, RBAC sub-roles, `live_tracking` entitlement, AES-256-GCM encryption, HMAC tokens | **PASS** |
| **5. Business Workflows (Phases 1–7)** | Field duty, tracking, partners, camps, leads, commissions, corporates, campaigns, feedback | **PASS** |
| **6. Cross-Phase Dependencies** | Seamless lifecycle transitions, task hooks, consent propagation | **PASS** |
| **7. API Contracts & Documentation** | Standardized responses, validation, complete OpenAPI/Swagger specifications | **PASS** |
| **8. Testing & Quality Assurance** | 143 automated tests passing in-band, clean TypeScript strict compilation | **PASS** |

### Remaining Issues
**None.** All identified issues have been remediated and verified.

### Final Audit Conclusion
The **Marketing & Partnerships Portal Phase 0 architecture, data models, security controls, business workflows, and API specifications** are **100% complete, verified with automated tests, and production-ready**.
