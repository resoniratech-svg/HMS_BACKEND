# Gap Analysis: HR Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **HR Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend platform currently comprises:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items (ICD-10, drug schedules, tariff templates), global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms, stores), clinical and administrative departments, hospital settings (counters, escalation matrices, clinical rules, pharmacy rules, numbering), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules (discount limits, pricing rules, doctor payout rules), approvals, coupons, compliance records, tasks, MRD entries, items (catalogs), stock documents, stock movements, and notifications. Users possess `role`, `sub_role`, `department_id`, `branch_id`, `profile.clinical` (council registration number and expiry), and `exit_date`.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins, referral data including employee referrals), encounter locations (bed occupancy, transfer tracking), service orders, charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes, diagnoses, allergies, medication orders, observations, surgeries, handovers, alerts, favourites, last viewed, access grants, duty roster (`duty_roster`), and doctor payer queries.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, controlled drug register, ward indents, returns, and witness verification.
6. **Laboratory and Radiology Portals:** Diagnostic specimen/study execution, lab results/reports, QC runs, blood bank, PACS links, diagnostic equipment, and partner costs.
7. **Pharmacy Portal Layer (2 tables: `dispensations`, `drug_recalls`):** Outpatient dispensing, OTC/walk-in billing, IPD ward medication supplies, pharmacy shift cash drawers, GRN supplier invoices, and batch recall workflows.
8. **Accounts Portal Layer (5 tables: `payer_cases`, `payer_invoices`, `payments_out`, `bank_items`, `account_closes`):** Insurance/TPA claims, scheme pre-auths, corporate billing, bill verification, main cash ledger, disbursements (`payments_out`), bank reconciliation, tax registers, and financial month closes.

The **HR Portal** serves as the workforce governance, compliance, rostering, attendance, and payroll nerve center of the hospital. It oversees:
- Comprehensive employee records for all hospital staff (clinical and non-clinical, with or without system logins).
- Professional credential tracking (medical, nursing, pharmacy councils, radiation safety certifications) with automated clinical writing suspension upon expiry.
- Hiring and recruitment pipeline (job openings, candidate stages, interviews, salary offers, letter generation, candidate-to-employee onboarding).
- Enterprise **Duty Roster** and **On-Call Rota** engine (taking over from temporary Hospital Admin roster editing) governing ward bed coverage, ICU ratios, duty doctors, emergency coverage, and multi-departmental shift assignments.
- Leave management, approvals, holiday calendars, roster conflict resolution, and clinical care delegation.
- Daily attendance aggregation (biometric/face device imports, manual entry, mobile punch), regularisations, and month-end attendance locking.
- Monthly staff payroll computation with exact Decimal precision (LOP proration, allowances, PF, ESI, Professional Tax, TDS, advance recovery), preview adjustments, approval, and seamless handover to Accounts (`payments_out`) for disbursement and subsequent payslip release.
- Staff exit lifecycle, notice periods, open responsibilities clearance (patients, ledgers, nurse duties, handovers), automated exit-day login deactivation, and full-and-final settlement.
- Staff Self-Service (`/api/v1/hospital/me/hr`) enabling all hospital personnel to view rosters, request swaps, apply for leave, monitor attendance, download payslips, upload renewed credentials, and submit resignations.

To preserve architectural purity, prevent table bloat, and strictly comply with the **7-Table Rule (PART T3.2)**, exactly 7 new tables are created:
1. `employees` (Master employee records, encrypted personal/bank/statutory data, salary history, credentials, documents)
2. `job_openings` (Recruitment positions, requirements, salary ranges, status)
3. `candidates` (Applicant tracking, interview rounds, offers, joining link)
4. `leave_requests` (Leave applications, approvals, roster conflict mapping, clinical delegation)
5. `attendance` (Daily attendance records, punches, late/overtime/night flags, regularisations, month lock)
6. `payroll_runs` (Monthly payroll cycles, totals, approval states, Accounts link)
7. `payslips` (Immutable payslips, earnings/deductions breakdown, YTD figures, bank snapshot, release status)

