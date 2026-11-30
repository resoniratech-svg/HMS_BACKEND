# Assumptions & Statutory Operational Decisions: HR Portal Backend

This document records the foundational assumptions, statutory compliance rules, configuration mappings, and operational decisions for the **HR Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T8** of the specification.

---

## 1. Statutory Roles, Sub-Roles & Governance

1. **Role Identification & Sub-Roles (PART B, PART T2):**
   * Primary Role Code: `hr`.
   * Standard Sub-Roles supported:
     * `hr_executive`: Employee master records, personal and contact data, documents, council credentials verification, hiring pipeline (openings, applicants, interview schedules, offers, onboarding), leave approvals (when assigned by policy), exit checklists, and employee referral tracking.
     * `roster_manager`: Ward/area duty rosters, on-call rota, shift assignments, staffing ratio compliance, checks engine, suggestion engine, shift swaps, absence handling, replacement assignments, and coverage monitoring. Often granted to Nursing Superintendents and Medical Superintendents.
     * `payroll_officer`: Salary structure maintenance, salary advance approvals, attendance month locking/unlocking, monthly payroll execution, payslip adjustments, Accounts payout voucher generation, statutory returns, and full-and-final settlement accounting.
2. **Operational Boundaries (What HR CANNOT Do - PART B, Rule C1, C6, C7, G9):**
   * HR **never** creates system login accounts or modifies user passwords directly. HR issues a structured "Login Request" (`POST /employees/:id/login-request`) which generates an Admin task and notification.
   * HR staff **never** access patient clinical charts, doctor progress notes, medication orders, diagnostic findings, or MRD dossiers (strictly shielded).
   * HR staff **never** disburse money or execute bank payouts directly. All disbursements (salary batches, advances, F&F settlements) route to the Accounts Portal via `payments_out` vouchers.
   * HR staff **never** alter hospital service charges, bed tariffs, patient bills, or cash ledger entries.
   * **No Self-Approvals:** Staff members cannot approve their own leave, shift swaps, salary advances, or exit settlements.

---

## 2. Indian Statutory Compliance Rules (Configurable by Hospital Payroll Adviser)

Statutory rules vary by state, establishment size, and clinical specialty. In accordance with system principles, all statutory parameters are maintained as configuration in `hospital_settings.hr.statutory_settings`, verified by the tenant hospital's payroll adviser.

### 2.1 Employees' Provident Fund (EPF & MP Act, 1952)
1. **Applicability:** Mandatory for establishments with $\ge$ 20 employees.
2. **Wage Ceiling:** Statutory ceiling of Rs 15,000 per month (Basic + Dearness Allowance).
3. **Contribution Rates:**
   * Employee Share: 12.0% of PF Wages.
   * Employer Share: 12.0% of PF Wages, split as:
     * 8.33% to Employees' Pension Scheme (EPS) (capped at 8.33% of Rs 15,000 = Rs 1,250/month).
     * 3.67% to Employees' Provident Fund (EPF).
   * Employer Admin Charges: 0.50% (EPF Admin Account 2) + 0.50% (EDLI Account 21).
4. **Hospital Configuration:**
   * `pf_enabled`: boolean (default `true`).
   * `pf_wage_ceiling`: numeric (default `15000.00`). If employee basic exceeds Rs 15,000, hospital setting determines whether PF is capped at Rs 15,000 or deducted on actual basic pay.

### 2.2 Employees' State Insurance (ESI Act, 1948)
1. **Applicability:** Establishments employing $\ge$ 10 (or 20 in some states) persons.
2. **Wage Ceiling:** Gross monthly salary $\le$ Rs 21,000 (Rs 25,000 for employees with disabilities).
3. **Contribution Rates:**
   * Employee Share: 0.75% of Gross Wages.
   * Employer Share: 3.25% of Gross Wages.
4. **Hospital Configuration:**
   * `esi_enabled`: boolean (default `true`).
   * `esi_wage_ceiling`: numeric (default `21000.00`).
   * If an employee's gross pay exceeds Rs 21,000, ESI is not deducted.

### 2.3 Professional Tax (PT - State Enactments)
Professional Tax is levied by state governments based on predetermined monthly gross income slabs.
1. **Telangana / Andhra Pradesh Slab Rates:**
   * Gross $\le$ Rs 15,000: Rs 0
   * Gross Rs 15,001 – Rs 20,000: Rs 150
   * Gross $>$ Rs 20,000: Rs 200
