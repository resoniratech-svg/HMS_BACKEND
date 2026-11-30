# Gap Analysis: Receptionist Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Receptionist Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The Receptionist Portal is the **first clinical-operations portal** in the hospital ecosystem. While the Super Admin platform (11 tables) governs the SaaS platform, plans, and tenant billing, and the Hospital Admin portal (16 tables) governs governance, organization setup, masters, pricing catalogs, approval matrices, and hospital settings, the Receptionist Portal is responsible for establishing the **Shared Clinical-Operations Core Data Layer**.

The Receptionist Portal creates and orchestrates the **9 foundational operational tables**:
1. `patients` – Enterprise Master Patient Index (EMPI), demographics, payer profiles, and identity merges.
2. `encounters` – Unified encounter lifecycle encompassing Outpatient (OPD), Inpatient (IPD), Emergency, Day-Care, Tele-consultation, and Diagnostic walk-ins.
3. `encounter_locations` – Granular bed occupancy and transfer history tracking ward/bed movements down to the second.
4. `service_orders` – Diagnostic (Lab, Radiology) and Procedure orders generated either by doctors or walk-in front-desk requests.
5. `charges` – Unified billing ledger capturing every billable service, consultation, test, procedure, and bed-day across the hospital.
6. `bills` – Patient and payer invoices with automated tariff calculations, discount caps, coupon redemptions, and Accounts reconciliation.
7. `payments` – Immutable financial transactions for cash/non-cash receipts, deposits, deposit applications, and refunds.
8. `cash_ledgers` – Shift- and counter-specific cash drawers enforcing denomination counting, float management, and handover reconciliation.
9. `cash_ledger_entries` – Shift petty cash expenditures and drawer adjustments.

These 9 tables form the backbone that subsequent clinical portals (**Doctor, Nurse, Lab, Radiology, Pharmacy, Accounts, Medical Officer on Duty (MOD), and Marketing**) will extend and utilize without duplicating data or creating shadow tables.

---

## 2. Existing Infrastructure & Reusable Platform Assets

The codebase already provides a battle-tested, production-ready foundation that will be reused directly without modification or redundancy:

| Infrastructure Area | Existing Asset / Path | Direct Application in Receptionist Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express, TypeScript Strict | Consistent runtime environment across all modules. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Reused for schema migrations, models, and type-safe query execution. |
| **Multi-Tenant Context** | `tenantContext.ts`, `withTenantSession()` | Injects `app.hospital_id` and `app.user_id` into database sessions for Row-Level Security (RLS). |
| **Branch Scoping** | `branchScope.ts`, `getBranchFilter()` | Restricts front-desk operations to the receptionist's branch location where applicable. |
| **Role Authorization** | `hospitalAuthorize.ts`, `roleTemplates.ts` | Dynamic permission verification combining `roles.permissions`, `users.extra_access`, and hospital plan entitlements. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every patient registration, encounter status update, discount request, refund, bill creation, and shift handover. |
| **Atomic Numbering** | `numbering.ts` (`getNextSequenceNumber`) | Concurrency-safe counter generation with row-level locks on `hospital_settings.counters` (`UHID-`, `OPD-`, `IPD-`, `BILL-`, `REC-`, etc.). |
| **Approval Engine** | `approvals.service.ts` (`approvals` table) | Automatic submission and locking for discounts, refunds, bill cancellations, credit discharges, and cash difference over-limit events. |
| **Coupons & Campaigns** | `coupons.service.ts` (`coupons`, `rules`) | Front-desk coupon validation, referral twin-coupon issuance, and promotional redemption against price items. |
| **Bed Cleaning & Tasks** | `housekeeping.service.ts` (`tasks`, `locations`) | Triggering terminal cleaning tasks upon patient bed release at the discharge desk. |
| **Price Catalogs & Tariffs**| `pricing.service.ts` (`price_items`) | Resolution of consultation rates, lab/radiology charges, and bed-day tariffs based on effective dates and payer tariff schedules. |
| **Print & Templating** | `templateCatalogue.ts`, `pdf.ts`, `templateRenderer.ts` | PDF/HTML rendering for wristbands, attendant passes, OPD receipts, admission forms, general consent forms, and shift ledgers. |
| **Import / Export** | `excel.ts` (`exceljs`) | Bulk export of daily registrations, collections, bed occupancy snapshots, and appointment schedules. |
| **Job Scheduling** | `src/jobs/index.ts` (`node-cron`) | Runner configured for Asia/Kolkata timezone to execute daily bed-day charge generation, appointment reminders, and no-show sweeps. |