All other HR workflows leverage targeted, non-breaking schema enhancements to existing tables (`duty_roster`, `users`, `approvals`, `payments_out`, `hospital_settings`, and `templates`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for HR Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4/5, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22, `btree_gist` extension | Multi-tenant RLS, type-safe queries, relational integrity, raw SQL exclusion constraints for shift overlap prevention. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Ensures suspended tenant hospitals cannot run payroll, modify rosters, or alter employee records. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Sub-Role Enforcement** | `src/modules/hospital/hr/common/hrAuthorize.ts` (to build) | Enforces sub-roles: `hr_executive`, `roster_manager`, `payroll_officer`, and Hospital Admin fallback. |
| **Data Scope Protection** | `src/modules/hospital/hr/common/hrDataScope.ts` (to build) | Shields sensitive statutory/bank/salary fields; decrypts and unmasks exclusively for authorized HR roles / self, with mandatory audit logging. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes employees, job openings, rosters, holiday calendars, and payroll runs to branch locations. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for viewing protected data, credential verification, roster publication/overrides, leave decisions, attendance unlock, payroll approval/rerun, and exit settlements. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`employee_code`, `opening_no`, `request_no`). |
| **Field-Level Encryption** | `src/utils/crypto.ts` (`encryptSecret`, `decryptSecret`, `maskSecret`) | AES-256-GCM encryption for Aadhaar, PAN, UAN, PF, ESI, bank account numbers, and salary components at rest. |
| **Date & IST Utilities** | `src/utils/dates.ts` (`Asia/Kolkata`) | Timezone-aware date calculations for shifts, attendance, late grace periods, and monthly payroll periods. |
| **Decimal Precision** | `src/modules/hospital/accounts/common/decimalHelper.ts` (`Prisma.Decimal`) | Exact currency arithmetic for payroll earnings, deductions, PF ceilings, ESI thresholds, PT slabs, and F&F settlements without floating-point errors. |
| **Shared Duty Roster** | `src/modules/hospital/clinical/duty-roster/` | Enterprise roster engine; extended to read `status = 'published'` and `absent = false` across doctor, nurse, and clinical modules. |
| **Notifications Service** | `src/modules/hospital/notifications/` | Real-time notifications for roster publish, shift swaps, leave approvals, credential expirations, and payslip releases. |
| **Approvals Engine** | `src/modules/hospital/approvals/` (`approvals` table) | Shared approval workflow for roster swaps, roster overrides, salary advances, payroll runs, long leave, and exit settlements. |
| **Accounts Payables** | `src/modules/hospital/accounts/payments-out/` (`payments_out` table) | Handover of monthly salary batches (`salary_batch`) and staff settlements (`employee_settlement`) to Accounts for disbursement. |
| **PDF Generation** | `pdfkit`, `src/utils/pdf.ts` | Generation of payslips, offer letters, appointment letters, relieving letters, experience letters, and duty roster printouts. |
| **Excel & CSV Processing** | `exceljs` | Bulk employee import, attendance device logs import, statutory PF/ESI/PT/TDS exports, and bank transfer sheets. |
| **Job Scheduling** | `src/jobs/index.ts`, `node-cron` (`Asia/Kolkata`) | Automated scheduled tasks: 15-min gap checks, daily attendance aggregation, daily credential expiry sync, exit deactivations, and payroll reminders. |

---

## 3. HR Role, Sub-Roles & Access Boundaries

### 3.1 HR Roles & Sub-Roles (PART B, PART T2)
* **Primary Role Code:** `hr`
* **Sub-Roles:**
  * `hr_executive`: Manages employee records, document uploads, credential verification, hiring pipeline (openings, candidates, interviews, offers, joining), leave approvals (if configured), exit checklists, and employee referral histories.
  * `roster_manager`: Oversees duty roster creation, rotation templates, shift assignments, checks engine execution, roster publication, on-call rota, swap approvals, coverage monitoring, and gap resolution. May be granted to nursing superintendents and clinical department heads via module access.
  * `payroll_officer`: Controls salary structures, salary advance approvals, attendance locking/unlocking, monthly payroll runs, payslip adjustments, statutory reports (PF, ESI, PT, TDS), bank sheet generation, and full-and-final settlement calculations.
* **Hospital Admin:** Possesses full administrative oversight across all HR modules; creates system user logins upon HR's request.

### 3.2 Operational Boundaries (What HR CANNOT Do - PART B, Rule C1, C6, C7, G9)
1. **No User Login Creation:** HR cannot create or modify system logins, user passwords, or system module permissions directly. HR creates "Login Requests" (generating notifications and administrative tasks for the Hospital Admin).
2. **No Clinical Access:** HR staff cannot view patient clinical charts, doctor progress notes, medication orders, diagnostic results, or medical records (strictly shielded).
3. **No Financial Disbursements:** HR computes payroll and settlements, but **cannot disburse money**. All payouts are routed to the Accounts Portal via `payments_out` vouchers.
4. **No Price/Billing Modifications:** HR cannot view or alter hospital tariffs, service prices, patient bills, or counter cash ledgers.
5. **No Self-Approvals:** Staff members cannot approve their own leave, swap requests, salary advances, or exit settlements.

### 3.3 Staff Self-Service Boundaries (`/api/v1/hospital/me/hr`)
* Available to **every authenticated hospital user** regardless of primary role (doctors, nurses, technicians, receptionists, pharmacists, housekeeping).
* Strictly scoped to the authenticated user's linked employee record (`employees.user_id = req.user.id`).
* Staff can view their personal profile (with masked sensitive fields), view their duty roster and on-call assignments, request shift swaps, apply for and cancel leave, view attendance records and submit regularisations, download released payslips in PDF format, upload renewed credential certificates, and submit resignations.

---

## 4. Module-by-Module Gap Analysis (Modules 1 - 12)

### 4.1 Module 1: Dashboard (`GET /api/v1/hospital/hr/dashboard`)
* **Existing State:** Generic hospital dashboard exists (`src/modules/hospital/dashboard/`), showing clinical census, revenue, and bed occupancy. No HR-specific metrics.
* **Gaps to Address:** Build HR dashboard aggregating:
  * Headcount breakdown by role, department, branch, and employment type.
  * Live staffing metrics: staff on duty now (from `on_duty_now_view`), absent today, on leave today.
  * Operational alerts: roster gaps in the next 7 days, ward nurse ratio breaches, pending swap requests, pending leave requests.
  * Compliance metrics: credentials expiring within 30 days and expired credentials.
  * Recruitment metrics: open job openings, candidates in interview/offer stages, joinings scheduled for the current week.
  * Exit tracking: employees serving notice periods and exits scheduled for today.
  * Payroll status for current month: attendance locked status, payroll run state (`draft`, `approved`, `sent_to_accounts`, `paid`, `payslips_released`).

