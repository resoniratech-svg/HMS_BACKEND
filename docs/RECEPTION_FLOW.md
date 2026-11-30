# Receptionist Portal Flow — Front Desk Clinical Operations & Shared Core Backend

A comprehensive end-to-end operational guide for Front Desk Receptionists, Registration Clerks, Call Centre Agents, Admission Desk Officers, and Cashiers operating the Multi-Tenant Hospital Management System (HMS) backend.

**Base Path:** `/api/v1/hospital/reception`  
**Public Displays Path:** `/api/v1/public/hospital/queue`  
**All protected endpoints require:** `Authorization: Bearer <access_token>`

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
1. [Architecture & Multi-Tenancy Overview](#1-architecture--multi-tenancy-overview)
2. [The 9 Shared Core Tables (PART R9)](#2-the-9-shared-core-tables-part-r9)
3. [Business Rules 1–17 Governance](#3-business-rules-117-governance)
4. [Module 1: Front Desk Dashboard](#4-module-1-front-desk-dashboard)
5. [Module 2: Patient Registration & Master Index (EMPI)](#5-module-2-patient-registration--master-index-empi)
6. [Module 3: Doctor Schedules & Appointments](#6-module-3-doctor-schedules--appointments)
7. [Module 4: Queue & Token Engine (Including Public TV Display Feed)](#7-module-4-queue--token-engine-including-public-tv-display-feed)
8. [Module 5: Counter Billing (OPD, Diagnostic Orders & IPD)](#8-module-5-counter-billing-opd-diagnostic-orders--ipd)
9. [Module 6: Counter Cash Ledger & Shift Drawer Operations](#9-module-6-counter-cash-ledger--shift-drawer-operations)
10. [Module 7: Coupons, Promotions & Goodwill Discounts](#10-module-7-coupons-promotions--goodwill-discounts)
11. [Module 8: Admissions, Live Bed Board & Discharge Desk](#11-module-8-admissions-live-bed-board--discharge-desk)
12. [Module 9: Emergency Desk, Pre-Alerts & MLC Police Governance](#12-module-9-emergency-desk-pre-alerts--mlc-police-governance)
13. [Module 10: Operational Reports & Excel Export](#13-module-10-operational-reports--excel-export)
14. [Automated Background Scheduled Jobs](#14-automated-background-scheduled-jobs)
15. [Downstream Portal Integration Contracts](#15-downstream-portal-integration-contracts)

---

## 1. Architecture & Multi-Tenancy Overview

The Receptionist Portal is the **first clinical-operations portal** in the multi-tenant SaaS hospital system. It creates and maintains the foundational shared operational tables that will later be consumed and extended by the Doctor, Nurse, Lab, Radiology, Pharmacy, Accounts, Medical Records (MRD), and Marketing portals.

1. **Row-Level Security (RLS):**
   * PostgreSQL RLS is enabled and forced (`FORCE ROW LEVEL SECURITY`) on all 9 core clinical tables.
   * Every request through tenant middleware sets the session variables:
     ```sql
     SET LOCAL app.hospital_id = '<hospital_uuid>';
     SET LOCAL app.user_id = '<user_uuid>';
     ```
   * Queries are constrained across all tenants and branches.
2. **Branch Scoping:**
   * Where `branch_id` exists (`encounters`, `bills`), operational listings and numbering counters automatically scope to the branch location.
3. **Strict 9 Tables Rule (PART R9):**
   * Exactly 9 new tables are introduced: `patients`, `encounters`, `encounter_locations`, `service_orders`, `charges`, `bills`, `payments`, `cash_ledgers`, `cash_ledger_entries`.
   * Downstream portals extend these tables without duplicating data models.
4. **Zero Deletions (Financial & Clinical):**
   * Operational records are never deleted (`DELETE`). Records are cancelled or voided using explicit status transitions, mandatory reasons, and approval references (`approvals` table).
5. **Strict Clinical Shield (Rule 3):**
   * Front-desk operators **never** see diagnoses, ICD codes, clinical case notes, lab report parameters, or medication prescriptions. Orders appear purely as billable service names and price items.

---

## 2. The 9 Shared Core Tables (PART R9)

| Table | Purpose | Downstream Portals Extending It |
|---|---|---|
| `patients` | Enterprise Master Patient Index (EMPI) | Doctor, Nurse, Lab, Pharmacy, Accounts, Marketing |
| `encounters` | Unified encounter: OPD visits, Appointments, IPD Admissions, ER, Day-care | Doctor (consultations), Nurse (ward care), MOD |
| `encounter_locations` | Bed stay tenure, ward movements, transfer history | Nurse, Housekeeping |
| `service_orders` | Diagnostic orders (Lab, Radiology, Procedures, OT) | Doctor (order entry), Lab (phlebotomy/testing), Radiology |
| `charges` | Financial charge ledger items with GST, rates, and discounts | Accounts (revenue audit, tariffs) |
| `bills` | Final invoices, interim bills, credit bills, claims | Accounts (TPA verification, insurance claims, audits) |
| `payments` | Split payment receipts, deposits, refunds | Accounts (cash office, bank reconciliation) |
| `cash_ledgers` | Shift drawer register with opening float and counted denominations | Accounts (handover verification) |
| `cash_ledger_entries` | Counter petty expenses, handover receipts, float injections | Accounts (cash audit) |

---

## 3. Business Rules 1–17 Governance

- **Rule 1: Search Before Register & Duplicate Prevention:** Fast trigram fuzzy search on name and mobile check. Returns duplicate warning score if mobile + matching name + age match.
- **Rule 2: EMPI & UHID Generation:** Autonomous sequential UHID generation via hospital settings counters (`counters.patient`).
- **Rule 3: Clinical Shield:** Strict masking of clinical data from receptionist views; orders appear only as billing items.
- **Rule 4: Doctor Schedules & Overbooking:** Slot-based scheduling with max overbooking threshold enforcement and walk-in token generation.
- **Rule 5: Queue Engine State Machine:** Transitions: `booked` -> `arrived` -> `waiting` -> `with_doctor` -> `completed` / `skipped` / `no_show` / `cancelled`.
- **Rule 6: Mandatory Open Cash Ledger:** No cash payment or cash refund can be executed without an active open ledger assigned to the counter and user.
- **Rule 7: Counter Drawer Reconciliation:** Shift closing requires counted denominations. Discrepancies exceeding hospital tolerance generate approval escalation records.
- **Rule 8: Inpatient Bed Release Checklist:** Bed cannot be released until final bill is settled (`balance = 0`), deposit account balance = 0, and no unbilled pending orders exist.
- **Rule 9: Bed Turnaround & Housekeeping Trigger:** Moving or releasing a bed transitions its status to `cleaning` and automatically generates a housekeeping task (`tasks` table).
- **Rule 10: Emergency Bypass:** Triage admissions, unknown unconscious patients, and fast-track diagnostic orders execute immediately without prepayment barriers.
- **Rule 11: Tariff Integrity:** Rates strictly derived from `price_items`. Front-desk operators cannot modify base prices.
- **Rule 12: Split Payments & Multi-Mode Receipts:** Payments accept arbitrary splits between `cash`, `card`, `upi`, `cheque`, and `deposit_adjustment`.
- **Rule 13: Discount Authorization:** Front-desk discounts exceeding percentage threshold require approval workflow integration.
- **Rule 14: Dual Referral Coupons:** Registering a patient with patient referral generates two coupons automatically: one for the referrer (next visit) and one for the new patient.
- **Rule 15: Clinical Writing Safeguard:** Front-desk operations are administrative; clinical order placement is restricted to verified clinical registrations or emergency fast-track.
- **Rule 16: Medico-Legal Case (MLC) Governance:** Generates permanent sequential MLC number, records police station, constable details, FIR/GD, and produces printable police intimation slips.
- **Rule 17: Shift Handover & End-of-Day Audit:** Automated background jobs for midnight unclosed ledger warnings and EOD appointment no-show transitions.

---

## 4. Module 1: Front Desk Dashboard

### Endpoint: `GET /api/v1/hospital/reception/dashboard`
Returns live operational counters, queue wait times, bed availability, and cash status.

**Response Structure:**
```json
{
  "success": true,
  "data": {
    "appointmentsToday": { "booked": 12, "arrived": 5, "completed": 20, "noShow": 1 },
    "waitingQueue": { "totalWaiting": 8, "longestWaitMinutes": 24 },
    "unpaidOrders": { "count": 3, "totalAmount": 2450.0 },
    "bedAvailability": { "totalBeds": 50, "available": 22, "occupied": 20, "cleaning": 5, "blocked": 3 },
    "myLedger": { "status": "open", "openingBalance": 2000.0, "expectedClosing": 7500.0 },
    "depositsLow": [ { "encounterNo": "IPD-2026-0001", "patientName": "Sunil Sharma", "depositBalance": 500.0 } ],
    "emergencyPreAlerts": [ { "ambulanceNo": "DL-01-108", "etaMinutes": 8, "caseType": "trauma" } ]
  }
}
```

---

## 5. Module 2: Patient Registration & Master Index (EMPI)

### 2.1 Search Before Register (Rule 1)
`GET /api/v1/hospital/reception/patients/search?q=9876543210`
* Trigram search across `full_name`, `mobile`, `patient_no`, and `abha_number`.
* Flags returned: `vip`, `mlc`, `unknown`, `restricted`, `merged`.

### 2.2 Quick Registration (Default Front-Desk Flow)
`POST /api/v1/hospital/reception/patients/quick`
```json
{
  "title": "Mr",
  "fullName": "Rajesh Kumar",
  "gender": "male",
  "ageYears": 35,
  "mobile": "9876543210",
  "city": "Mumbai",
  "payerType": "cash",
  "referralType": "self"
}
```

### 2.3 Full Registration & Demographic Updates
`POST /api/v1/hospital/reception/patients/full`
* Captures address, ID proof (masked display), ABHA number, emergency guardian contacts, blood group, allergies (as told), and data sharing consents.

### 2.4 Patient Record Merging (Duplicate Resolution)
`POST /api/v1/hospital/reception/patients/merge`
* Moves all encounters, bills, charges, and payments to the primary record.
* Marks duplicate as `status = 'merged'`, pointing `mergedIntoId` to the primary.

---

## 6. Module 3: Doctor Schedules & Appointments

### 3.1 Doctor Slot Calculation
`GET /api/v1/hospital/reception/appointments/slots?doctorId=<UUID>&date=2026-10-15`
* Calculates active slots, slot length (e.g. 15 mins), breaks, and overbooking capacity.

### 3.2 Book Appointment
`POST /api/v1/hospital/reception/appointments/book`
```json
{
  "patientId": "<UUID>",
  "doctorId": "<UUID>",
  "departmentId": "<UUID>",
  "slotTime": "2026-10-15T10:30:00.000Z",
  "slotMinutes": 15,
  "visitKind": "new",
  "channel": "walk_in"
}
```

### 3.3 Patient Arrival & Token Issuance
`POST /api/v1/hospital/reception/appointments/:encounterId/arrive`
* Transitions appointment from `booked` to `arrived` / `waiting`.
* Issues sequential token number for the doctor's consultation session.

---

## 7. Module 4: Queue & Token Engine

### 4.1 Live Queue List
`GET /api/v1/hospital/reception/queue/live?doctorId=<UUID>`
* Returns active consultation queue ordered by token number.

### 4.2 Queue Calling Actions
- `POST /api/v1/hospital/reception/queue/:encounterId/call`: Calls next patient (`status: 'with_doctor'`).
- `POST /api/v1/hospital/reception/queue/:encounterId/skip`: Marks patient as skipped.
- `POST /api/v1/hospital/reception/queue/:encounterId/complete`: Marks consultation completed.

### 4.3 Public TV Waiting Room Display Feed (Unauthenticated)
`GET /api/v1/public/hospital/queue/tv-display?hospitalId=<UUID>&departmentId=<UUID>`
* Sanitized, real-time public feed designed for waiting room TV screens.
* Masks VIP and restricted patient names automatically.

---

## 8. Module 5: Counter Billing (OPD, Diagnostic Orders & IPD)

### 8.1 Price Lookup & Preview
`GET /api/v1/hospital/reception/billing/price-items?q=consultation`  
`POST /api/v1/hospital/reception/billing/preview`: Calculates gross, itemized GST, discounts, and net bill amounts.

### 8.2 OPD Consultation Billing
`POST /api/v1/hospital/reception/billing/opd-consultation`
```json
{
  "encounterId": "<UUID>",
  "priceItemId": "<UUID>",
  "payment": {
    "splits": [{ "mode": "cash", "amount": 500.0 }],
    "ledgerId": "<UUID>"
  }
}
```

### 8.3 Unpaid Diagnostic Orders Billing
`GET /api/v1/hospital/reception/billing/unpaid-orders?patientId=<UUID>`  
`POST /api/v1/hospital/reception/billing/order-services`: Generates consolidated bill for pending lab, radiology, and procedure orders with split payments.

### 8.4 IPD Advance Deposits & Final Discharge Bill
- `POST /api/v1/hospital/reception/billing/ipd/deposit`: Collects advance deposit against IPD encounter.
- `POST /api/v1/hospital/reception/billing/ipd/final`: Pulls all stay charges (bed days, nursing, procedures, pharmacy), adjusts collected deposits, settles balance, and generates final bill.
- `GET /api/v1/hospital/reception/billing/bills/:billId/print`: Formatted printable invoice with tax breakup.

---

## 9. Module 6: Counter Cash Ledger & Shift Drawer Operations

### 9.1 Open Shift Drawer (Rule 6)
`POST /api/v1/hospital/reception/cash-ledgers/open`
```json
{
  "counterId": "<UUID>",
  "openingBalance": 3000.0,
  "shiftName": "Morning Shift",
  "openingDenominations": { "500": 4, "200": 3, "100": 4 }
}
```

### 9.2 Current Active Drawer & Live Summary
`GET /api/v1/hospital/reception/cash-ledgers/current`
* Returns current user's open ledger with live collections, refunds, and expected cash in drawer.

### 9.3 Petty Cash Expenditure
`POST /api/v1/hospital/reception/cash-ledgers/:ledgerId/petty-cash`
* Records authorized cash expenses (courier, tea/snacks, supplies) reducing expected drawer closing.

### 9.4 Close Drawer with Denomination Count (Rule 7)
`POST /api/v1/hospital/reception/cash-ledgers/:ledgerId/close`
```json
{
  "closingDenominations": { "500": 10, "200": 5, "100": 10 },
  "differenceReason": "Minor rounding variance"
}
```
* If counted cash differs from expected cash beyond tolerance, automatically escalates an approval record to Hospital Admin / Accounts.

### 9.5 Shift Handover Summary
`GET /api/v1/hospital/reception/cash-ledgers/:ledgerId/handover-summary`
* Provides comprehensive handover sheet: cash collected, digital UPI/card collections, token counts, and bed movements during the shift.

---

## 10. Module 7: Coupons, Promotions & Goodwill Discounts

### 10.1 Validate & Apply Coupon (Rule 14)
`POST /api/v1/hospital/reception/coupons/validate`
* Validates coupon code against minimum bill value, expiry date, maximum usage, and applicable departments.

### 10.2 Dual Referral Coupon Rule Execution
* When an existing patient refers a new patient during registration, two coupons are generated automatically:
  1. `REF-NEW-XXXX`: Applied to current visit.
  2. `REF-RET-XXXX`: Emailed/SMS'd to the referrer for their next consultation.

---

## 11. Module 8: Admissions, Live Bed Board & Discharge Desk

### 11.1 Live Bed Board (Module 8a)
`GET /api/v1/hospital/reception/admissions/beds/board`
* Ward-by-ward grid displaying bed status badges (`available`, `occupied`, `cleaning`, `blocked`, `reserved`), patient details, and deposit low alerts.

### 11.2 Bed Reservation
`POST /api/v1/hospital/reception/admissions/beds/:bedId/reserve`  
`POST /api/v1/hospital/reception/admissions/beds/:bedId/cancel-reservation`

### 11.3 IPD Patient Admission (Module 8b & Rule 6)
`POST /api/v1/hospital/reception/admissions/admit`
* Generates IPD number, allocates bed, records primary and secondary attendant passes, accepts initial deposit, and generates printable admission kit.

### 11.4 Bed Transfers (Module 8c & Rule 9)
`POST /api/v1/hospital/reception/admissions/transfer`
* Moves patient to target bed, sets source bed to `cleaning`, and triggers housekeeping cleaning task.

### 11.5 Discharge Clearance Checklist (Module 8d, Rules 8 & 9)
`GET /api/v1/hospital/reception/admissions/discharges/:encounterId/checklist`
* Verifies Rule 8 release requirements:
  1. Discharge advised by doctor.
  2. Zero unbilled orders.
  3. Final bill status is `paid` / `settled` (`balance = 0`).
  4. Advance deposit balance cleared / refunded (`deposit = 0`).

### 11.6 Bed Release & Gate Pass
`POST /api/v1/hospital/reception/admissions/release-bed`: Releases bed to housekeeping, closes encounter.  
`GET /api/v1/hospital/reception/admissions/discharges/:encounterId/print`: Generates printable Gate Pass (`GP-<ENCOUNTER_NO>`) and discharge clearance slip.

---

## 12. Module 9: Emergency Desk, Pre-Alerts & MLC Police Governance

### 12.1 Ambulance Pre-Alerts
`POST /api/v1/hospital/reception/emergency/pre-alerts`  
`GET /api/v1/hospital/reception/emergency/pre-alerts`
* Logs incoming ambulance arrival ETA, trauma case type, and live vitals.

### 12.2 Emergency Quick Registration (Rule 10)
`POST /api/v1/hospital/reception/emergency/register`
* **Unknown Patients**: Automatic placeholder identity `"Unknown Male ~32y"`, temporary ID, flags `['unknown', 'mlc']`.
* **Triage Bed Allocation**: Bed allocated directly in emergency triage bay without payment barrier.
* **MLC Registration**: Generates sequential `MLC-YYYY-XXXX` registration, records police station, constable belt number, and FIR/GD.

### 12.3 Fast-Track Diagnostic Orders (Rule 10)
`POST /api/v1/hospital/reception/emergency/orders/fast-track`
* Creates `stat` diagnostic service orders (blood crossmatch, CT scan) executed immediately without billing barrier.

### 12.4 Police MLC Intimation Form
`GET /api/v1/hospital/reception/emergency/mlc/:encounterId/intimation`
* Generates formatted legal intimation letter for police Station House Officer and hospital MLC register.

---

## 13. Module 10: Operational Reports & Excel Export

All report endpoints support JSON response and binary Excel download via `?format=excel`.

- `GET /api/v1/hospital/reception/reports/collections`: Daily Collection Register by mode (`cash`, `upi`, `card`, `cheque`) and counter.
- `GET /api/v1/hospital/reception/reports/opd-consultations`: Doctor-wise OPD consultations, token counts, and visit types.
- `GET /api/v1/hospital/reception/reports/bed-occupancy`: Total beds, category breakdown, occupied beds, and occupancy percentage.
- `GET /api/v1/hospital/reception/reports/department-billing`: Department revenue distribution.
- `GET /api/v1/hospital/reception/reports/discounts`: Front-desk discount register with reasons and approval references.
- `GET /api/v1/hospital/reception/reports/refunds`: Refund register with payment voucher references.
- `GET /api/v1/hospital/reception/reports/cancellations`: Voided visits, bills, and orders with cancellation audit reasons.
- `GET /api/v1/hospital/reception/reports/no-shows`: Patient appointment no-show register.

---

## 14. Automated Background Scheduled Jobs

1. **Night Audit Unclosed Ledger Alert (`hospital-reception-night-audit`):**
   * **Schedule:** `55 23 * * *` (23:55 IST daily).
   * **Behavior:** Scans for open shift cash drawers across all counters. Creates warning notifications in `notifications` table for receptionists and hospital admins.
2. **Appointment No-Show Marker (`hospital-reception-no-show-marker`):**
   * **Schedule:** `55 23 * * *` (23:55 IST daily).
   * **Behavior:** Transitions past-due unattended OPD appointments (`booked` / `waiting`) to `queue_status = 'no_show'`.

---

## 15. Downstream Portal Integration Contracts

| Clinical Portal | Shared Tables Consumed | Integration Responsibility |
|---|---|---|
| **Doctor Portal** | `encounters`, `service_orders`, `patients` | Pulls consultation queue by `doctor_user_id`; creates diagnostic orders in `service_orders`; advises admission/discharge. |
| **Nurse Portal** | `encounter_locations`, `encounters`, `patients` | Reads bed allocations; records vitals; receives patients into ward beds. |
| **Lab Portal** | `service_orders`, `charges` | Fulfills `service_orders` of `order_type = 'lab'`; releases completed test results. |
| **Radiology Portal** | `service_orders`, `charges` | Fulfills imaging orders of `order_type = 'radiology'`; uploads DICOM scans. |
| **Pharmacy Portal** | `bills`, `payments`, `patients` | Dispenses outpatient prescriptions; verifies billing payment receipts. |
| **Accounts Portal** | `bills`, `payments`, `cash_ledgers`, `charges` | Audits receptionist bills; receives shift cash handovers; processes insurance claims. |
| **MRD Portal** | `encounters`, `patients`, `bills` | Archives completed discharge records; maintains statutory MLC register. |