2. **Maharashtra Slab Rates:**
   * Gross $\le$ Rs 7,500 (Men) / Rs 25,000 (Women): Rs 0
   * Gross Rs 7,501 – Rs 10,000: Rs 175
   * Gross $>$ Rs 10,000: Rs 200 (except February: Rs 300)
3. **Karnataka Slab Rates:**
   * Gross $\le$ Rs 25,000: Rs 0
   * Gross $>$ Rs 25,000: Rs 200
4. **Hospital Configuration:**
   * `pt_enabled`: boolean (default `true`).
   * `pt_state`: string (e.g. `'Telangana'`, `'Maharashtra'`, `'Karnataka'`). Evaluates state-specific slabs defined in settings.

### 2.4 Tax Deducted at Source (TDS - Section 192, Income Tax Act)
1. **Deduction Basis:** Monthly average income tax based on employee's estimated annual taxable income under chosen regime (Old vs New Regime, Section 115BAC).
2. **Hospital Configuration:**
   * `tds_method`: `'declared_monthly'` (fixed declared monthly amount input in salary structure) or `'calculated_annual'`.

### 2.5 Payment of Gratuity Act, 1972
1. **Eligibility:** Continuous service of at least 5 years upon resignation, retirement, or termination (no service minimum in case of death or disablement).
2. **Calculation Formula:**
   $$\text{Gratuity} = \frac{15}{26} \times \text{Last Drawn Basic Salary} \times \text{Completed Years of Service}$$
3. **Ceiling:** Statutory maximum of Rs 20,00,000.

---

## 3. Clinical Credentialing & Writing Governance

1. **Statutory Council Registrations:**
   * Doctors: State Medical Council (SMC) or National Medical Commission (NMC).
   * Nurses: State Nursing Council (SNC) or Indian Nursing Council (INC).
   * Pharmacists: State Pharmacy Council (under Pharmacy Act, 1948).
   * Radiographers / Imaging: AERB (Atomic Energy Regulatory Board) operator certification and PC-PNDT registration.
2. **Single Source of Truth:**
   * All licenses, registration numbers, and expiration dates reside in `employees.credentials`.
   * When HR verifies a credential, the system updates `users.profile.clinical.registration_no` and `registration_expiry`.
3. **Automatic Suspension of Clinical Writing (Rule C5, G3):**
   * If a registration expires, the daily job updates `users.profile.clinical.registration_expiry` to a past timestamp.
   * Existing middleware (`requireClinicalCredential` and `validateClinicalWritingAccess`) immediately blocks doctor order creation, nurse MAR administration, and diagnostic verification with HTTP 403 `CREDENTIAL_INVALID`.
   * Renewing the registration document and HR verification immediately lifts the suspension.

---

## 4. Duty Roster & Staffing Ratio Invariants

1. **Roster Constraints:**
   * **Minimum Rest Hours:** At least 11 consecutive rest hours between end of one shift and start of the next.
   * **Maximum Consecutive Nights:** No staff member may be scheduled for more than 3 consecutive night shifts.
   * **Maximum Weekly Hours:** Total rostered hours in a 7-day rolling window cannot exceed 48 hours.
   * **Weekly Off:** At least one mandatory 24-hour weekly rest period every 7 days.
2. **Staffing Ratios:**
   * **General Wards:** 1 nurse per 5 or 6 beds (configured via `hospital_settings.hr.default_ward_nurse_ratio`). The hospital setting selects whether to evaluate against licensed bed capacity or live census occupancy.
   * **ICU:** 1:1 nurse-to-bed ratio for ventilated beds, 1:2 for step-down ICU.
   * **NICU:** 1:2 nurse-to-incubator ratio.
   * **Operation Theatre (OT):** Minimum 2 nurses (1 scrub nurse + 1 circulating nurse) per functional OT table.
   * **Duty Doctors:** At least 1 resident duty doctor per ward group (or ward) and 1 ER medical officer 24/7.
3. **Coverage Gaps & Ratio Breaches:**
   * Any shift starting within 2 hours having staffing below minimum ratio generates an emergency alert to the Roster Manager and Medical Officer on Duty (MOD).

---

## 5. Attendance & Punch Aggregation Rules