### 4.2 Module 2: Employees (`/api/v1/hospital/hr/employees`)
* **Existing State:** `users` table tracks system users with basic `role`, `sub_role`, `department_id`, `branch_id`, `employee_code`, and `profile` JSON. Non-login staff (attendants, drivers, housekeeping without app access) have no structured representation. No salary history, statutory documents, emergency contacts, or structured bank data.
* **Gaps to Address:**
  * Implement `employees` table decoupling human workforce identity from software user accounts (`user_id` is optional and nullable).
  * Field-level encryption for PAN, Aadhaar, UAN, PF, ESI, bank account numbers, and IFSC (`statutory_enc`, `bank_enc`).
  * Structured JSONB fields: `personal`, `job` (eligible areas, clinical skills like `icu_trained`, `ot_trained`), `salary` history, `advances`, `credentials`, `trainings`, `documents`, `leave_entitlements`, and `history`.
  * Implement `GET /employees/:id/protected` and `PUT /employees/:id/protected` with strict `hrDataScope` middleware, decrypting values exclusively for `payroll_officer`, `hr_executive`, or the employee themself, while logging each view in `audit_logs`.
  * Support employee bulk import via Excel (`POST /employees/import` and `/confirm`) using `exceljs`.
  * Staff without logins: allow full rostering, attendance tracking, and payroll processing.
  * Login Request workflow: `POST /employees/:id/login-request` creates an Admin task and notification specifying role, sub-role, department, and branch.
  * Employee Referral Tracking: `GET /employees/:id/referrals` queries `encounters` and `patients` where referral type is `employee` and referral ID matches the linked user ID.

### 4.3 Module 3: Credentials & Training (`/api/v1/hospital/hr/credentials`, `/trainings`)
* **Existing State:** `users.profile.clinical` holds registration number and expiry, checked during doctor prescriptions and nurse administrations. No automated renewal workflow, document storage, verification audit, or multi-credential support (AERB, PC-PNDT, BLS, ACLS, fire safety).
* **Gaps to Address:**
  * Implement structured credential tracking in `employees.credentials` (type, registration number, state council/issuing body, issue date, expiry date, certificate document, verification status, verified by, verified at).
  * Single Source of Truth Synchronization: When HR verifies a credential (`POST /credentials/:credId/verify`), synchronize `registration_no` and `registration_expiry` directly to `users.profile.clinical` for linked accounts, lifting any active writing suspensions.
  * Automated Daily Credential Job: Daily at 06:00 IST, scan credentials expiring in 30, 7, and 1 days; flag expired credentials, update `users.profile.clinical` with expired status, suspend clinical writing, and dispatch alerts to the employee, HR, Admin, and Department Head.
  * Training Module: Track mandatory clinical and safety certifications (`BLS`, `ACLS`, `PALS`, `Fire Safety`, `Infection Control`, `NABH SOPs`) in `employees.trainings`, identifying overdue and upcoming renewals via `GET /trainings/due`.

### 4.4 Module 4: Hiring & Recruitment (`/api/v1/hospital/hr/hiring/openings`, `/hiring/candidates`)
* **Existing State:** No hiring or applicant tracking tables exist in the codebase.
* **Gaps to Address:**
  * Implement `job_openings` table: position title, opening number (`JOB-XXXXX`), department, branch, post count, employment type, requirements (qualifications, council registration needed), salary range, and approval workflow (requested by HOD, approved by Admin).
  * Implement `candidates` table: candidate profile, opening linkage, recruitment source (ad, referral, agency, walk-in), resume storage, interview schedule and evaluation scoring (`interviews` JSONB), offer tracking, and lifecycle stage transitions (`applied` -> `shortlisted` -> `interview_scheduled` -> `interviewed` -> `selected` -> `offered` -> `offer_accepted` -> `joined` / `rejected` / `withdrawn`).
  * Offer Letter Generation: `POST /api/v1/hospital/hr/hiring/candidates/:id/offer` renders a customized PDF using hospital template `OFFER_LETTER` with dynamic salary and joining date placeholders.
  * Onboarding to Employee: `POST /api/v1/hospital/hr/hiring/candidates/onboard` automatically creates an `employees` record from candidate details, initializes joining checklist items, and dispatches a Login Request to the Hospital Admin.

