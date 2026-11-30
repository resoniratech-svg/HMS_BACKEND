# HR Portal Flow — Comprehensive Operational Guide & API Architecture

A comprehensive end-to-end operational guide for HR Executives, Roster Managers, Payroll Officers, Hospital Administrators, and Staff Self-Service users operating the Multi-Tenant Hospital Management System (HMS) backend.

**Base Paths:**
- HR Roles: `/api/v1/hospital/hr`
- Staff Self-Service: `/api/v1/hospital/me/hr`

All protected endpoints require: `Authorization: Bearer <access_token>`

Standard Response Envelope:
```json
{
  "success": true,
  "data": { ... }
}
```

Standard Error Envelope:
```json
{
  "success": false,
  "code": "ERROR_CODE",
  "message": "Human readable description",
  "details": {}
}
```

---

## Table of Contents
1. [Architecture & Multi-Tenant Security](#1-architecture--multi-tenant-security)
2. [Role-Based Access Control & Sub-Roles](#2-role-based-access-control--sub-roles)
3. [Flow 1: Recruitment & Hiring Pipeline](#3-flow-1-recruitment--hiring-pipeline)
4. [Flow 2: Employee Lifecycle & Credential Verification](#4-flow-2-employee-lifecycle--credential-verification)
5. [Flow 3: Duty Roster & On-Call Rota Engine](#5-flow-3-duty-roster--on-call-rota-engine)
6. [Flow 4: Shift Swaps & Overlap Protection](#6-flow-4-shift-swaps--overlap-protection)
7. [Flow 5: Attendance Processing & Device Integration](#7-flow-5-attendance-processing--device-integration)
8. [Flow 6: Leave Governance & Carry-Forward Policies](#8-flow-6-leave-governance--carry-forward-policies)
9. [Flow 7: Payroll Run, Statutory Engine & Accounts Disbursement](#9-flow-7-payroll-run-statutory-engine--accounts-disbursement)
10. [Flow 8: Full & Final Settlement & Employee Separation](#10-flow-8-full--final-settlement--employee-separation)
11. [Flow 9: Staff Self-Service Portal (`/me/hr`)](#11-flow-9-staff-self-service-portal-mehr)
12. [Flow 10: Executive Analytics, Reports & Exports](#12-flow-10-executive-analytics-reports--exports)
13. [Flow 11: Background Automation & Cron Services](#13-flow-11-background-automation--cron-services)

---

## 1. Architecture & Multi-Tenant Security

The HR Portal backend is built natively within the existing Express 4 + TypeScript + PostgreSQL 16 + Prisma infrastructure with strict defense-in-depth principles:

1. **Row-Level Security (RLS) & Tenant Isolation:**
   - Every database query explicitly sets `app.current_hospital_id` in PostgreSQL session variables via `tenantContext`.
   - All 7 new tables (`employees`, `job_openings`, `candidates`, `leave_requests`, `attendance`, `payroll_runs`, `payslips`) feature direct foreign keys to `hospitals(id)` with RLS policies enforcing tenant isolation.
2. **Branch Scoping:**
   - Multi-branch hospitals restrict branch-specific managers (e.g. branch HR, localized roster managers) via `branchScope` middleware.
3. **Protected Data & Field-Level Encryption:**
   - Highly sensitive PII (Aadhaar, PAN, Bank Account Numbers, Salary Components) is encrypted at rest using AES-256-GCM.
   - Non-payroll viewers see masked data (e.g., `XXXX-XXXX-1234`).
   - Every read of plaintext sensitive data by payroll officers is logged in `audit_logs` (`action: 'hr.employee_bank_accessed'`).
4. **Physical Exclusion Constraint (`duty_roster_overlap_exclude`):**
   - Utilizes PostgreSQL `btree_gist` extension:
     ```sql
     EXCLUDE USING gist (employee_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
     WHERE (status IN ('draft', 'published') AND absent = false)
     ```
   - Enforces mathematical impossibility of double-booking an employee on overlapping shifts at the database engine level.

---

## 2. Role-Based Access Control & Sub-Roles

HR endpoints are partitioned into distinct operational sub-roles under the `hr` role:

| Sub-Role | Module Key | Permissions & Scope |
| :--- | :--- | :--- |
| `hospital_admin` | `hr` | Full administrative control across all HR modules, hospital settings, salary structures, approvals, and reports. |
| `hr_executive` | `hr` | Manages employee directory, credentials verification, training records, job postings, candidates, interview schedules, offer letters, and exit checklists. |
| `roster_manager` | `duty_roster` | Manages shift planning, roster publishing, on-call rotas, shift swap approvals, and attendance overrides within their assigned wards/departments (`hr_scope`). |
| `payroll_officer` | `payroll` | Manages salary structures, attendance locks, payroll calculations (PF/ESI/PT/TDS), draft runs, submission to Accounts for disbursement, payslips, and statutory reports. |
| Any Staff User | `self_service` | Accesses `/api/v1/hospital/me/hr` to view their own profile, roster, punch attendance, apply for leave, request swaps, and download payslips. |

---

## 3. Flow 1: Recruitment & Hiring Pipeline

```mermaid
flowchart TD
    A[HR Executive / Dept Head] -->|Create Opening| B[Job Opening: Open]
    B -->|Receive Applications| C[Candidate Pipeline: Applied]
    C -->|Screening| D[Shortlisted]
    D -->|Schedule Interview| E[Interview Scheduled]
    E -->|Assess & Score| F{Decision}
    F -->|Reject| G[Candidate: Rejected]
    F -->|Pass| H[Candidate: Offered]
    H -->|Generate Offer PDF| I[Send Offer Letter]
    I -->|Accept| J[Candidate: Hired]
    J -->|Trigger Onboarding| K[Employee Created & Task Assigned]
```

### Endpoints
- `POST /api/v1/hospital/hr/hiring/openings`: Create a new requisition.
- `GET /api/v1/hospital/hr/hiring/openings`: List open/closed requisitions with applicant counts.
- `POST /api/v1/hospital/hr/hiring/candidates`: Add or import a candidate profile.
- `PUT /api/v1/hospital/hr/hiring/candidates/:id/stage`: Transition candidate stage (`applied`, `shortlisted`, `interview_scheduled`, `interviewed`, `offered`, `hired`, `rejected`).
- `POST /api/v1/hospital/hr/hiring/candidates/:id/offer`: Generate official Offer Letter using `pdfkit`.
- `POST /api/v1/hospital/hr/hiring/candidates/:id/onboard`: Convert hired candidate to active employee, initialize employee code via numbering sequence, and generate an Admin Onboarding Task for user login creation.

---

## 4. Flow 2: Employee Lifecycle & Credential Verification

### 4.1 Onboarding & Data Masking
- When an employee is created, personal details, job profile, salary structure, and initial leave entitlements are initialized.
- If a system login is required, HR does not directly generate credentials; an administrative `Task` of type `hr_employee_onboarding` is created for the Hospital Admin.

### 4.2 Credential & Medical Council Registration
- Clinical staff (Doctors, Nurses, Pharmacists, Radiologists) require verified regulatory registrations (e.g. MCI / NMC, State Nursing Council).
- `POST /api/v1/hospital/hr/credentials/:employeeId/verify`: Verifies regulatory credentials and automatically synchronizes registration details to `users.profile.clinical`.
- Scheduled cron jobs monitor credentials expiring in 30, 15, and 7 days, notifying HR and the employee.

---

## 5. Flow 3: Duty Roster & On-Call Rota Engine

### 5.1 Shift Scheduling & Automated Compliance
The roster engine validates all statutory and clinical safety rules prior to shift insertion:
1. **Overlap Prevention:** Checked in memory and enforced via PostgreSQL GIST exclusion constraint.
2. **Clinical Council Verification:** Doctors and nurses cannot be scheduled for shifts past their council registration expiry.
3. **Leave Conflict:** Scheduled shifts cannot overlap with approved leave requests.
4. **Mandatory Rest Period:** Ensures minimum rest hours (default: 11 hours) between consecutive shifts.
5. **Night Shift Limit:** Prevents assigning more than 3 consecutive night shifts.
6. **Maximum Weekly Working Hours:** Flags shifts exceeding maximum weekly limits (default: 48 hours).

### 5.2 On-Call Rota & Escalation
- Supports primary (`on_call`) and secondary (`backup_on_call`) specialties.
- Integrated with clinical systems (Emergency, ICU, Ward Handovers) for automated on-call doctor discovery.

---

## 6. Flow 4: Shift Swaps & Overlap Protection

```mermaid
sequenceDiagram
    autonumber
    actor EmpA as Employee A (Staff)
    actor EmpB as Employee B (Peer)
    participant API as HR Self-Service API
    participant Engine as Roster Engine
    actor RM as Roster Manager

    EmpA->>API: POST /me/hr/roster-swap { myShiftId, targetShiftId, reason }
    API->>Engine: Validate bi-directional eligibility (Council, Rest, Leve, Limits)
    Engine-->>API: Validated OK
    API->>API: Create Approval record (type: 'roster_swap', status: 'pending')
    API-->>EmpA: 201 Created (Approval pending)
    RM->>API: PUT /hr/roster/swaps/:approvalId/decide { approved: true }
    API->>Engine: Atomic Swap Transaction
    Note over Engine: Swap employeeId, update history & set status: 'swapped'
    Engine-->>RM: Swap Complete
```

---

## 7. Flow 5: Attendance Processing & Device Integration

### 7.1 Multi-Mode Punch Ingestion
- **Web / Mobile Self-Service:** Captured at `/api/v1/hospital/me/hr/attendance/punch` with geolocation coordinates and IP capture.
- **Biometric Device Push:** Secure API key endpoint `/api/v1/hospital/hr/attendance/device-import` authenticated via hashed secret key in `hospital_settings.hr`.

### 7.2 Daily Attendance Processing & Reconciliation
- Evaluates first punch (check-in) and last punch (check-out) against scheduled shifts.
- Computes late arrival (with grace minutes), early departures, overtime hours, and half-day thresholds.
- Nightly cron job (`0 2 * * *` Asia/Kolkata) scans yesterday's roster and automatically marks unpunched scheduled shifts as `absent`.

---

## 8. Flow 6: Leave Governance & Carry-Forward Policies

### 8.1 Leave Application & Balance Deduction
- Supports Casual Leave (CL), Sick Leave (SL), Earned Leave (EL), Maternity Leave (ML), Paternity Leave (PL), and Loss of Pay (LOP).
- Checks balance availability prior to submission.
- Deducts balances dynamically upon approval.
- Multi-tier approvals: Department Head / Roster Manager -> HR Executive (for leaves exceeding policy limits).

---

## 9. Flow 7: Payroll Run, Statutory Engine & Accounts Disbursement

```mermaid
flowchart TD
    A[Attendance Cycle Closed & Locked] --> B[Generate Draft Payroll Run]
    B --> C[Compute Statutory: PF, ESI, PT, TDS, Gratuity]
    C --> D[Deduct Salary Advances & LOP Days]
    D --> E[Submit Payroll Run for Approval]
    E -->|Admin Approved| F[Create PaymentOut in Accounts]
    F -->|Accounts Marks Paid| G[Event: salary_batch_paid]
    G --> H[Mark Payroll Run: Paid]
    H --> I[Release Payslips & Generate PDFs]
```

### Statutory Calculation Rules
1. **Employees' Provident Fund (EPF):**
   - 12% employee contribution on Basic + DA (capped at ₹15,000 monthly statutory ceiling unless opted for higher).
   - Employer contribution: 3.67% EPF + 8.33% EPS (capped at ₹1,250) + 0.5% Admin charges.
2. **Employees' State Insurance (ESIC):**
   - Applicable if Gross Salary $\le$ ₹21,000/month.
   - Employee: 0.75% of Gross; Employer: 3.25% of Gross.
3. **Professional Tax (PT):**
   - Calculated according to state-specific tiered slabs with February adjustments.
4. **Tax Deducted at Source (TDS):**
   - Projected annual tax liability computed using New Tax Regime slabs (with ₹75,000 standard deduction) divided by 12.

---

## 10. Flow 8: Full & Final Settlement & Employee Separation

### 10.1 Resignation & Clearance Checklist
- Employee submits resignation -> Notice period tracked based on employment contract.
- Departmental clearance workflow tracks:
  - IT Assets (laptops, badges)
  - Medical Equipment / Pharmacy keys
  - Library & Records
  - Finance / Outstanding advances

### 10.2 Settlement Handover to Accounts
The settlement engine enforces zero open operational responsibilities before financial clearance:
- **Blockers:** Active assigned patients, open cash ledgers, future scheduled shifts, uncompleted medical tasks.
- Once cleared, net payable (leave encashment + unpaid days - notice shortfall recovery - loan balance) creates a `PaymentOut` record in Accounts under category `employee_settlement`.
- Daily exit cron automatically sets user status to `inactive` on the exit date.

---

## 11. Flow 9: Staff Self-Service Portal (`/me/hr`)

Provides every hospital employee with secure self-service access:
- `GET /api/v1/hospital/me/hr/profile`: View personal & job info with masked bank/Aadhaar/PAN details.
- `GET /api/v1/hospital/me/hr/roster`: View scheduled shifts and duty assignments.
- `POST /api/v1/hospital/me/hr/roster-swap`: Initiate a shift swap with a qualified colleague.
- `GET /api/v1/hospital/me/hr/leave/balances`: View current leave entitlements and usage.
- `POST /api/v1/hospital/me/hr/leave/apply`: Submit leave requests.
- `POST /api/v1/hospital/me/hr/attendance/punch`: Clock in/out via web.
- `POST /api/v1/hospital/me/hr/attendance/regularise`: Request attendance regularisation for missed punches.
- `GET /api/v1/hospital/me/hr/payslips`: List released monthly payslips.
- `GET /api/v1/hospital/me/hr/payslips/:id/pdf`: Stream/download official signed payslip PDF.

---

## 12. Flow 10: Executive Analytics, Reports & Exports

Mounted under `/api/v1/hospital/hr/reports`:
1. **Headcount & Diversity (`/headcount`):** Department, designation, gender, tenure, and employment type breakdowns.
2. **Attendance & Overtime (`/attendance-overtime`):** Monthly present days, late arrivals, half days, LOP days, and total approved overtime hours.
3. **Leave Utilization (`/leave-utilization`):** Consumption metrics by leave category and department.
4. **Statutory Summary (`/statutory-summary`):** PF wage summary, ESI wages, PT deducted by branch, and TDS deposited.
- All reports support streaming binary Excel `.xlsx` spreadsheets via `?format=xlsx`.

---

## 13. Flow 11: Background Automation & Cron Services

Integrated into the central job runner (`src/jobs/index.ts`) scheduled in `Asia/Kolkata` time:

| Job Name | Schedule | Action Performed |
| :--- | :--- | :--- |
| `hr-credentials-expiry` | `0 6 * * *` (Daily 6 AM) | Scans staff certifications & council licenses; sends alert emails for expirations within 30, 15, and 7 days. |
| `hr-attendance-reconciliation` | `0 2 * * *` (Daily 2 AM) | Evaluates yesterday's published roster against attendance punches; automatically flags unpunched scheduled staff as `absent`. |
| `hr-exit-deactivations` | `0 1 * * *` (Daily 1 AM) | Scans employees reaching their approved `exit_date`; deactivates login accounts and sets employee status to `exited`. |