---

## 3. Module-by-Module Gap Analysis

### 3.1 Module 1: Dashboard
* **Current State:** The existing `hospital/dashboard` module provides high-level hospital admin KPIs (bed occupancy percentages, staff count, pending admin approvals, overdue tasks).
* **Receptionist Needs:** A real-time, actionable operational dashboard tailored for front-desk clerks and admission desks:
  * Today's appointments (booked / arrived / no-show / cancelled).
  * Waiting queue per doctor with longest waiting times.
  * Walk-ins count today.
  * Unpaid diagnostic and procedure orders awaiting counter billing.
  * Inpatient admission requests pending bed allocation.
  * Live bed availability breakdown by bed type (General, Semi-Private, Private, ICU, NICU).
  * Pending discharge desk clearances (awaiting final billing, payment settlement, or bed release).
  * Current user's counter cash ledger status (Opening balance, Cash collected, Expected in drawer).
  * Low deposit alert counter (IPD patients whose accumulated charges have crossed the hospital's deposit alert percentage).
  * Bills flagged back by Accounts requiring front-desk clarification or correction.
  * Emergency pre-alerts log.
* **Gaps to Address:** Build dedicated Receptionist Dashboard aggregations reading from the new `encounters`, `bills`, `service_orders`, and `cash_ledgers` tables.

### 3.2 Module 2: Patient Registration
* **Current State:** No patient table exists. The existing `users` table models system operators, doctors, nurses, and administrative staff only.
* **Receptionist Needs:**
  * **Search-Before-Create (Rule 1):** Mandatory lookup across mobile number, patient name, Patient ID (UHID), and ABHA number before creating a new record. Trigram fuzzy search using `pg_trgm` on `full_name`.
  * **Duplicate Detection Warning:** If mobile number + similar name + age matches an existing active patient, return a duplicate warning response; allow creation only when explicitly confirmed with reason.
  * **Quick Registration:** Minimal mandatory fields for rapid front-desk intake: Title, Full Name, Age / DOB, Gender, Mobile, City, Payer Type, Referred By.
  * **Full Registration:** Extended demographics: Address lines, district, state, pincode, masked ID proofs (Aadhaar, Passport, Voter ID), ABHA number, guardian/emergency contact, blood group, occupation, marital status, photo, known allergies, existing conditions, language, and signed consents (data sharing, marketing).
  * **Payer Details:** Corporate (company, employee ID, approval letter), Insurance (TPA/insurer party, policy no, member ID, card upload), Scheme / Aarogyasri (scheme name, beneficiary ID, card upload).
  * **Referral Tracking & Automatic Coupons:**
    * Employee referral: Linked to `users.id` for staff tracking.
    * Existing patient referral: Triggers `coupons.service.issueReferralTwinCoupons()` to issue one coupon for the referring patient (next visit) and one for the new patient (current visit).
    * Referral partner: Linked to `parties` of type `referral_partner` (RMP, sarpanch, clinic) for marketing commission reports.
    * Outside doctor: Records doctor name and clinic for diagnostic referral tracking.
  * **Special Registrations:**
    * Unknown patient (Emergency): Generates temporary ID (e.g., "Unknown Male ~30"), sets `flags = {'unknown'}`, flagged for later merge.
    * Newborn registration: Linked to mother's `patient_id`, named "Baby of <Mother Name>", capturing birth timestamp, gender, and birth weight.
    * VIP / Restricted flag: Hides / masks patient name on queue screens and public boards.
  * **Patient Merge (Rule 15):** Allows combining an unknown or duplicate patient record into a primary patient record. All encounters, bills, payments, orders, coupons, and documents re-point to the primary; duplicate is marked `status = 'merged'`; fully audited and restricted from casual reversal.
* **Gaps to Address:** Create `patients` table, patient schemas, registration controller/service, duplicate verification engine, document upload handler, and merge transaction logic.

### 3.3 Module 3: Appointments
* **Current State:** Doctor schedules are configured in `users.profile.opd_schedule` during Hospital Admin onboarding, but no booking entity exists.
* **Receptionist Needs:**
  * Slot calculation engine: Reads doctor profile (working days, start/end time, slot duration in minutes, break times, room number, leave dates) to compute available slots for any target date.
  * Appointment booking: Associates patient, department, doctor, target slot, visit kind (new / follow-up / free follow-up), booking channel (front_desk, phone, app, whatsapp, tele), and receptionist notes.
  * Overbooking prevention: Rejects double bookings on the same slot unless the doctor's profile explicitly sets `allow_overbooking = true`.
  * Status transitions: `booked` $\rightarrow$ `arrived` (creates visit encounter & token) $\rightarrow$ `completed`, `cancelled`, or `no_show`.
  * Rescheduling & Cancellation: Requires cancellation reason and updates calendar slots.
  * Recurring / Day-Care Series: Generates a linked series of scheduled encounters (e.g., Dialysis Mon/Wed/Fri for $N$ sessions).
* **Gaps to Address:** Implement appointment management inside the unified `encounters` table with slot availability generation and schedule validation.

### 3.4 Module 4: Queue & Tokens
* **Current State:** No queue management or token generation infrastructure.
* **Receptionist Needs:**
  * Visit creation: For walk-in arrivals or arrived appointments, generate an Outpatient visit record in `encounters`.
  * Auto-numbering: Increment the doctor's daily token sequence (`token_no` reset daily per doctor) and generate the formal visit sequence (`opd_visit`).
  * Priority routing: Assign priority badges (`senior`, `pregnant`, `emergency`, `disabled`) affecting call order.
  * Live Queue Actions: `call_next`, `skip`, `recall`, `move` (transfer patient to another doctor with mandatory reason), `cancel`.
  * Public Queue Display Feed: Specialized endpoint for waiting area screens returning token numbers, room numbers, and masked patient names (`A**** K****`) without clinical indicators.
  * Automatic Consultation Bill Creation: If the hospital setting specifies `collect_before_consultation = true`, immediately prepare the OPD consultation bill.
* **Gaps to Address:** Queue controller, token assignment logic, doctor queue status transitions, and public display serializer.

### 3.5 Module 5: Billing (OPD, Diagnostics, Procedures, IPD)
* **Current State:** The platform contains super-admin tenant subscription billing (`invoices` table), but zero patient-facing billing engines.
* **Receptionist Needs:**
  * **Unified Charge & Bill Models:** `charges` records line items; `bills` groups charges and handles invoice totals, discounts, taxes, and payer splits.
  * **Tariff Price Resolution (Rule 3):** Rates must be dynamically pulled from `price_items` matching the patient's tariff party, doctor, service code, and effective date. Receptionists can never modify base unit rates.
  * **Discount Controls & Approval Gate (Rule 4):**
    * Receptionist can input a discount amount/percentage with mandatory reason.
    * If the discount exceeds the receptionist's permitted limit (configured in `hospital_settings.billing` or user profile), the bill is locked in `pending_approval` status, and an entry is created in `approvals` table.
    * Doctor discounts specified during consultation appear as pre-authorized line discounts.
  * **Coupon Application (Rule 5):** Validates coupon against patient ID, eligible services, validity dates, and remaining uses; recalculates net bill totals.
  * **Split Payments & Modes:** Cash, Card, UPI, Cheque, Bank Transfer with transaction reference numbers.
  * **Open Cash Ledger Requirement (Rule 6):** Any cash component in a payment or refund strictly requires an active, `open` cash ledger for that user and counter.
  * **Sub-module 5a: OPD Consultation Billing:** Free follow-up window check (consultation rate becomes ₹0 with line reason "free follow-up" if within configured days).
  * **Sub-module 5b: Lab & Radiology Billing:**
    * Source 1: Doctor-ordered tests appearing as "unpaid orders".
    * Source 2: Walk-in / outside prescriptions where the receptionist selects tests from catalog, attaches outside doctor details, and uploads prescription.
    * **Order Release Gate (Rule 11):** Payment immediately transitions `service_orders.payment_status` to `paid` and `status` to `released`, notifying diagnostic departments.
  * **Sub-module 5c: Procedures & OPD Services:** Billing minor procedures (dressings, injections, nebulizations, ECG) from the price catalog.
  * **Sub-module 5d: IPD Billing:**
    * Admission Estimate: Generation and printing of financial estimates.
    * Inpatient Deposits: Collection of advance deposits (cash percentage or insurance co-pay) issuing deposit receipts.
    * Running Bill: Real-time aggregation of all posted charges (bed days, nursing, doctor rounds, lab, pharmacy, consumables) and remaining deposit balance.
    * Deposit Alert: Visual warning when accumulated charges cross the deposit alert percentage (e.g., 80% or 100% of deposit).
    * Interim Bill: Snapshot bill printout without closing charges.
    * Final Bill & Settlement: Consolidates all stay charges, applies insurance pre-approved amounts from Accounts, ensures Aarogyasri package items are ₹0 to patient (Rule 12), settles remaining balance or issues refund.
    * Credit Discharge: Allowing discharge with outstanding balance requires approval (Rule 9).
    * Bill Locking (Rule 14): Final settled bills are immutable; alterations require formal cancellation approval.
* **Gaps to Address:** Build `charges`, `bills`, and `payments` tables, pricing resolution service, discount approval integration, coupon redemption, receipt printing, and IPD settlement calculations.

### 3.6 Module 6: Cash Ledger
* **Current State:** No shift or counter cash drawer ledger.
* **Receptionist Needs:**
  * **Drawer Opening:** Select counter (`locations` where `location_type = 'counter'`), specify shift name, enter opening cash broken down by currency denominations (₹500, ₹200, ₹100, ₹50, ₹20, ₹10, coins), record float handover from previous ledger or Accounts float.
  * **One Open Ledger Rule:** A user cannot have more than one open ledger at any counter simultaneously.
  * **Live Drawer Tracking:**
    $$\text{Expected Closing} = \text{Opening Balance} + \sum(\text{Cash Receipts \& Deposits}) - \sum(\text{Cash Refunds}) - \text{Approved Petty Expenditures} + \text{Float In} - \text{Float Out}$$
  * Non-cash collections (Card, UPI, Cheque, Bank Transfer) summarized separately for bank reconciliation.
  * Petty Cash Expenditures: Entry of emergency shift expenses with category, recipient, reason, bill photo, and approval requirement if exceeding limit.
  * **Drawer Closing & Handover:** Count physical cash denominations, calculate difference (Short / Excess). If difference exceeds allowed threshold, trigger approval request to Accounts / Hospital Admin.
  * Shift Handover: Record cash handed over to Accounts and float retained for the incoming receptionist.
* **Gaps to Address:** Build `cash_ledgers` and `cash_ledger_entries` tables, denomination calculation utilities, live reconciliation logic, handover acknowledgment, and shift closing printout.

### 3.7 Module 7: Coupons
* **Current State:** Hospital Admin coupons service (`coupons.service.ts`) supports campaign rules and coupon creation.
* **Receptionist Needs:**
  * Front-desk lookup by patient ID or phone number.
  * Validate coupon applicability against proposed billing lines.
  * Manual coupon issuance (only if permitted by hospital settings, strictly capped by daily allowance).
  * Auto-generated referral coupons (via Module 2e).
* **Gaps to Address:** Create lightweight receptionist coupon controller and routes wrapping `src/modules/hospital/coupons/coupons.service.ts`.

### 3.8 Module 8: Admissions & Beds
* **Current State:** `locations` table stores wards, rooms, and beds with `bed_status` (`available`, `reserved`, `occupied`, `cleaning`, `blocked`), but lacks patient-encounter linkage, transfer history, and admission workflows.
* **Receptionist Needs:**
  * **Bed Board:** Interactive view of all beds grouped by branch, ward, and room, filtered by status, bed type, and gender, showing patient initials and elapsed duration.
  * **Admission Requests:** Doctor-initiated admission requests waiting in queue. Support verbal requests entered by receptionist if enabled by Admin settings.
  * **Admit Patient:** Assign IPD number, capture admission timestamp, primary consultant, treating doctor, department, attendant details, MLC flag, upload signed general consent, show estimate, collect advance deposit, and allocate bed (Bed status transitions from `available` $\rightarrow$ `reserved`).
  * **OPD-to-IPD Conversion:** When an outpatient is admitted on the same day, close the OPD visit as `admitted` and link to IPD encounter; roll eligible same-day diagnostic tests into the IPD bill.
  * **Nurse Occupancy Confirmation (Rule 8):** When patient physically reaches the ward, the nurse confirms check-in (Bed status $\rightarrow$ `occupied`; bed-day charging clock begins).
  * **Bed Transfers:** Doctor or patient requests bed change (ward to ICU, step-down, or room upgrade). Receptionist reserves new bed; nurse accepts transfer; old bed moves to `cleaning` (triggering housekeeping task); bed tariff switches precisely at transfer timestamp (Rule 10).
  * **Discharge Desk:** Multi-stage discharge tracker:
    1. Discharge Advised (Doctor)
    2. Summary Signed (Doctor)
    3. Pharmacy Returns Done (Pharmacist)
    4. Final Bill Prepared (Receptionist)
    5. Payer Clearance (Accounts)
    6. Settled / Credit Approved (Receptionist / Accounts)
    7. Patient Departed
    8. Bed Released (Bed status $\rightarrow$ `cleaning`, triggering housekeeping terminal clean).
  * **Bed Release Gate (Rule 9):** Bed release is strictly blocked until bill is settled or credit discharge is approved.
  * **Special Discharge Types:** Normal, On Request, LAMA (Leave Against Medical Advice with signed form upload), Transferred Out, Absconded, Expired (MCCD certificate tracking and body handover record).
  * **Day-Care Series:** Booking recurring day-care encounters with same-day admission and discharge.
* **Gaps to Address:** Create `encounter_locations` table, core bed-flow state machine, admission controller/service, discharge desk tracker, and bed release hooks.

### 3.9 Module 9: Emergency Desk
* **Current State:** No emergency registration or triage flow.
* **Receptionist Needs:**
  * **Pre-Alert Log:** Front-desk log for incoming ambulances or emergency calls (expected arrival, age/gender, preliminary reason, caller contact).
  * **Emergency Quick Registration:** Rapid intake with unknown identity allowed ("Unknown Male ~40").
  * **Emergency Encounter:** Auto-generate ER number, record brought-by details, Medico-Legal Case (MLC) flag, and police notification details.
  * **Deferred Billing (Rule 13):** Emergency clinical care and investigations are never blocked by billing or advance payments. Orders are released immediately with `payment_status = 'deferred'`.
  * **Emergency-to-IPD Transfer:** Direct admission from ER to ICU or OT.
  * **Identity Resolution:** Update demographics or merge temporary unknown record once patient identity is verified by family.
* **Gaps to Address:** Pre-alert tracking, emergency encounter schemas, deferred order release logic, and identity update endpoints.

### 3.10 Module 10: Reports (Receptionist Scope)
* **Current State:** Hospital admin reports cover financial P&L, stock consumption, and doctor target performance.
* **Receptionist Needs:** Front-desk specific operational and financial reports:
  * Registrations report (New vs Repeat, demographics breakdown, referral sources).
  * Appointments report (Booked, Arrived, Cancelled, No-show rates per doctor).
  * Visits and waiting times report (Average wait per department and doctor).
  * Collections report (Cross-tabulated by payment mode: cash, card, UPI, bank and bill type: OPD, lab, rad, IPD).
  * My Bills & Cashier report (Bills created by current logged-in receptionist).
  * Discounts & Approvals report (Discounts granted and pending approvals).
  * Coupons redemption report.
  * Refunds report (Cash and digital refunds issued).
  * Inpatient deposits report (Deposits collected, utilized, and unapplied balances).
  * Counter cash ledgers history and shift discrepancies.
  * Inpatient census report (Admissions, discharges, transfers, bed turnaround times).
  * Bed occupancy snapshot report.
  * Pending bills & outstanding credit balances report.
  * Referral partner volume report.
  * Formats: JSON, Excel export (`.xlsx`), and Printable PDF (`.pdf`).
* **Gaps to Address:** Reports controller, aggregation queries, and export formatters in `src/modules/hospital/reception/reports/`.

---

## 4. Technical Architecture & Structural Organization

To ensure maintainability, clear separation of concerns, and future extensibility across later clinical portals, the technical build will be structured into two primary directory layers under `src/modules/hospital/`:

### 4.1 Shared Core Services (`src/modules/hospital/core/`)
These services encapsulate the domain rules, state machines, and database operations for the 9 core operational tables. Later portals (Doctor, Nurse, Lab, Radiology, Pharmacy, Accounts) will import these directly:
* `patients.core.ts` – UHID creation, duplicate matching, demographic updates, and patient merge transactions.
* `encounters.core.ts` – Encounter lifecycle transitions, appointment slot locking, and queue state changes.
* `bed-flow.core.ts` – Concurrency-safe bed status transitions (`available` $\rightarrow$ `reserved` $\rightarrow$ `occupied` $\rightarrow$ `cleaning`), location history logging, and transfer management.
* `orders.core.ts` – Order generation, walk-in diagnostic order intake, and payment-triggered order release.
* `charges.core.ts` – Posting billable charges from all clinical departments, tariff rate resolution, and GST calculations.
* `bills.core.ts` – Invoice compilation, discount limits verification, coupon application, payer split rules, and final bill locking.
* `payments.core.ts` – Multi-split payments, receipt numbering, deposit ledger management, and refund processing.
* `cash-ledgers.core.ts` – Shift drawer management, live balance reconciliation, and cashier handover.

### 4.2 Receptionist Portal (`src/modules/hospital/reception/`)
The front-desk HTTP API layer containing routes, controllers, and input validators (Zod schemas):
* `patients/` – Search, quick/full registration, documents, merges, patient cards.
* `appointments/` – Slot availability, booking, reschedule, cancel, day-care series.
* `queue/` – Walk-in visits, token issuing, call/skip/recall, public queue display.
* `billing/` – OPD, lab, radiology, procedure, and IPD billing, estimates, deposits, settlements.
* `cash-ledger/` – Open, close, expenditures, handover, print.
* `coupons/` – Front-desk coupon validation and redemption wrapper.
* `admissions/` – Bed board, admission requests, admissions, transfers, discharge desk.
* `emergency/` – Pre-alerts, ER intake, deferred billing.
* `reports/` – Front-desk collections, registrations, census, shift reports.

### 4.3 Statutory Clinical Shield (Rule 2)
A core architectural requirement is that **receptionists must never see diagnoses, clinical notes, lab results, or prescriptions**:
* In `service_orders`, the `clinical` JSONB column stores doctor test indications, clinical histories, and lab findings. The receptionist serializers and queries will strictly omit this column.
* In `encounters`, clinical SOAP notes and diagnostic summaries are omitted from receptionist responses; only non-clinical administrative reasons (e.g., "Planned Gallbladder Surgery", "Routine Checkup") and department/doctor attributions are returned.
* A specialized view or selective Prisma select projections (`select: { id: true, serviceName: true, ... }`) will be systematically enforced across all receptionist endpoints.

---

## 5. Summary of Gaps & Execution Sequence

```mermaid
flowchart TD
    G0["Phase 0: Architecture, Gap Analysis & Data Model Documentation"] --> G1["Phase 1: DB Migration (9 Tables) & Core Services Skeleton"]
    G1 --> G2["Phase 2: Patient Registration, Search & Identity Merge"]
    G2 --> G3["Phase 3: Appointments, Queue & Token Management"]
    G3 --> G4["Phase 4: Cash Ledger (Open, Close, Drawer Balances)"]
    G4 --> G5["Phase 5: Billing, Tariff Lookups, Discounts, Coupons & Payments"]
    G5 --> G6["Phase 6: Bed Board, Admissions, Transfers & Discharge Desk"]
    G6 --> G7["Phase 7: Emergency Desk, Shift Handover, Reports & Cron Jobs"]
    G7 --> G8["Phase 8: Comprehensive Rule Verification, Swagger Docs & Review"]
```

The gap analysis demonstrates that while foundational platform utilities are fully present, the hospital clinical-operations core data layer and front-desk workflows are completely new. Proceeding through the 8 execution phases will systematically implement this robust foundation.