### 4.5 Module 5: Duty Roster (`/api/v1/hospital/hr/roster`, `/swaps`)
* **Existing State:** Temporary `duty_roster` table in clinical module (`src/modules/hospital/clinical/duty-roster/`) managed by Admin (`hospitalAuthorize('setup', 'edit')`). Table stores basic shift assignments with `status = 'planned'`, keyed by `user_id` only, without exclusion constraints, gap analysis, coverage rules, absence handling, or replacement links.
* **Gaps to Address:**
  * Upgrade `duty_roster`: Add `employee_id` (enabling rostering of non-login staff), nullable `user_id`, `area_type` (15 supported hospital zones: `ward`, `icu`, `nicu`, `ot`, `emergency`, `opd`, `reception`, `pharmacy`, `lab`, `radiology`, `accounts`, `mod`, `it`, `housekeeping`, `other`), `area_ids` array, `duty_kind` (`shift`, `on_call`, `backup_on_call`), `period_key`, `published_at`, `published_by`, `absent`, `absent_reason`, `replaced_by_id`, `override_reason`, and `history`.
  * Replace `UNIQUE (user_id, starts_at)` with PostgreSQL `btree_gist` exclusion constraint:
    `EXCLUDE USING gist (employee_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('draft','published') AND absent = false)`
  * Roster Validation Rules Engine (`POST /roster/check`): Pure validation engine verifying:
    1. Nurse-to-bed ratios for wards based on licensed bed count or live bed occupancy (`hospital_settings.hr.occupancy_nurse_ratio_rule`).
    2. ICU/NICU 1:1 or 1:2 strict staffing ratios.
    3. Minimum duty doctors per ward group and emergency room coverage.
    4. Employee eligibility (`employees.job.eligible_areas`, skills e.g., `icu_trained`, `ot_trained`).
    5. Valid clinical council registration on shift date.
    6. Approved leave conflict detection.
    7. Overlapping shift prevention.
    8. Minimum rest hours between consecutive shifts (e.g. 11 hours).
    9. Maximum consecutive night shifts limit (e.g. max 3 nights).
    10. Maximum weekly working hours limit (e.g. max 48 hours).
    11. Weekly off pattern conformity.
  * Suggestion Engine (`POST /roster/suggest`): Ranks eligible, credentialed, available staff members by fewest rostered hours in the period to fill uncovered gaps.
  * Publication Workflow (`POST /roster/publish`): Transitions draft shifts to `published`, timestamps publication, notifies rostered employees, and updates `on_duty_now_view`.
  * Absence & Replacement: Marking staff absent generates a coverage gap alert to the Roster Manager and MOD; assigning a replacement creates a linked `replaced_by_id` published entry.
  * Shift Swaps: Employee A requests swap with B -> B accepts -> Roster Manager approves -> rules engine re-validates -> atomic shift reassignment in a database transaction.
  * Roster Views: `roster_coverage_view` computing required vs assigned vs absent staff across shifts; printable PDF ward rosters and Excel export.

### 4.6 Module 6: On-Call Rota (`/api/v1/hospital/hr/oncall`)
* **Existing State:** Basic boolean `on_call` flag on `duty_roster` rows. No speciality-specific rota, backup consultant tracking, or dedicated escalation integration.
* **Gaps to Address:**
  * Manage on-call rosters by clinical speciality (`surgery`, `medicine`, `pediatrics`, `obstetrics`, `anesthesia`, `cardiology`, `radiology`, `orthopedics`, `pathology`).
  * Distinguish `duty_kind` between primary `on_call` and `backup_on_call`.
  * Real-time endpoint `GET /oncall/now?speciality=` consumed by clinical escalation matrices and emergency triage desks.
  * Support on-call shift swaps with administrative approval.

### 4.7 Module 7: Leave Management (`/api/v1/hospital/hr/leave`)
* **Existing State:** No leave tracking tables or policies in the codebase.
* **Gaps to Address:**
  * Implement `leave_requests` table: employee reference, leave type (casual, sick, earned/privilege, maternity, paternity, compensatory off, leave without pay, duty leave), date range, half-day specifier, total days, reason, medical certificate attachment, handover delegation target, status, and approval chain.
  * Leave Balances Engine (`GET /leave/balances`): Computes balance = $\text{entitlement} + \text{carried} - \text{approved}$.
  * Roster Conflict Resolution: On leave approval, automatically detect all published roster entries within the leave window, flag conflicts, mark entries absent with reason `'leave'`, and notify the Roster Manager to assign replacements.
  * Clinical Delegation: When a doctor's leave is approved, if a `handover_to` doctor is specified, automatically create an `access_grants` delegation record granting cross-cover access to the handover doctor for admitted patients.
  * Holiday Calendars: Manage branch-specific annual holiday calendars via `hospital_settings.hr.holiday_calendars`.

### 4.8 Module 8: Attendance Management (`/api/v1/hospital/hr/attendance`)
* **Existing State:** No attendance or biometric punch tracking exists.
* **Gaps to Address:**
  * Implement `attendance` table: daily record per employee per work date, roster links, punch logs (`punches` JSONB: timestamp, source `device`/`mobile`/`manual`, device ID, location coordinates), `first_in`, `last_out`, attendance status (`present`, `late`, `early_leave`, `absent`, `leave`, `weekly_off`, `holiday`, `on_duty`, `half_day`), `late_minutes`, `overtime_minutes`, `night_shift` boolean, `on_call_count`, regularisation workflow, and `locked` flag.
  * Biometric Device Ingestion (`POST /attendance/device-import`): Authenticated via hashed per-hospital device key stored in `hospital_settings.hr.device_keys`, with optional IP allowlisting.
  * Daily Attendance Build Job (Daily 00:30 IST): Matches raw punches against published duty roster shifts, applying configurable grace periods (e.g. 15 minutes late grace), evaluating overtime thresholds, identifying night shifts, and accounting for approved leave and holidays.
  * Regularisation: Staff request punch adjustments via self-service; HOD/HR reviews and approves.
  * Month Lock Guard: `POST /attendance/lock` locks all records for a branch/month prior to payroll execution. Locked attendance cannot be modified without an authorized unlock with an audited reason.

