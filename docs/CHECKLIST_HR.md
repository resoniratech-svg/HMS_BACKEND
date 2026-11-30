# HR Portal: Final Implementation Checklist & Verification Matrix

This checklist maps every module, endpoint, database table, invariant, statutory calculation rule, notification, and scheduled background job from the **HR Portal Prompt** to the exact source files and integration tests verifying them.

---

## 1. Database & Schema Invariants (PART T3)

| Specification Item | Implementation File(s) | Verification / Test |
|---|---|---|
| **Strict 7-Table Rule** (only 7 new tables created) | `prisma/schema.prisma`<br>`prisma/migrations/20261113000000_hr_portal_phase1/migration.sql` | `tests/modules/hospital/hr_phase1.test.ts` |
| `employees` (PII encrypted, JSONB personal/job/statutory/bank/salary) | `prisma/schema.prisma:1095`<br>`migration.sql:8` | `tests/modules/hospital/hr_phase1.test.ts`<br>`tests/modules/hospital/hr_phase2.test.ts` |
| `job_openings` (requisitions, vacancies, department, status) | `prisma/schema.prisma:1145`<br>`migration.sql:35` | `tests/modules/hospital/hr_phase6.test.ts` |
| `candidates` (pipeline, ratings, interview feedback, offer) | `prisma/schema.prisma:1170`<br>`migration.sql:56` | `tests/modules/hospital/hr_phase6.test.ts` |
| `leave_requests` (CL, SL, EL, ML, LOP, multi-tier approvals) | `prisma/schema.prisma:1205`<br>`migration.sql:79` | `tests/modules/hospital/hr_phase4.test.ts` |
| `attendance` (first/last punch, hours, overtime, status, lock) | `prisma/schema.prisma:1235`<br>`migration.sql:102` | `tests/modules/hospital/hr_phase4.test.ts` |
| `payroll_runs` (month, gross, deductions, net, status, approval) | `prisma/schema.prisma:1270`<br>`migration.sql:128` | `tests/modules/hospital/hr_phase5.test.ts` |
| `payslips` (breakdown, days, LOP, release date, PDF metadata) | `prisma/schema.prisma:1305`<br>`migration.sql:151` | `tests/modules/hospital/hr_phase5.test.ts` |
| **GIST Exclusion Constraint** (`duty_roster_overlap_exclude`) | `migration.sql:185` (`EXCLUDE USING gist`) | `tests/modules/hospital/hr_phase1.test.ts` |
| **Row-Level Security (RLS)** forced on all 7 new tables | `migration.sql:205-245` (`ENABLE ROW LEVEL SECURITY`) | `tests/modules/hospital/hr_phase1.test.ts` |
| Alterations to `duty_roster` (`employee_id`, `area_type`, `area_ids`, etc.) | `prisma/schema.prisma:735-770`<br>`migration.sql:170` | `tests/modules/hospital/hr_phase1.test.ts`<br>`tests/modules/hospital/hr_phase3.test.ts` |
| Alterations to `users` (`profile.clinical` sync, `exit_date`) | `prisma/schema.prisma:125-155`<br>`migration.sql:195` | `tests/modules/hospital/hr_phase2.test.ts`<br>`tests/modules/hospital/hr_phase6.test.ts` |
| Alterations to `approvals` (`approval_type` check extension) | `migration.sql:255` | `tests/modules/hospital/hr_phase3.test.ts`<br>`tests/modules/hospital/hr_phase5.test.ts` |
| Alterations to `payments_out` (`payee_type` varchar(30), `payroll_run_id`) | `migration.sql:265` | `tests/modules/hospital/hr_phase5.test.ts`<br>`tests/modules/hospital/hr_phase6.test.ts` |
| Alterations to `hospital_settings` (`section = 'hr'`) | `src/modules/hospital/hr/common/hrSettings.ts` | `tests/modules/hospital/hr_phase7.test.ts` |
| Letter Templates (`OFFER_LETTER`, `APPOINTMENT_LETTER`, etc.) | `src/modules/hospital/hr/hiring/offerLetter.service.ts` | `tests/modules/hospital/hr_phase6.test.ts` |

---

