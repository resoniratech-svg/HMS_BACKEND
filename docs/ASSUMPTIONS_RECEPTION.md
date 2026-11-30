# Assumptions & Design Decisions: Receptionist Portal Backend

This document records the core assumptions, operational rules, and design decisions for the **Receptionist Portal Backend** in accordance with **PART A**, **PART B**, **PART C**, and **PART F** of the specification.

---

## 1. Domain Scope & Clinical Information Shield

1. **Non-Clinical Role Boundary (Rule 2):**
   * The receptionist is an administrative and front-desk financial actor. Under no circumstances does the receptionist access diagnoses, clinical examination notes, doctor observations, laboratory test values/results, radiology imaging findings, or prescription details.
   * On diagnostic and procedure orders (`service_orders`), only the service code, test name, department, status, priority, and billing price are visible to the receptionist.
   * Doctor consultation notes and diagnostic interpretations are stored in doctor/lab/radiology domain structures or the `service_orders.clinical` field. Receptionist serializers systematically redact or omit these attributes.
2. **Accounts & Insurance Boundaries:**
   * Pre-authorization requests, queries, TPA claims submissions, claim settlements, and formal accounting reconciliation are owned by the **Accounts & Finance** department.
   * The receptionist’s responsibility is solely to record payer policy identifiers, card numbers, and authorization documents at registration/admission, and apply the pre-approved amounts communicated by Accounts on the final invoice.

---

## 2. Roles, Sub-Roles & Permissions

1. **Role Code:** `receptionist`.
2. **Default Sub-Roles:**
   * `registration_clerk` – Front-desk patient intake, appointments, token queue management, OPD consultation billing, outpatient lab/radiology/procedure billing, coupon validation, counter cash drawer management, and emergency quick registration.
   * `call_centre_agent` – Telephonic inquiries, patient search (read-only limited demographic fields), appointment booking, reschedule, cancellation, and reminder dispatch. **No billing, no cash handling, no admission rights.**
   * `admission_desk` – Inpatient admissions, bed board reservations, ward transfers, IPD estimates, advance deposits, interim bills, final discharge billing, refund processing, discharge desk execution, and counter cash drawer management.
3. **Module Access Customization:**
   * The Hospital Admin retains the statutory authority to fine-tune individual permissions and extra access overrides via the Hospital Admin `access` module.

---

## 3. Financial Safety Gates & Cash Drawer Governance

1. **Mandatory Open Ledger for Cash (Rule 6):**
   * A receptionist cannot collect a single rupee of cash, nor issue any cash refund, without an active, `open` cash ledger row in `cash_ledgers` tied to their user ID and physical counter location.
   * Any attempt to execute a payment split with `mode = 'cash'` or issue a cash refund without an open ledger will fail with HTTP 422 (`OPEN_CASH_LEDGER_REQUIRED`).
2. **Exact Drawer Arithmetic (Rule 7):**
   * Shift closing cash balancing is calculated strictly from immutable payment records:
     $$\text{Expected Closing} = \text{Opening Balance} + \sum(\text{Cash Receipts}) + \sum(\text{Cash Deposits}) - \sum(\text{Cash Refunds}) - \text{Approved Petty Expenses} + \text{Float In} - \text{Float Out}$$
   * The cashier enters physical cash counts broken down by denomination. If $|\text{Counted} - \text{Expected}| > \text{Hospital Tolerance Limit}$, the discrepancy requires an explicit explanation and raises an approval request (`approval_type = 'cash_difference'`) to Accounts and Hospital Admin.
3. **Petty Cash Expenses:**
   * Emergency counter expenditures recorded in `cash_ledger_entries` require an attached bill photo and reason. Amounts above the admin threshold remain `pending` until approved by the Hospital Admin / Finance Manager.

---

## 4. Bed Flow & Inter-Departmental Collaboration