### 4.9 Module 9: Payroll Management (`/api/v1/hospital/hr/payroll`)
* **Existing State:** Accounts module manages disbursements (`payments_out` with `payee_type = 'salary_batch'`), but no salary structures, LOP calculations, statutory deductions, or payslip generation exist.
* **Gaps to Address:**
  * Salary Structures: Stored in `employees.salary` with versioned history, earnings (Basic, HRA, Conveyance, Special Allowance, Medical), deductions (PF, ESI, Professional Tax, TDS, Advance Recovery), and CTC.
  * Salary Advances: `POST /payroll/advances` creates an advance approval; upon approval and payment by Accounts, tracks monthly recovery deductions against employee pay.
  * Payroll Calculation Engine (`POST /payroll/runs`):
    1. Validates that attendance is locked for the target month.
    2. Calculates calendar days and Loss-of-Pay (LOP) days (unapproved absences, leave without pay, half-day deductions).
    3. Prorates basic and fixed earnings: $\text{prorated} = \text{amount} \times \frac{\text{payable\_days}}{\text{days\_in\_month}}$.
    4. Computes attendance-driven allowances (overtime hourly pay, night shift allowances, on-call allowances).
    5. Computes statutory deductions:
       - EPF: 12% of PF wage (Basic + DA), subject to statutory wage ceiling (Rs 15,000) or actuals per hospital policy.
       - ESI: 0.75% of gross wages if gross $\le$ Rs 21,000; employer contribution 3.25%.
       - Professional Tax (PT): Evaluates state-specific income slabs.
       - TDS: Applies declared/projected monthly income tax deduction.
       - Advance Recovery: Deducts monthly recovery installment, reducing outstanding balance.
    6. Generates draft `payslips` with comprehensive earnings, deductions, gross, net pay, employer contributions, and masked bank snapshots.
  * Adjustments & Approval: Payroll officer can adjust draft lines with audit reasons; formal approval locks the run.
  * Handover to Accounts: `POST /payroll/runs/:id/send-to-accounts` creates a `payments_out` record with `payee_type = 'salary_batch'`, linking `payroll_run_id` and net disbursement statement.
  * Post-Payment Release: When Accounts marks the payment voucher `paid`, HR executes `POST /payroll/runs/:id/release-payslips`, generating PDF payslips and dispatching `PAYSLIP_AVAILABLE` notifications.
  * Statutory & Bank Exports: Excel/CSV exports for EPFO ECR, ESIC monthly return, State PT return, Form 24Q TDS summary, and Bank NEFT/RTGS batch transfer sheets.

### 4.10 Module 10: Exits & Full and Final Settlement (`/api/v1/hospital/hr/exits`)
* **Existing State:** `users.exit_date` exists, and a basic background job (`hrExitDeactivation.ts`) deactivates users whose `exit_date` has passed. No resignation tracking, notice period governance, clearance checklist, or full-and-final settlement accounting.
* **Gaps to Address:**
  * Resignation & Notice Period: Track resignation submission, notice period days, requested last working day, and approved last working day in `employees.exit`.
  * Open Responsibilities Clearance Guard (`GET /api/v1/hospital/hr/exits/:id/responsibilities`): Strictly queries:
    1. Active admitted inpatient encounters under doctor's care (`encounters.doctor_user_id`).
    2. Active clinical care team assignments.
    3. Open cash ledgers at reception/pharmacy (`cash_ledgers.status = 'open'`).
    4. Active inpatient nurse bed assignments (`nurse_assignments.status = 'active'`).
    5. Pending clinical handovers requiring co-signature or completion.
    6. Future published duty roster shifts.
    * Invariant: Exit completion is blocked until all responsibilities are resolved or transferred.
  * Exit Clearance Checklist: Track asset return (ID card, keys, scrubs, IT devices, pharmacy access tokens).
  * Full and Final (F&F) Settlement: Computes earned salary for final days, leave encashment (earned leave balance $\times$ daily basic rate), statutory gratuity (if service $\ge$ 5 years), notice shortfall recovery, and advance loan balance deduction -> transfers net voucher to Accounts via `payments_out` (`payee_type = 'employee_settlement'`).
  * Automated Deactivation Job: Daily at 23:59 IST, deactivate user logins reaching approved last working day, cancel future roster entries, and alert Hospital Admin.
  * Statutory Service Letters: Generate customized `RELIEVING_LETTER` and `EXPERIENCE_LETTER` PDFs from hospital templates.

### 4.11 Module 11: Reports & Analytics (`/api/v1/hospital/hr/reports`)
* **Existing State:** General hospital reports exist in `src/modules/hospital/reports/`.
* **Gaps to Address:** Build specialized HR analytical reports with Excel/PDF export:
  * Headcount Report (by role, department, branch, employment type, gender, tenure).
  * Attrition & Retention Report (joiners vs leavers, turnover rate, exit reasons).
  * Roster Coverage & Gap Analysis (uncovered shifts, emergency cover, overtime trends).
  * Staffing Ratio Breaches (ward nurse-to-bed and ICU ratio violations).
  * Overtime & Night Shift Burden Report (fatigue index, high overtime staff).
  * Attendance & Punctuality Summary (late marks, early exits, absenteeism).
  * Leave Liability & Balance Report (taken vs carried forward vs encashable).
  * Credential & Compliance Audit (expiring council registrations, missing certifications).
  * Training Completion & Due Matrix.
  * Hiring Pipeline & Recruitment Velocity Report.
  * Departmental Payroll Cost & Statutory Contribution Summary.
  * Employee Patient Referral Incentive Report.