1. **Punch Ingestion Sources:**
   * Biometric / facial recognition device webhook (`POST /attendance/device-import`) with hashed secret key authentication.
   * Manual entry / regularisation by Department Heads (`POST /attendance/:id/regularise/decide`).
   * Mobile / web self-service punch (`POST /me/hr/attendance/punch` with `punchType: 'in' | 'out'`) capturing location coordinates and IP.
2. **Daily Aggregation Logic:**
   * Runs daily at 00:30 IST for the previous date.
   * Compares `first_in` and `last_out` against scheduled roster shift:
     * **Late Mark:** In-time $>$ shift start time + `late_grace_minutes` (default 15 mins).
     * **Early Leave:** Out-time $<$ shift end time - 15 mins.
     * **Half Day:** Worked hours between 4.0 and 7.9 hours.
     * **Overtime:** Worked hours beyond shift end exceeding `overtime_threshold_minutes` (default 60 mins).
     * **Night Shift Flag:** Set if shift spans between 22:00 and 06:00.
3. **Attendance Locking Precondition (Rule G7):**
   * Attendance must be locked by the Payroll Officer (`POST /attendance/lock`) prior to payroll execution.
   * Locked records cannot be edited without formal unlock with an audited justification.

---

## 6. Payroll Computation Formulas & Accounts Handover

1. **Payable Days Calculation:**
   $$\text{payable\_days} = \text{days\_in\_month} - \text{lop\_days}$$
   Where $\text{lop\_days} = \text{unapproved\_absences} + \text{unpaid\_leave\_days} + (0.5 \times \text{half\_day\_absences})$.
2. **Prorated Earnings:**
   $$\text{Prorated Component} = \text{round}\left(\text{Monthly Fixed Amount} \times \frac{\text{payable\_days}}{\text{days\_in\_month}}, 2\right)$$
3. **Allowances:**
   * Overtime Pay: $\text{overtime\_hours} \times \left(\frac{\text{Basic} + \text{DA}}{\text{days\_in\_month} \times 8}\right) \times \text{OT Multiplier}$.
   * Night Shift Allowance: $\text{night\_shifts} \times \text{rate\_per\_night}$.
   * On-Call Allowance: $\text{on\_call\_counts} \times \text{rate\_per\_call}$.
4. **Gross, Deductions & Net Pay:**
   $$\text{Gross} = \sum \text{Earnings (Prorated + Allowances)}$$
   $$\text{Total Deductions} = \text{PF} + \text{ESI} + \text{PT} + \text{TDS} + \text{Advance Recovery} + \text{Other}$$
   $$\text{Net Pay} = \text{Gross} - \text{Total Deductions}$$
5. **Accounts Handover Protocol (Rule C7, G8):**
   * Approved payroll run creates a disbursement voucher in Accounts (`payments_out`) with `payee_type = 'salary_batch'`, linking `payroll_run_id`.
   * Accounts executes disbursement via bank transfer.
   * Upon marking the voucher `paid`, HR releases immutable payslips (`POST /payroll/runs/:id/release-payslips`), triggering notifications and exposing PDF payslips in staff self-service.

---

## 7. Exit Governance & Open Responsibilities Guard (Rule C6, G10)

1. **Open Responsibilities Clearance Checklist:**
   An employee cannot complete exit clearance or receive full-and-final settlement while any of the following exist:
   * **Admitted Inpatients:** Active IPD encounters where `doctor_user_id` matches the employee.
   * **Care Team Memberships:** Active care team assignments.
   * **Cash Ledgers:** Open cash ledgers at reception, pharmacy, or accounts counters (`cash_ledgers.status = 'open'`).
   * **Nurse Assignments:** Active inpatient bed or patient assignments (`nurse_assignments.status = 'active'`).
   * **Handovers:** Pending clinical handovers requiring co-signature or acknowledgment.
   * **Future Roster:** Published duty roster shifts beyond the approved exit date.
2. **Automated Exit-Day Deactivation (Job I5):**
   * Daily at 23:59 IST, for employees whose approved last working day is today:
     1. Set linked `users.status = 'inactive'`.
     2. Set linked `users.exit_date = today`.
     3. Cancel any remaining future duty roster entries (`status = 'cancelled'`).
     4. Notify Hospital Admin and Department Head.