## 2. Multi-Tenancy, Auth & Access Control (PART T2)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Tenant Isolation Middleware (`app.current_hospital_id`) | `src/middleware/tenantContext.ts` | `tests/modules/hospital/hr_phase1.test.ts` |
| Branch Scoping Middleware (`branchScope`) | `src/middleware/branchScope.ts` | `tests/modules/hospital/hr_phase1.test.ts` |
| HR Data Scope Middleware (`hrDataScope`) | `src/modules/hospital/hr/common/hrDataScope.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Field-Level AES-256-GCM Encryption / Decryption | `src/utils/crypto.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Audited Access to Protected Fields (`hr.employee_bank_accessed`) | `src/modules/hospital/hr/employees/employees.service.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Sub-Role Checks (`hr_executive`, `roster_manager`, `payroll_officer`) | `src/middleware/authorize.ts` | `tests/modules/hospital/hr_phase2.test.ts`<br>`tests/modules/hospital/hr_phase3.test.ts`<br>`tests/modules/hospital/hr_phase5.test.ts` |
| Biometric Device Authentication (Hashed Secret Key) | `src/modules/hospital/hr/attendance/attendance.service.ts` | `tests/modules/hospital/hr_phase4.test.ts` |

---

## 3. Employee Directory & Credentials (PART T4)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Employee Code Generation (`EMP-YYYY-NNNN`) | `src/utils/numbering.ts` | `tests/modules/hospital/hr_phase1.test.ts` |
| Employee Directory Listing & Filtering | `src/modules/hospital/hr/employees/employees.controller.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Create / Update Employee Record | `src/modules/hospital/hr/employees/employees.service.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Sensitive Fields Masking (PAN, Aadhaar, Bank) | `src/modules/hospital/hr/common/hrDataScope.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Council Registration Verification & Sync to User Profile | `src/modules/hospital/hr/credentials/credentials.service.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Training Records & Certification Management | `src/modules/hospital/hr/credentials/credentials.service.ts` | `tests/modules/hospital/hr_phase2.test.ts` |
| Excel / CSV Bulk Employee Import | `src/modules/hospital/hr/employees/employees.service.ts` | `tests/modules/hospital/hr_phase2.test.ts` |

---

## 4. Duty Roster & On-Call Rota Engine (PART T5)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Roster Scheduling & Insertion | `src/modules/hospital/hr/roster/roster.service.ts` | `tests/modules/hospital/hr_phase3.test.ts` |
| Overlap Prevention via Database GIST Exclusion | PostgreSQL Engine Constraint | `tests/modules/hospital/hr_phase1.test.ts`<br>`tests/modules/hospital/hr_phase3.test.ts` |
| Minimum Rest Hours Validation (Default: 11h) | `src/modules/hospital/hr/roster/roster.service.ts:130` | `tests/modules/hospital/hr_phase3.test.ts` |
| Max Consecutive Night Shifts Validation (Default: 3) | `src/modules/hospital/hr/roster/roster.service.ts:155` | `tests/modules/hospital/hr_phase3.test.ts` |
| Clinical Council Registration Check on Duty Date | `src/modules/hospital/hr/roster/roster.service.ts:90` | `tests/modules/hospital/hr_phase3.test.ts`<br>`tests/modules/hospital/hr_phase7.test.ts` |
| Draft to Published Lifecycle (`publishPeriodRoster`) | `src/modules/hospital/hr/roster/roster.service.ts:880` | `tests/modules/hospital/hr_phase3.test.ts` |
| Shared Clinical Reader Backward Compatibility | `src/modules/hospital/clinical/duty-roster/rosterReader.service.ts` | `tests/modules/hospital/hr_phase3.test.ts` |
| Shift Swap Request & Roster Manager Approval | `src/modules/hospital/hr/roster/roster.service.ts:1030` | `tests/modules/hospital/hr_phase3.test.ts`<br>`tests/modules/hospital/hr_phase7.test.ts` |
| On-Call Rota (Primary & Backup Specialists) | `src/modules/hospital/hr/oncall/oncall.service.ts` | `tests/modules/hospital/hr_phase3.test.ts` |

---

## 5. Leave & Attendance Engine (PART T6)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Leave Balance Tracking & Balance Deduction | `src/modules/hospital/hr/leave/leave.service.ts` | `tests/modules/hospital/hr_phase4.test.ts` |
| Multi-Tier Leave Approval Workflow | `src/modules/hospital/hr/leave/leave.service.ts:85` | `tests/modules/hospital/hr_phase4.test.ts` |
| Year-End Leave Carry-Forward Policy | `src/modules/hospital/hr/leave/leave.service.ts:190` | `tests/modules/hospital/hr_phase4.test.ts` |
| Biometric Punch Ingestion (Push API) | `src/modules/hospital/hr/attendance/attendance.service.ts:50` | `tests/modules/hospital/hr_phase4.test.ts` |
| First/Last Punch & Hours Worked Calculation | `src/modules/hospital/hr/attendance/attendance.service.ts:120` | `tests/modules/hospital/hr_phase4.test.ts` |
| Late Arrival Grace Minutes & Overtime Rules | `src/modules/hospital/hr/attendance/attendance.service.ts:145` | `tests/modules/hospital/hr_phase4.test.ts` |
| Missed Punch Attendance Regularisation Request | `src/modules/hospital/hr/attendance/attendance.service.ts:240` | `tests/modules/hospital/hr_phase4.test.ts` |
| Monthly Attendance Cycle Lock for Payroll | `src/modules/hospital/hr/attendance/attendance.service.ts:280` | `tests/modules/hospital/hr_phase4.test.ts` |

---

## 6. Payroll Engine & Accounts Integration (PART T7)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Arbitrary Precision Monetary Arithmetic | `decimal.js` | `tests/modules/hospital/hr_phase5.test.ts` |
| EPF Calculation (12% employee, 3.67% EPF, 8.33% EPS) | `src/modules/hospital/hr/payroll/statutory.service.ts` | `tests/modules/hospital/hr_phase5.test.ts` |
| ESIC Calculation (0.75% employee, 3.25% employer) | `src/modules/hospital/hr/payroll/statutory.service.ts` | `tests/modules/hospital/hr_phase5.test.ts` |
| State-Specific Professional Tax (PT) Slabs | `src/modules/hospital/hr/payroll/statutory.service.ts` | `tests/modules/hospital/hr_phase5.test.ts` |
| TDS under New Tax Regime (Section 115BAC + 4% Cess) | `src/modules/hospital/hr/payroll/statutory.service.ts` | `tests/modules/hospital/hr_phase5.test.ts` |
| Salary Advances & Recovery Schedules | `src/modules/hospital/hr/payroll/payroll.service.ts:60` | `tests/modules/hospital/hr_phase5.test.ts` |
| Draft Payroll Run Generation & Multi-Tier Approval | `src/modules/hospital/hr/payroll/payroll.service.ts:150` | `tests/modules/hospital/hr_phase5.test.ts` |
| Accounts Module `PaymentOut` Creation & Event Link | `src/modules/hospital/hr/payroll/payroll.service.ts:280` | `tests/modules/hospital/hr_phase5.test.ts` |
| PDFKit Signed Payslip Generation & Streaming | `src/modules/hospital/hr/payroll/payroll.service.ts:350` | `tests/modules/hospital/hr_phase5.test.ts` |

---

## 7. Hiring Pipeline & Separation / Exit Engine (PART T8)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Job Openings & Candidate Screening Stages | `src/modules/hospital/hr/hiring/hiring.service.ts` | `tests/modules/hospital/hr_phase6.test.ts` |
| Candidate Offer Letter PDF Generation | `src/modules/hospital/hr/hiring/offerLetter.service.ts` | `tests/modules/hospital/hr_phase6.test.ts` |
| Candidate Onboarding to Employee & Admin Task | `src/modules/hospital/hr/hiring/hiring.service.ts:220` | `tests/modules/hospital/hr_phase6.test.ts` |
| Resignation Tracking & Notice Period Rules | `src/modules/hospital/hr/exits/exits.service.ts:50` | `tests/modules/hospital/hr_phase6.test.ts` |
| Multi-Department Clearance Checklist | `src/modules/hospital/hr/exits/exits.service.ts:110` | `tests/modules/hospital/hr_phase6.test.ts` |
| Active Operational Responsibility Blockers | `src/modules/hospital/hr/exits/exits.service.ts:220` | `tests/modules/hospital/hr_phase6.test.ts` |
| Full & Final (F&F) Settlement & Accounts Handover | `src/modules/hospital/hr/exits/exits.service.ts:340` | `tests/modules/hospital/hr_phase6.test.ts` |
| Relieving & Experience Letters Generation | `src/modules/hospital/hr/exits/exitLetter.service.ts` | `tests/modules/hospital/hr_phase6.test.ts` |

---

## 8. Self-Service, Dashboard & Analytical Reports (PART T9)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Staff Self-Service Portal Base (`/api/v1/hospital/me/hr`) | `src/modules/hospital/hr/self-service/selfService.routes.ts` | `tests/modules/hospital/hr_phase7.test.ts` |
| Self-Service Profile with Masked Data | `src/modules/hospital/hr/self-service/selfService.service.ts:30` | `tests/modules/hospital/hr_phase7.test.ts` |
| Web Attendance Punch & Regularisation | `src/modules/hospital/hr/self-service/selfService.service.ts:140` | `tests/modules/hospital/hr_phase7.test.ts` |
| Self-Service Shift Swap Request | `src/modules/hospital/hr/self-service/selfService.service.ts:110` | `tests/modules/hospital/hr_phase7.test.ts` |
| Self-Service Payslip Listing & PDF Download | `src/modules/hospital/hr/self-service/selfService.service.ts:180` | `tests/modules/hospital/hr_phase7.test.ts` |
| Executive Dashboard Summary (`/hr/dashboard/summary`) | `src/modules/hospital/hr/dashboard/dashboard.service.ts` | `tests/modules/hospital/hr_phase7.test.ts` |
| Headcount & Diversity Report (JSON / XLSX) | `src/modules/hospital/hr/reports/reports.service.ts:40` | `tests/modules/hospital/hr_phase7.test.ts` |
| Attendance & Overtime Report (JSON / XLSX) | `src/modules/hospital/hr/reports/reports.service.ts:110` | `tests/modules/hospital/hr_phase7.test.ts` |
| Leave Utilization Report (JSON / XLSX) | `src/modules/hospital/hr/reports/reports.service.ts:180` | `tests/modules/hospital/hr_phase7.test.ts` |
| Statutory Summary Report (PF, ESI, PT, TDS) | `src/modules/hospital/hr/reports/reports.service.ts:240` | `tests/modules/hospital/hr_phase7.test.ts` |

---

## 9. Background Scheduled Jobs (PART T10)

| Job Name | Frequency (`Asia/Kolkata`) | Handler File & Action | Verification / Test |
|---|---|---|---|
| `hr-credentials-expiry` | `0 6 * * *` (Daily 6 AM) | `src/modules/hospital/hr/common/hrCron.ts:scanCredentialExpirations` — Dispatches alerts for certifications expiring in 30/15/7 days | `tests/modules/hospital/hr_phase7.test.ts` |
| `hr-attendance-reconciliation` | `0 2 * * *` (Daily 2 AM) | `src/modules/hospital/hr/common/hrCron.ts:reconcileDailyAttendance` — Scans published roster & marks unpunched staff as absent | `tests/modules/hospital/hr_phase7.test.ts` |
| `hr-exit-deactivations` | `0 1 * * *` (Daily 1 AM) | `src/modules/hospital/hr/exits/exits.service.ts:runDailyExitDeactivations` — Deactivates users reaching exit date | `tests/modules/hospital/hr_phase6.test.ts` |

---

## 10. Phase 8: Core Functional Invariants & Rule Verification (PART G)

| Invariant # | Architectural Rule & Description | Enforcement Mechanism | Verification / Test |
|---|---|---|---|
| **G1** | **Published Duty Roster as Single Source of Truth** | Status check (`status = 'published'` and `absent = false`) across all clinical readers | `tests/modules/hospital/hr_phase8.test.ts` |
| **G2** | **Shift Overlap & Minimum Rest Hours Protection** | Database GIST exclusion constraint (`duty_roster_overlap_exclude`) + Rest hours service validation | `tests/modules/hospital/hr_phase8.test.ts` |
| **G3** | **Statutory Registration Guard** | Roster pre-validation (`registration_expiry >= shift_date`) + Clinical permission suspension | `tests/modules/hospital/hr_phase8.test.ts` |
| **G4** | **Staffing Ratios & Uncovered Shift Alerts** | Bed/nurse ratio calculation & gaps scan API | `tests/modules/hospital/hr_phase8.test.ts` |
| **G5** | **Two-Party Shift Swap Validation** | Multi-party consent workflow via `Approval` table + Atomic reassignment transaction | `tests/modules/hospital/hr_phase8.test.ts` |
| **G6** | **Leave Balance Integrity & Roster Linkage** | Transactional deduction on approval; auto-marking intersecting published shifts absent | `tests/modules/hospital/hr_phase8.test.ts` |
| **G7** | **Attendance Lock Precondition for Payroll** | Payroll calculation strictly enforces `attendance.locked = true` (HTTP 409 otherwise) | `tests/modules/hospital/hr_phase8.test.ts` |
| **G8** | **Accounts Payment Gating for Payslips** | Release payslips strictly blocked until Accounts marks payroll run paid (HTTP 409 `NOT_PAID_YET`) | `tests/modules/hospital/hr_phase8.test.ts` |
| **G9** | **Administrative Segregation of Duties** | HR cannot create user accounts or set passwords directly; generates administrative onboarding tasks | `tests/modules/hospital/hr_phase8.test.ts` |
| **G10** | **Open Responsibilities Clearance Guard** | Separation settlement blocked if employee has unresolved shifts, encounters, or nurse assignments | `tests/modules/hospital/hr_phase8.test.ts` |
| **G11** | **Confidentiality & Privacy of Personal Data** | Masking of statutory (PAN, Aadhaar) & bank data; unmasking audited to `audit_logs` | `tests/modules/hospital/hr_phase8.test.ts` |
| **G12** | **Multi-Tenant Isolation & Concurrency** | Strict hospitalId scoping preventing cross-tenant leakage across all 7 new HR tables | `tests/modules/hospital/hr_phase8.test.ts` |