### 4.12 Module 12: HR Settings (`/api/v1/hospital/hr/settings`)
* **Existing State:** `hospital_settings` holds sections `counters`, `billing`, `clinical_rules`, `pharmacy`, etc.
* **Gaps to Address:** Add section `'hr'` to `hospital_settings` encapsulating:
  * Leave types, annual entitlement rules, carry-forward limits, encashment eligibility.
  * Branch holiday calendars.
  * Duty roster constraints (minimum rest hours, max consecutive nights, max weekly hours, occupancy ratio rule).
  * Rotation templates (standard rotating shift patterns).
  * Approval hierarchy configuration (leave, swaps, advances, payroll runs).
  * Salary components master and statutory parameters (PF admin rates, ESI thresholds, state PT slabs, TDS deduction regime, gratuity eligibility).
  * Notice periods per employment category (permanent, probation, contract, consultant).
  * Departmental exit checklist items.
  * Template identifiers for offer, appointment, relieving, and experience letters.
  * Biometric attendance device keys and endpoint IP allowlists.
  * Attendance rules: late grace minutes, half-day work thresholds, overtime qualification rules, shift and on-call allowance rates.

---

## 5. End-to-End HR Flows Gap Analysis (Flows F1 - F13)

| Flow Code | Business Workflow | Required Modules & Interactions | Gap Resolution Strategy |
|---|---|---|---|
| **F1** | New Nurse Joining | Hiring -> Candidate -> Joining Checklist -> Employee -> Admin Login Request -> Credential Verification -> Roster Assignment | Candidate stage transitions to `joined`. Creates `employees` record. Emits Admin notification + task for user account creation. HR verifies nursing council registration, synchronizing `users.profile.clinical`. Nurse becomes available for ward rostering. |
| **F2** | Monthly Roster Build & Publish | Roster Engine -> Template Copy -> Constraints Check -> Suggestion Engine -> Publication -> Live Coverage | Roster Manager loads previous month's schedule or applies rotation template. System checks nurse ratios, doctor presence, rest hours, and credentials. Gaps filled via suggestion engine. Publish triggers notifications to staff and exposes active shifts on `on_duty_now_view`. |
| **F3** | Night Shift Unplanned Absence | Nurse Marking Absent -> Coverage Gap -> Alert MOD/Roster Manager -> Replacement Assignment | Charge nurse/MOD marks absent with reason. Shift immediately shows as gap on dashboard. Alerts dispatched. Replacement nurse assigned; new published row linked via `replaced_by_id`. Live handovers and alerts redirect to replacement. |
| **F4** | Shift Swap Request | Self-Service Request -> Colleague Acceptance -> Roster Manager Approval -> Atomic Swap | Employee A initiates swap with B. B accepts via self-service. Roster Manager reviews. System verifies both employees' eligibility, credentials, rest hours, and leave status. Shifts swapped atomically in transaction. Both notified. |
| **F5** | On-Call Consultant Rota & Escalation | Speciality On-Call Rota -> Escalation Chain Resolution -> Emergency Triage | Speciality on-call consultant published. Clinical escalation engine and ER query `GET /oncall/now?speciality=Surgery` to direct emergency consults. Consultant swap updates live target immediately. |
| **F6** | Doctor Leave & Patient Delegation | Leave Request -> Doctor Handover Delegation -> Approval -> Roster Absent Marking -> Access Grant | Doctor applies for leave naming handover colleague. HOD approves. Affected roster shifts marked absent (reason `'leave'`). System automatically creates `access_grants` delegation, giving handover doctor temporary clinical chart access. |
| **F7** | Clinical Credential Expiry & Restoration | Daily Expiry Scan -> Clinical Writing Suspension -> Renewal Upload -> HR Verification -> Restoration | Daily job detects expired medical/nursing registration. Sets `users.profile.clinical.registration_expiry` to past, suspending prescription/administration rights (HTTP 403 `CREDENTIAL_INVALID`). Staff uploads renewal in self-service. HR verifies document; writing access restored immediately. |
| **F8** | Daily Attendance & Regularisation | Device Punches -> Daily Build -> Late/Overtime Calculation -> Regularisation Approval -> Month Lock | Biometric device pushes punches via authenticated webhook. Daily 00:30 job compares punches with roster shifts. Missing punches trigger self-service regularisation request. HOD approves. Payroll officer locks attendance at month-end. |
| **F9** | Monthly Payroll Execution | Attendance Lock -> Payable Days Calculation -> Allowances & Deductions -> Preview -> Accounts Handover -> Payslip Release | Payroll officer initiates run for locked month. System computes payable days, LOP, overtime/allowances, PF/ESI/PT/TDS deductions. Officer reviews and approves. Net salary batch transmitted to Accounts (`payments_out`). When Accounts marks paid, HR releases payslips to staff self-service. |
| **F10** | Staff Salary Advance | Advance Application -> Approval -> Accounts Payout -> Monthly Payroll Deduction | Staff requests advance. HOD/HR approves. Accounts disburses funds (`payments_out` with `payee_type = 'salary_advance'`). Advance record attached to employee; monthly payroll automatically recovers agreed monthly installment until balance zero. |
| **F11** | Staff Resignation & Full-and-Final | Resignation -> Notice Period -> Open Responsibilities Check -> Exit Checklist -> F&F Settlement -> Deactivation | Employee submits resignation. Notice period tracked. System audits open inpatient encounters, open ledgers, and future shifts; blocks exit completion until resolved. Asset clearance recorded. F&F settlement routed to Accounts. On exit date 23:59, login deactivated automatically. Relieving letter PDF generated. |
| **F12** | Employee Patient Referral Tracking | Reception Registration -> Employee UHID Link -> Referral History -> Incentive Reporting | Reception registers patient encounter with referral type `employee` linking staff member. Staff member's referral history displays patient encounter code and visit type (shielding clinical diagnoses). Monthly referral report generated for HR recognition. |
| **F13** | Staff Self-Service Experience | Unified Portal (`/me/hr`) -> Profile, Roster, Leave, Attendance, Payslips, Resignation | Any hospital employee accesses `/api/v1/hospital/me/hr`. Views own duty shifts and on-call dates. Submits swap or leave requests. Reviews daily punches and regularises missing check-outs. Downloads monthly PDF payslips. Uploads renewed council registrations. |

