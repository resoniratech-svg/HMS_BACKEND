# Assumptions & Design Decisions: Hospital Admin Portal Backend

This document records the foundational assumptions, architectural decisions, and design rationale for the Hospital Admin Portal backend in accordance with **PART A** and **PART T1** of the specification.

---

## 1. Technology Stack Alignment

1. **Framework & Runtime:**
   * Node.js 20 LTS, Express, and strict TypeScript matching the Super Admin backend.
   * All shared dependencies (`@prisma/client`, `bcrypt`, `jsonwebtoken`, `zod`, `pino`, `nodemailer`, `exceljs`, `pdfkit`, `node-cron`, `helmet`, `cors`, `express-rate-limit`) are reused directly from `package.json`.
2. **Database & Migrations:**
   * PostgreSQL 16 managed via Prisma ORM (`prisma/schema.prisma` and `prisma/migrations`).
   * Exactly 16 new tables are introduced. No extra tables are created.

---

## 2. Multi-Tenancy & Row-Level Security (RLS)

1. **Session Variables in Prisma Connection Pooling:**
   * PostgreSQL session settings (`SET LOCAL app.hospital_id = '...'` and `SET LOCAL app.user_id = '...'`) are scoped to transactions.
   * For single-statement queries outside an explicit transaction, application-level filtering (`where: { hospitalId }`) is strictly applied on every Prisma query.
   * When using raw queries or transactional operations, `app.hospital_id` is set on the connection.
   * Both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` are enabled on all 16 new tables, preventing accidental cross-tenant data leaks even for database owners.
2. **Support Access Isolation:**
   * Platform engineers and super admins cannot access hospital records unless an active support access request is approved by the Hospital Admin (`support_tickets.access_status = 'approved'` and `access_expires_at > now()`).

---

## 3. Permissions & Action Normalization

1. **Permission Action Set:**
   * The specification defines seven actions for the Hospital Admin portal: `view`, `create`, `edit`, `approve`, `delete`, `export`, `print`.
   * In earlier platform role templates, `deactivate` was used instead of `delete`. For hospital operations, the `delete` action corresponds to soft-deactivation or cancellation (since business records are never hard-deleted). Both terms are treated interchangeably or normalized to `delete` in the permission matrix.
2. **Clinical Safeguards:**
   * Statutory clinical writing permissions (`create`, `edit`, `approve` on clinical modules: `opd`, `ipd`, `nursing`, `icu_nicu`, `ot`, `emergency`) can only be granted to users possessing an active statutory council registration number with a future expiration date in `users.profile.clinical`.
   * Daily scheduled jobs suspend clinical writing immediately when a registration expires.
3. **Lockout Prevention:**
   * At least one active `hospital_admin` user must always exist per hospital.
   * The `hospital_admin` role permanently retains full permissions for `users`, `access`, and `audit` to prevent administrative lockout.

---

## 4. Bed Flow State Machine & Turnaround

1. **Allowed Bed Transitions:**
   * `available` $\rightarrow$ `reserved` (receptionist booking)
   * `reserved` $\rightarrow$ `occupied` (nurse bed admission check-in)
   * `reserved` $\rightarrow$ `available` (receptionist cancellation)
   * `occupied` $\rightarrow$ `cleaning` (receptionist release upon discharge)
   * `cleaning` $\rightarrow$ `available` (housekeeping task completion / verification)
   * `available` $\rightleftharpoons$ `blocked` (administrative maintenance or infection control block)
2. **Bed Protection Rule:**
   * A bed with status `occupied` or `reserved` cannot be blocked or deactivated.

---

## 5. Unconnected Modules & Service Interfaces

1. **Boundary with Future Hospital Portals:**
   * Tables belonging to other hospital departments (patients, visits, admissions, bills, counter/main cash ledgers, pharmacy dispensing, rosters, live field tracking) are **not created** now.
   * Dashboard, reports, approvals, and MRD communicate with these domains through clean service interfaces that return zero/empty collections tagged with `"notConnected": true`.
   * When subsequent modules are developed, these service interfaces will be swapped for live database calls without modifying the Hospital Admin module interfaces.

---

## 6. Document Numbering & Sequence Integrity

1. **Concurrency Control:**
   * Numbering formats are configured in `hospital_settings` section `numbering`.
   * Running counters for all sequences (`patient`, `ipd`, `bill`, `receipt`, `approval`, `inspection`, `task`, `po`, `grn`) are stored in `hospital_settings` section `counters`.
   * Counter increments are executed within a database transaction using `SELECT ... FOR UPDATE` to guarantee that concurrent requests never produce duplicate document numbers.
2. **Immutable Issued Formats:**
   * Once a number has been issued under a given format, that format's structure cannot be changed. Only the prefix for future numbers can be updated.

---

## 7. Versioning Strategy (Prices, Rules & Settings)

1. **Effective Date Versioning:**
   * `price_items` and `rules` use `effective_from` and `effective_to` dates.
   * When an administrator adds a new price version with an `effective_from` date, the system automatically closes the previous version in the same database transaction by setting its `effective_to = new_version.effective_from - 1 day`.
   * Service bills always resolve the price version valid on the service date, ensuring historical bills are never altered.
2. **Settings Versioning:**
   * Updates to `hospital_settings` increment the `version` column and log the previous and new values in `audit_logs`.

---

## 8. Report Schedules & Persistence

1. **No Extra Tables for Report Schedules:**
   * User-defined report delivery schedules (daily, weekly, monthly email dispatches) are persisted within `hospital_settings` under section `notifications` in the `report_schedules` JSON array.
   * This satisfies all scheduled reporting requirements without introducing additional database tables.

---

## 9. Coupons & Referral Architecture

1. **Rule vs. Instance Separation:**
   * Coupon policies (types, discounts, caps, validity days, allowable services) are stored in the `rules` table (`rule_type = 'coupon_rule'`).
   * Issued coupon vouchers are tracked in the `coupons` table.
   * Patient referrals trigger the simultaneous creation of two coupons: one for the referring patient (redeemable on next visit) and one for the referred patient (redeemable on current visit).

---

## 10. Audit Logging & Data Integrity

1. **Audit Guarantees:**
   * All mutations write an audit log row to the existing `audit_logs` table.
   * Secret fields (`password`, `passwordHash`, `tempPasswordHash`, `tokenHash`, `api_key`, `access_token`) are strictly redacted before persistence.
   * Background scheduled jobs execute outside an HTTP request and write audit logs with `userRole: 'system'`.

---

## 11. Staff, Roles & Module Access Architecture (Phase 3)

1. **Role Identification & System Roles:**
   * Platform seed templates use standardized codes (e.g. `ROLE_HOSPITAL_ADMIN`, `ROLE_DOCTOR`, `ROLE_RECEPTIONIST`) with human-readable base role codes (`hospital_admin`, `doctor`, `receptionist`). Role queries and permission checks inspect both `code` and `base_role_code`.
   * System roles have `is_custom = false` (`isSystem: true` in API output), whereas tenant-created roles have `is_custom = true` (`isSystem: false`). Custom roles inherit baseline permissions from their parent template and can only specify modules enabled in the tenant package.
2. **Admin Lockout Protection:**
   * Under no circumstance can the `hospital_admin` role lose `users`, `access`, or `audit` permissions. If an update payload omits or empties these modules for `hospital_admin`, the system restores the essential action set (`view`, `create`, `edit`, `approve`, `delete`, `export`, `print`).
3. **Safe Deactivation Safeguards:**
   * Administrators cannot deactivate or lock their own user accounts.
   * A hospital must maintain at least one active `hospital_admin`. Deactivating the last active admin is rejected with `400 BAD_REQUEST`.
   * Deactivating an attending doctor prompts for an optional handover doctor and reassigns or warns about active OPD schedule slots.
4. **Package Limits Enforcement:**
   * User creation validates the hospital's active user count against `limits.max_users` via in-process `checkEntitlement(...)`. Reaching or exceeding the limit immediately halts with `409 PACKAGE_LIMIT`, returning `{ limit, used, upgradeHint }`.
5. **Role Comparison & Reset Intersections:**
   * When comparing or resetting a role against its default platform template, the template permissions are intersected with the hospital package's `enabled_modules`. Modules outside the subscribed package are excluded so that diffs represent tenant customizations rather than plan package variations.

---

## 12. Charges, Price Lists, Effective-Date Versioning & Doctor Targets (Phase 4)

1. **Parties as Tariff Contracts & Vendors:**
   * External parties (`corporate`, `insurer`, `tpa`, `scheme`, `supplier`) are stored in `parties`.
   * Standard cash tariffs have `party_id = NULL`. Party-specific contracts (e.g. TPA or Corporate agreed rates) link to the party's ID in `price_items.party_id`.
2. **Effective-Date Versioning Guarantee:**
   * Pricing changes never overwrite past rates in place. When a new version is created with `effective_from`, the system executes inside a database transaction:
     - Automatically updates the previous active version for that item tuple to `effective_to = new_version.effective_from - 1 day`.
     - Sets `version = previous.version + 1`.
   * Historical service bill lookups using `effectiveDate` reliably resolve the exact price rate in effect on the service date, ensuring past billing records are never invalidated or mutated.
3. **Doctor Targets in Rules Engine:**
   * Doctor monthly targets are stored in the `rules` table (`rule_type = 'doctor_target'`, `subject_type = 'user'`, `subject_id = doctor_id`, `period_month = YYYY-MM-01`).
   * Targets configure planned targets for OPD visits, IPD admissions, surgeries, revenue target, and incentive percentage.
   * Target realization queries return target configurations alongside baseline/actual performance metrics with `"notConnected": true` indicator until clinical and billing modules are developed.

---

## 13. Phase 5: Approvals & Coupons

1. **Separation of Duties in Approvals:**
   * All approval requests are generated with sequential numbering (`APP-00001` via sequence engine) under the `approvals` table.
   * `decideApproval` enforces strict separation of duties: a requester cannot approve their own request (`CANNOT_SELF_APPROVE` HTTP 400), even if they possess administrative or supervisor approval permissions.
   * Decisions are idempotent and irreversible: once marked `approved` or `rejected`, subsequent decision attempts return `ALREADY_DECIDED` HTTP 409.
   * Delegations assign temporary decision authority (`delegated_to`, `delegated_until`) while retaining the full historical audit log.
   * Approval aggregate summary computes real-time counts across pending, approved, and rejected statuses grouped by approval type (`discount`, `refund`, `credit_discharge`, `rate_override`, `po_approval`, `purchase_return`, `stock_adjustment`, `write_off`).

2. **Coupons & Referral Engine:**
   * Coupons strictly follow DB constraints for `coupon_type` (`referral`, `goodwill`, `camp`, `corporate`, `festival`), `value_type` (`percent`, `amount`), and `status` (`active`, `used`, `expired`, `cancelled`).
   * **Referral Twin-Coupons:** `POST /coupons/referral` atomically generates twin vouchers:
     - Referred patient voucher (`{code}-REF`): immediate discount on consultation/services.
     - Referring patient voucher (`{code}-REW`): reward coupon for future visits, with reciprocal patient reference (`referral_of_patient_id`).
   * **Discount Calculation & Validation Engine:** `GET /coupons/validate` evaluates real-time validity:
     - Validates active status, current date within `valid_from` to `valid_till` (inclusive end-of-day), and usage count below `uses_allowed`.
     - Validates service eligibility against allowed services array or wildcard `['all']`.
     - Computes net discount with optional cap (`max_value`) for percentage discounts, returning `netPayable = max(0, billAmount - discountAmount)`.
   * **Campaign Templates:** Reusable coupon campaign templates are managed in the `rules` table (`rule_type = 'coupon_rule'`) with effective dates and default discount parameters.

---

## 14. Phase 6: Inspections, Housekeeping & Medical Records (MRD)

1. **Inspections & Compliance Records:**
   * Compliance records distinguish between `inspection` (audits, NABH, fire safety, pollution control) and `licence` (statutory registrations, BMW certificates, AERB).
   * Sequential numbering utilizes `INS-` for inspections (annual FY reset) and `LIC-` for licenses.
   * Action items for remediation are stored directly in the `tasks` table with `task_type = 'inspection_action'`, linked to the source inspection via `source_type = 'compliance_record'` and `source_id`.
   * Closing an inspection (`POST /compliance/:id/close`) requires administrative review of open remedial tasks.
   * Statutory licence tracking includes reminder thresholds (`reminder_days = [30, 7, 1]`) to proactively alert management prior to expiration.
   * Document attachments and photos are appended to the `attachments` JSON array and exported to Excel or printable PDF reports.

2. **Housekeeping & Bed Turnaround:**
   * Tasks are unified under the `tasks` table across `housekeeping`, `inspection_action`, `mrd_deficiency`, and `other`.
   * When a patient is discharged, the reception/nursing workflow calls `POST /housekeeping/bed-released`:
     - Atomically transitions the bed location's status to `cleaning`.
     - Automatically generates a terminal cleaning task (`TSK-XXXXXX`) assigned to housekeeping staff.
   * Task lifecycle progresses through `pending` $\rightarrow$ `in_progress` $\rightarrow$ `done` $\rightarrow$ `verified`.
   * When a cleaning task is completed (`POST /tasks/:id/done`) or verified (`POST /tasks/:id/verify`), the linked bed status automatically transitions to `available`.
   * Photo proof and supervisor notes can be attached via `POST /tasks/:id/proof`.
   * Housekeeping reports compute real-time metrics including total tasks, cleaning bed backlog, and average turnaround time (in minutes).

3. **Medical Records (MRD):**
   * Stored under the `mrd_entries` table with auto numbering `MRD-XXXXX`.
   * **Restricted Case Guard (MLC, VIP):** Restricted records have `restricted = true`. In list and detail views, sensitive clinical details in `data` are automatically masked (`{ _restricted: true }`) unless unlocked via `POST /mrd/:id/open` with a mandatory legal/audit justification reason, which is permanently logged in `audit_logs`.
   * **Discharge File Audit & Deficiency Chasing:** Discharge file checks track incomplete charts. Missing items trigger `POST /mrd/:id/deficiency`, which updates file status to `incomplete` and generates a remediation task in the `tasks` table (`task_type = 'mrd_deficiency'`) assigned to the responsible doctor or nurse.
   * **Statutory Certificates:** Supports issuance and formatted PDF generation (`pdfkit`) for medical certificates, fitness certificates, injury/MLC certificates, and cause of death (MCCD).
   * **Record Copy Release & Legal Registers:** Full tracking of external record copy requests (patients, insurers, police, courts) with formal release audit, alongside Excel export for municipal birth, death, and MLC registers.

---

## 15. Store & Purchase Architecture (Phase 7)

1. **Item Master Catalog (`items`):**
   * All central store consumables, surgical supplies, lab reagents, linen, implants, and equipment spares live in `items` with `item_type = 'store'`. Future pharmacy medications use `item_type = 'drug'`.
   * Enforces unique item codes within each hospital (`UNIQUE (hospital_id, code)`).
   * Supports pack conversions (`pack: { unit: 'box', factor: 50 }`), HSN, GST, reorder levels, min/max thresholds, and batch/expiry tracking toggles.
   * Excel export available via `GET /api/v1/hospital/store/items/export`.

2. **Supplier Master (`parties`):**
   * Reuses the existing `parties` table with `party_type = 'supplier'` (as declared in the Part T3 schema).
   * Stores GSTIN, contacts, payment terms (`attributes.payment_terms`), and supplier performance ratings.

3. **Requisitions, PO, & Procurement Flow (`stock_documents`):**
   * Requisitions generate sequence `REQ-XXXXX` and undergo draft $\rightarrow$ submitted $\rightarrow$ approved/rejected lifecycle.
   * Purchase Orders generate sequence `PO-XXXXX`, calculate line-item GST and document subtotals/tax/total amounts, transition draft $\rightarrow$ submitted $\rightarrow$ approved, generate printable PDF orders (`pdfkit`), and email PDFs directly to vendor sales emails.
   * Goods Received Notes (GRN) generate sequence `GRN-XXXXX`. Upon creation, GRN automatically records immutable positive entries in `stock_movements` (+qty and +freeQty), updates the supplier invoice details, and transitions linked PO status to `received` or `partially_received`.
   * Printable GRN PDF receipts with receiver signature blocks available at `GET /api/v1/hospital/store/grn/:id/print`.

4. **Stock Issue, Return, Adjustment & Inter-store Transfer:**
   * **Stock Issue Safeguard:** Before issuing stock to departments or wards, the system verifies available stock in `stock_movements` for the requested location and batch. If requested > available, returns `400 INSUFFICIENT_STOCK`. Successful issues generate negative movements (`-qty`).
   * **Stock Returns:** Handles return to store (`+qty` in destination store) and return to supplier (`-qty` with pre-check).
   * **Stock Adjustments & Transfers:** Adjustments record damage, expiration, or write-offs. Inter-store transfers deduct from source (`transfer_out`) and credit to destination store (`transfer_in`) in an atomic transaction.
   * **Physical Inventory Audit:** Records system vs counted stock. Lines with non-zero variances automatically post compensating movements in `stock_movements`.

5. **Stock Balances View & Analytics:**
   * Queries the PostgreSQL view `stock_balances` (`hospital_id, item_id, location_id, batch_no, expiry_date, SUM(qty)`) joined with `items` and `locations`.
   * Provides real-time reorder alerts (`currentStock <= reorderLevel`), near-expiry batch monitoring (`GET /store/near-expiry?days=N`), inventory valuation in INR (`GET /store/valuation`), and Excel export (`GET /store/balances/export`).

---

## 16. Dashboard, Reports, Subscription, Support, Audit & Jobs Architecture (Phase 8)

1. **Dashboard Aggregations (`/api/v1/hospital/dashboard`):**
   * Real-time tenant operational metrics: total/available/occupied/cleaning bed counts with occupancy percentage.
   * Cleaning backlog monitor identifying beds in `cleaning` status with elapsed turnaround minutes against target SLAs.
   * Pending approval queue count grouped by approval type (e.g. `po_approval`, `discount`, `refund`).
   * Overdue operational tasks count (`tasks` due before now and not verified/done).
   * Package limits vs current utilization (`users`, `beds`, `branches`).
   * Clinical and financial placeholders (`dailyOpd`, `dailyIpdAdmissions`, `dailyRevenueInr`) return `{ notConnected: true }` until clinical and billing modules are linked.

2. **Reporting Engine (`/api/v1/hospital/reports`):**
   * 11 comprehensive report categories:
     - `hospital`: Bed occupancy and census summary.
     - `financial`: Revenue, outstanding, discount metrics with `notConnected: true` fallback.
     - `doctors`: Doctor OPD schedule and target progress summary.
     - `clinical_quality`: Cleanliness and inspection scores.
     - `pharmacy`: Dispensing telemetry placeholder.
     - `lab_radiology`: Diagnostic order telemetry placeholder.
     - `inspections`: Audit scores and open non-conformance actions.
     - `store`: Inventory valuation, low stock items, and near-expiry count.
     - `hr`: Active headcount by role and staff departing in next 30 days.
     - `marketing`: Referral coupon performance and redemption count.
     - `package_usage`: Package plan entitlements, user/bed/branch limits, and current utilization.
   * Multi-format export: Excel (`exceljs`) via `GET /reports/:category/export` and PDF (`pdfkit`) via `GET /reports/:category/print`.
   * Automated email schedules configured in `hospital_settings` section `notifications`.

3. **Audit Log Inspection (`/api/v1/hospital/audit`):**
   * Tenant-isolated read-only viewer over `audit_logs` where `hospital_id = current_tenant`.
   * Supports filtering by `action`, `user_id`, date range (`from`, `to`), and full pagination.
   * Export full tenant audit trail to Excel (`GET /audit/export`).

4. **Subscription & Support Portal (`/api/v1/hospital/subscription` & `/api/v1/hospital/support`):**
   * Entitlements viewer displaying active plan details, user/bed/branch caps, add-ons, and role count breakdown.
   * Upgrade request ticketing (`POST /subscription/upgrade-request`) creating formal support tickets for platform operations.
   * Invoices viewer (`GET /subscription/invoices`) retrieving hospital billing invoices, with PDF receipt downloads (`GET /subscription/invoices/:id/pdf`).
   * Technical and operational support tickets (`POST /support/tickets`, `GET /support/tickets`, `POST /support/tickets/:id/messages`) with automated SLA target calculation (critical: 4h, high: 8h, medium/low: 24h).
   * System maintenance and platform announcements feed (`GET /support/announcements`).

5. **In-App Notifications (`/api/v1/hospital/notifications`):**
   * Staff notification inbox (`notifications` table) with unread badge count (`GET /notifications/unread-count`).
   * Read state management (`PATCH /notifications/:id/read`, `POST /notifications/read-all`).
   * Preference storage in `hospital_settings` section `notifications` for user alerting preferences.

6. **Scheduled Background Jobs (`src/jobs/hospital/`):**
   * Registered in `src/jobs/hospital/index.ts` with node-cron runners:
     - `hospital-sla-housekeeping`: Runs every 15 min; sends reminders for pending approvals waiting > 2 hours, and flags beds stuck in cleaning status beyond SLA.
     - `hospital-statutory-expiries`: Daily at 06:00; checks statutory license expiries, staff council registration expiries, and overdue audit CAPA tasks.
     - `hospital-reorder-expiry-stock`: Daily at 07:00; inspects `stock_balances` for stock under reorder level and batches expiring within 30 days, dispatching store manager alerts.
     - `hospital-daily-census-revenue`: Daily at 23:55; takes midnight bed occupancy census and appends 30-day historical snapshot in `hospital_settings` section `live_tracking`.
     - `hospital-daily-bed-charges`: Daily at 00:00; evaluates midnight bed retention for admitted patients and logs daily bed charge telemetry.
     - `hospital-doctor-target-rollover`: Monthly on 1st at 00:01; archives previous month's target achievement and rolls over targets.
     - `hospital-hr-exit-deactivation`: Daily; detects staff reaching `exit_date` and automatically deactivates user accounts and revokes refresh tokens.