1. **Strict Bed State Machine (Rule 8):**
   $$\text{available} \xrightarrow{\text{Receptionist Reserve}} \text{reserved} \xrightarrow{\text{Nurse Check-in}} \text{occupied} \xrightarrow{\text{Receptionist Discharge}} \text{cleaning} \xrightarrow{\text{Housekeeping Verify}} \text{available}$$
   * A reservation can return from `reserved` $\rightarrow$ `available` if the patient admission is cancelled prior to nurse check-in.
   * The transition from `reserved` to `occupied` is formally owned by the ward nurse. Until the dedicated nurse portal is activated, the Hospital Admin configuration setting (`allow_desk_bed_receive`) enables the admission desk to confirm ward reception.
2. **Bed Release Financial Gate (Rule 9):**
   * A bed cannot be released to `cleaning` status at the discharge desk unless the final bill status is either fully settled (`paid`) or an approved credit discharge (`credit_discharge` approval).
3. **Terminal Bed Cleaning:**
   * Releasing a bed automatically triggers an entry in `tasks` with `task_type = 'housekeeping'`, linking the bed location to the housekeeping terminal turnaround queue.
4. **Bed Tariff Time Pro-Rating (Rule 10):**
   * Inpatient bed charges follow the `encounter_locations` history. When a patient transfers (e.g., General Ward to ICU), the charge rate switches precisely at the transfer timestamp.

---

## 5. Billing, Pricing & Statutory Scheme Rules

1. **Immutable Admin Tariffs (Rule 3):**
   * Base prices for all consultations, diagnostic tests, procedures, and bed categories originate exclusively from the Hospital Admin price catalog (`price_items`). The receptionist cannot overwrite base unit rates.
2. **Discount & Refund Approvals (Rule 4):**
   * Receptionists may apply discretionary discounts up to their assigned ceiling limit (e.g., 5% or ₹200). Discounts exceeding this threshold lock the bill in `pending_approval` until authorized by the Doctor, MOD, or Hospital Admin.
   * Inpatient refunds exceeding the desk limit require prior approval (`approval_type = 'refund'`).
3. **Aarogyasri & Welfare Scheme Protection (Rule 12):**
   * For patients enrolled under government health insurance schemes (Aarogyasri / Ayushman Bharat / State schemes), package procedure and investigation charges have `patient_share = 0.00` and `payer_share = net`. The front-desk system strictly blocks co-payment collection for package items.
4. **Order Release Gate (Rule 11):**
   * Outpatient diagnostic tests (Lab, Radiology) are placed in `service_orders` with `payment_status = 'unpaid'` and are only released to departmental worklists upon payment confirmation.
   * Inpatient, Emergency, and verified corporate credit patients bypass advance payment (`payment_status = 'deferred'`), ensuring medical diagnosis is never delayed.
5. **Bill Immutability (Rule 14):**
   * Once settled, final bills are locked (`locked = true`). Any adjustments or voiding require an approved cancellation request (`approval_type = 'bill_cancellation'`).

---

## 6. Patient Identification & Duplicate Management

1. **Search Before Registration (Rule 1):**
   * Receptionists are required to search by mobile, UHID, or name before creating a patient record.
   * When registering, if mobile number + similar name (via `pg_trgm`) + approximate age match an existing record, a warning is returned. The clerk may only proceed if explicitly overriding with a verified reason.
2. **Patient Record Merge (Rule 15):**
   * Temporary emergency records ("Unknown Male ~30") and duplicate registrations can be merged into a verified primary patient record.
   * The merge transaction repoints all encounters, bills, payments, charges, orders, coupons, and documents to the primary UHID.
   * The secondary record is marked `status = 'merged'` and retained permanently as an alias. Merges are fully audited and irreversible except by the Super Admin / Hospital Admin.

---

## 7. Atomic Concurrency & Numbering

1. **No Skipped Numbers (Rule 16):**
   * Patient IDs (UHID), OPD numbers, IPD numbers, Bill numbers, Receipt numbers, Deposit vouchers, Refund vouchers, and Shift Ledger codes are generated using PostgreSQL row-level locks (`SELECT ... FOR UPDATE`) on `hospital_settings.counters`.
   * Numbers never skip or duplicate across concurrent desks, and automatically reset across Indian Financial Years (April 1 to March 31) where configured.