---

## 6. Functional Rules & Invariants (Rules G1 - G12)

| Rule # | Core Architectural Invariant | Enforcement & Verification Mechanism |
|---|---|---|
| **G1** | **Published Duty Roster as Single Source of Truth:** Only published, non-absent roster entries determine who is on duty. Published modifications take effect immediately. | `status = 'published'` AND `absent = false` enforced across `on_duty_now_view`, alerts escalation, handovers, nurse assignments, and doctor rounding. |
| **G2** | **Shift Overlap & Rest Rule Protection:** Staff cannot be rostered into overlapping shifts, while on approved leave, or below minimum rest hours. | PostgreSQL `btree_gist` exclusion constraint prevents temporal overlaps at database level. Service validation engine enforces rest hours and leave checks prior to draft creation and publication. |
| **G3** | **Statutory Registration Guard:** Clinical staff with expired council registration cannot be rostered into clinical duty without override, and their clinical writing is suspended automatically. | Pre-roster validation checks `registration_expiry >= shift_date`. Credential expiry job synchronizes `users.profile.clinical`, causing existing `requireClinicalCredential` middleware to return HTTP 403 `CREDENTIAL_INVALID`. |
| **G4** | **Staffing Ratios & Uncovered Shift Alerts:** Ward nurse-to-bed ratios and doctor coverage must meet hospital standards; gaps trigger alerts to Roster Manager and MOD. | 15-minute scheduled job and roster coverage view detect shifts starting within 2 hours having staffing deficits, dispatching immediate notifications. |
| **G5** | **Two-Party Shift Swap Validation:** Swaps require mutual employee consent followed by administrative approval, re-running all eligibility and rule checks. | Swap workflow uses `approvals` table (`approval_type = 'roster_swap'`). Execution atomically validates eligibility, rest hours, and leave before swapping employee IDs in a single database transaction. |
| **G6** | **Leave Balance Integrity & Roster Linkage:** Leave reduces balances only upon approval; approved leave automatically marks intersecting published shifts absent and records LOP days. | Transactional balance deduction on approval. System marks roster rows absent with reason `'leave'`. Unpaid leave directly feeds LOP days into payroll computation. |
| **G7** | **Attendance Lock Precondition for Payroll:** Attendance must be explicitly locked before payroll calculation; corrections post-approval require a re-run with audited reason. | Payroll run creation strictly verifies `attendance.locked = true` for the month/branch (HTTP 409 `ATTENDANCE_NOT_LOCKED`). Rerunning payroll supersedes previous draft with mandatory `rerun_reason`. |
| **G8** | **Accounts Payment Gating for Payslips:** Payslips cannot be released to employees until Accounts marks the salary batch paid. | Payslip release endpoint verifies `payroll_runs.status = 'paid'` and linked `payments_out.status = 'paid'` (HTTP 409 `NOT_PAID_YET`). |
| **G9** | **Administrative Segregation of Duties:** HR cannot create or modify system logins, passwords, or module access; it submits Login Requests to Hospital Admin. | HR endpoints only create Admin tasks and notifications; no direct invocations of user creation or password modification services. |
| **G10** | **Open Responsibilities Clearance Guard:** Staff with active admitted patients, open cash ledgers, active nurse assignments, or future shifts cannot complete exit. | Pre-settlement validation audits `encounters`, `cash_ledgers`, `nurse_assignments`, and `duty_roster`. Blocks exit completion with HTTP 409 `OPEN_RESPONSIBILITIES` detailing unresolved items. |
| **G11** | **Confidentiality & Privacy of Personal Data:** Bank details, statutory identifiers, and compensation are shielded from general users; every view is audited. | Stored encrypted with AES-256-GCM. Unmasked exclusively for authorized HR roles / self. Every read of protected fields writes an entry to `audit_logs`. |
| **G12** | **Immutable Historical Records:** No employee records, roster entries, salary structures, or payslips are physically deleted. | All changes append to versioned JSONB history arrays with author timestamp and reason. Status transitions (`cancelled`, `superseded`, `exited`) preserve audit trail. |

---

## 7. Background Scheduled Jobs (PART I / T6)

| Frequency / Cron (Asia/Kolkata) | Job Functionality | Target Entities & Action |
|---|---|---|
| **Every 15 min** (`*/15 * * * *`) | **Shift Gap & Ratio Breach Monitor** | Queries published shifts starting within 2 hours. Flags uncovered wards, ICU ratio violations, and missing duty doctors. Dispatches urgent alerts to Roster Manager and MOD. |
| **Daily 00:30** (`30 0 * * *`) | **Daily Attendance Build Engine** | Processes raw biometric/mobile punches for yesterday. Compares punches against published duty roster shifts. Evaluates late minutes, early exits, overtime, night shift flags, holidays, and approved leave. |
| **Daily 06:00** (`0 6 * * *`) | **Credential Expiry & Training Monitor** | Scans council registrations expiring in 30, 7, and 1 days (alerts staff and HR). For expired registrations, sets expired status and syncs `users.profile.clinical`, automatically suspending clinical writing. Dispatches training due reminders. |
| **Daily 07:00** (`0 7 * * *`) | **Device Import & Missing Punch Reminder** | Ingests pending biometric device files. Flags missing check-ins or check-outs for yesterday and alerts staff to submit regularisation requests. |
| **Daily 18:00** (`0 18 * * *`) | **Tomorrow's Roster Reminder & 7-Day Gap Scan** | Sends shift reminders to staff scheduled for tomorrow. Analyzes coverage for the next 7 days and alerts Roster Manager of uncovered shifts. |
| **Daily 23:59** (`59 23 * * *`) | **Exit Day Account Deactivation** | Identifies employees whose approved last working day is today. Updates `users.status = 'inactive'`, cancels future roster shifts, and notifies Hospital Admin. |
| **Monthly Last Day 18:00** (`0 18 28-31 * *`) | **Payroll Attendance Lock Reminder** | Evaluates open attendance records for the concluding month and alerts the Payroll Officer to finalize regularisations and lock attendance. |
| **Year-End (Dec 31 / Mar 31)** | **Leave Accrual & Carry-Forward Engine** | Calculates annual leave carry-forwards, lapses excess balances according to policy caps, and initializes new annual leave entitlements. |

---

## 8. Implementation Roadmap (Phases 0 - 8)

* **Phase 0: Architecture, Gap Analysis & Data Model (Current Phase)**
  * Complete exhaustive codebase read and schema audit.
  * Author `docs/GAP_ANALYSIS_HR.md`, `docs/DATA_MODEL_HR.md`, and `docs/ASSUMPTIONS_HR.md`.
  * Wait for explicit user review and approval before writing code.
* **Phase 1: Database Migrations, RLS, Core Middleware & Shared Roster Upgrade**
  * PostgreSQL migration extending `duty_roster` (employee FK, area types, btree_gist exclusion constraint, migrate `planned` -> `published`, backfill employees for existing users).
  * Create the exactly 7 new tables (`employees`, `job_openings`, `candidates`, `leave_requests`, `attendance`, `payroll_runs`, `payslips`) with RLS policies.
  * Implement HR access control middleware (`hrAuthorize`, `hrDataScope`), numbering keys, and HR settings schema.
  * Update shared clinical duty roster service so all existing readers (`alerts`, `handovers`, `nurse`, `doctor`) read `status = 'published'` and `absent = false`.
* **Phase 2: Employee Master, Protected Data & Credentials Management**
  * Build employee CRUD, AES-256-GCM encryption/decryption of statutory/bank/salary data, document management, Excel bulk import.
  * Implement login request and change request workflows.
  * Implement credentials management with council registration verification, single-source sync to `users.profile.clinical`, and training tracking.
* **Phase 3: Duty Roster Engine, On-Call Rota & Shift Swaps**
  * Implement roster drafting, template replication, pure validation rules engine (bed/occupancy ratios, eligibility, credentials, leave, rest hours, nights).
  * Build suggestion engine for gap filling and publication workflow.
  * Implement absence marking, replacement assignment, published shift modifications, and two-party shift swap workflow with atomic reassignment.
  * Build speciality on-call rota and `on_duty_now_view`.
* **Phase 4: Leave Governance & Attendance Engine**
  * Implement leave policies, application, approval chain, balance calculations, roster conflict detection, and doctor clinical handover delegation.
  * Implement attendance ingestion (biometric device import webhook with hashed keys, CSV import, manual marking, mobile check-in/out).
  * Implement daily attendance build logic, regularisation approval, and month-end attendance locking/unlocking.
* **Phase 5: Payroll Engine, Statutory Compliance & Accounts Handover**
  * Implement salary structures and salary advance requests/repayment.
  * Build payroll computation engine using exact Decimal precision (payable days, LOP proration, overtime/night allowances, PF ceiling, ESI threshold, PT slabs, TDS, advance recovery).
  * Implement preview adjustment, approval, and handover to Accounts (`payments_out` salary batch).
  * Implement payment event listener and post-payment payslip release with PDF generation.
  * Implement statutory PF, ESI, PT, TDS returns and bank transfer sheet exports.
* **Phase 6: Hiring Pipeline & Exit Clearance**
  * Implement job openings, candidate tracking, interview rounds, salary offers, offer letter PDF generation, and candidate-to-employee onboarding.
  * Implement resignation submission, notice period calculation, open responsibilities clearance guard (blocking unresolved clinical/financial duties), exit checklist, full-and-final settlement to Accounts, and automated exit-day login deactivation.
* **Phase 7: Staff Self-Service (/me/hr), HR Dashboard, Reports & Scheduled Jobs**
  * Build `/api/v1/hospital/me/hr` self-service endpoints for all hospital staff.
  * Implement executive HR dashboard and comprehensive analytical reports with Excel/PDF export.
  * Register and activate all node-cron scheduled jobs.
* **Phase 8: Comprehensive Testing, Documentation & Final Verification**
  * Author extensive test suites covering all rules in Part G, multi-tenant isolation, sub-role scoping, concurrency, and edge cases.
  * Generate complete OpenAPI / Swagger documentation under tags `"HR"` and `"My HR"`.
  * Compile `docs/HR_FLOW.md`, `docs/PAYROLL_RULES.md`, and final traceability checklist.
