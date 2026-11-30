# Receptionist Portal & Shared Clinical Core: Final Implementation Checklist

This checklist maps every module, sub-menu, field, action, rule, constraint, and database table from the **Receptionist Portal & Shared Clinical Core Prompt** to the exact source files and integration tests in this codebase.

---

## 1. Database & Schema Invariants (PART R9)

| Specification Item | Implementation File(s) | Verification / Test |
|---|---|---|
| **Strict 9-Table Rule** (only 9 new tables created) | `prisma/schema.prisma`<br>`prisma/migrations/20261009000000_receptionist_portal_core/migration.sql` | `tests/modules/hospital/reception_phase1.test.ts` |
| `patients` (EMPI, UHID, title, gender, DOB estimated, payer, referrals, consents, flags, merge link) | `prisma/schema.prisma:930`<br>`migration.sql:24` | `tests/modules/hospital/reception_phase2.test.ts` |
| `encounters` (Single table for OPD, IPD, emergency, day-care, tele-consult, walk-in diagnostic) | `prisma/schema.prisma:970`<br>`migration.sql:56` | `tests/modules/hospital/reception_phase3.test.ts` |
| `encounter_locations` (Bed reservation & occupancy history, `one_active_per_bed` constraint) | `prisma/schema.prisma:1020`<br>`migration.sql:98` | `tests/modules/hospital/reception_phase6.test.ts`<br>`tests/modules/hospital/reception_phase8.test.ts` |
| `service_orders` (Lab, radiology, procedure orders, payment gating, Clinical Shield) | `prisma/schema.prisma:1045`<br>`migration.sql:122` | `tests/modules/hospital/reception_phase5.test.ts` |
| `charges` (Tariff engine lines, discount audit, doctor attribution, approval hold) | `prisma/schema.prisma:1078`<br>`migration.sql:154` | `tests/modules/hospital/reception_phase5.test.ts` |
| `bills` (OPD, IPD interim/final bills, totals JSONB, immutable settlement lock) | `prisma/schema.prisma:1115`<br>`migration.sql:190` | `tests/modules/hospital/reception_phase5.test.ts` |
| `payments` (Multi-mode split settlements, cash counter drawer linkage, deposit ledger) | `prisma/schema.prisma:1150`<br>`migration.sql:220` | `tests/modules/hospital/reception_phase5.test.ts` |
| `cash_ledgers` (Physical counter shift drawers, opening float, cash discrepancy approval) | `prisma/schema.prisma:1180`<br>`migration.sql:250` | `tests/modules/hospital/reception_phase4.test.ts` |
| `cash_ledger_entries` (Per-shift expenditures, petty cash, vouchers, float movements) | `prisma/schema.prisma:1210`<br>`migration.sql:280` | `tests/modules/hospital/reception_phase4.test.ts` |
| **Row-Level Security (RLS)** on all 9 tables | `migration.sql:310-340` (`FORCE ROW LEVEL SECURITY`) | `tests/modules/hospital/reception_phase8.test.ts` |
| `pg_trgm` GIN index on `patients(full_name)` | `migration.sql:345` | `tests/modules/hospital/reception_phase2.test.ts` |
| Alterations to `parties` (`referral_partner`) | `prisma/schema.prisma:510`<br>`migration.sql:12` | `tests/modules/hospital/reception_phase2.test.ts` |

---

## 2. Shared Clinical Core Services (PART R2 & R10)

Exposed under `src/modules/hospital/core/` and mounted at `/api/v1/hospital/core`:

| Core Domain Service | Source File | Key Exported Functions |
|---|---|---|
| **Patients Core** | `src/modules/hospital/core/patients.core.ts` | `findPatientById`, `searchPatientsCore`, `createPatientCore`, `mergePatientsCore` |
| **Encounters Core** | `src/modules/hospital/core/encounters.core.ts` | `createEncounterCore`, `transitionEncounterStatusCore`, `admitEncounterCore` |
| **Bed Flow Core** | `src/modules/hospital/core/bed-flow.core.ts` | `reserveBedCore`, `receiveBedCore`, `transferBedCore`, `releaseBedCore`, `getBedBoardCore` |
| **Orders Core** | `src/modules/hospital/core/orders.core.ts` | `placeOrderCore`, `releaseOrdersOnPaymentCore`, `sanitizeOrdersForReceptionist` |
| **Charges Core** | `src/modules/hospital/core/charges.core.ts` | `postChargeCore`, `calculateRunningBillCore`, `applyDiscountApprovalCore` |
| **Bills Core** | `src/modules/hospital/core/bills.core.ts` | `generateBillCore`, `lockBillOnSettlementCore`, `requestBillCancellationCore` |
| **Payments Core** | `src/modules/hospital/core/payments.core.ts` | `processPaymentCore`, `applyDepositsCore`, `processRefundCore` |
| **Ledgers Core** | `src/modules/hospital/core/ledgers.core.ts` | `openLedgerCore`, `closeLedgerCore`, `verifyActiveDrawerCore` |
| **Downstream Core Routes** | `src/modules/hospital/core/core.routes.ts` | Routes for Doctor, Nurse, Lab, Radiology, Pharmacy, Accounts portals |

---

## 3. Receptionist Portal Modules (PART D & PART R10)

### Module 1: Dashboard
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| `GET /api/v1/hospital/reception/dashboard` | `src/modules/hospital/reception/dashboard/dashboard.controller.ts:10`<br>`src/modules/hospital/reception/dashboard/dashboard.service.ts:15` | `tests/modules/hospital/reception_dashboard.test.ts` |
| Front-Desk Operational KPIs (Appointments, Waiting, Orders, Low Deposits, Bed Types) | `src/modules/hospital/reception/dashboard/dashboard.service.ts:35` | `tests/modules/hospital/reception_dashboard.test.ts` |
| Active Drawer Cash Status & Quick Actions | `src/modules/hospital/reception/dashboard/dashboard.service.ts:120` | `tests/modules/hospital/reception_dashboard.test.ts` |

### Module 2: Patient Registration
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Search-First Search (`GET /patients/search`) | `src/modules/hospital/reception/patients/patients.controller.ts:15`<br>`src/modules/hospital/reception/patients/patients.service.ts:25` | `tests/modules/hospital/reception_phase2.test.ts` |
| Duplicate Warning (`POST /patients/duplicate-check`) | `src/modules/hospital/reception/patients/patients.service.ts:65` | `tests/modules/hospital/reception_phase2.test.ts` |
| Quick Registration (`POST /patients`) | `src/modules/hospital/reception/patients/patients.service.ts:105` | `tests/modules/hospital/reception_phase2.test.ts` |
| Full Registration with ID Proof & Consents | `src/modules/hospital/reception/patients/patients.service.ts:140` | `tests/modules/hospital/reception_phase2.test.ts` |
| Corporate / TPA / Aarogyasri Payer Details | `src/modules/hospital/reception/patients/patients.service.ts:180` | `tests/modules/hospital/reception_phase2.test.ts` |
| Dual-Sided Referral Coupons (Patient / Employee / Partner) | `src/modules/hospital/reception/patients/patients.service.ts:220` | `tests/modules/hospital/reception_phase2.test.ts` |
| Newborn Registration (Linked to Mother) | `src/modules/hospital/reception/patients/patients.service.ts:270` | `tests/modules/hospital/reception_phase2.test.ts` |
| Unknown Emergency Registration | `src/modules/hospital/reception/patients/patients.service.ts:310` | `tests/modules/hospital/reception_phase2.test.ts` |
| Record Merging & Aliasing (`POST /patients/merge`) | `src/modules/hospital/reception/patients/patients.service.ts:340` | `tests/modules/hospital/reception_phase2.test.ts` |
| Printable Patient Card Data (`GET /patients/:id/card`) | `src/modules/hospital/reception/patients/patients.service.ts:400` | `tests/modules/hospital/reception_phase2.test.ts` |

### Module 3: Appointments
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Doctor Slot Discovery (`GET /doctors/:id/slots`) | `src/modules/hospital/reception/appointments/appointments.service.ts:25` | `tests/modules/hospital/reception_phase3.test.ts` |
| Appointment Booking (`POST /appointments`) | `src/modules/hospital/reception/appointments/appointments.service.ts:65` | `tests/modules/hospital/reception_phase3.test.ts` |
| Reschedule / Cancel (`PATCH /appointments/:id`, `/cancel`) | `src/modules/hospital/reception/appointments/appointments.service.ts:110` | `tests/modules/hospital/reception_phase3.test.ts` |
| Mark Arrived $\rightarrow$ Generate Token (`POST /appointments/:id/arrive`) | `src/modules/hospital/reception/appointments/appointments.service.ts:150` | `tests/modules/hospital/reception_phase3.test.ts` |
| Day-Care Recurring Series Booking (`POST /appointments/series`) | `src/modules/hospital/reception/appointments/appointments.service.ts:190` | `tests/modules/hospital/reception_phase3.test.ts` |

### Module 4: Queue & Tokens
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Walk-In Visit & Token Creation (`POST /visits`) | `src/modules/hospital/reception/queue/queue.service.ts:25` | `tests/modules/hospital/reception_phase3.test.ts` |
| Department / Doctor Live Queue (`GET /queue`) | `src/modules/hospital/reception/queue/queue.service.ts:70` | `tests/modules/hospital/reception_phase3.test.ts` |
| Queue Transitions (`/call-next`, `/skip`, `/recall`, `/move`) | `src/modules/hospital/reception/queue/queue.service.ts:115` | `tests/modules/hospital/reception_phase3.test.ts` |
| Public TV Queue Display Feed (`GET /queue-display/:departmentId`) | `src/modules/hospital/reception/queue/queue.service.ts:170` | `tests/modules/hospital/reception_phase3.test.ts` |

### Module 5: Billing (OPD, Diagnostics & IPD)
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Tariff Engine & Bill Preview (`POST /billing/bills/preview`) | `src/modules/hospital/reception/billing/billing.service.ts:35` | `tests/modules/hospital/reception_phase5.test.ts` |
| OPD Consultation Bill (`POST /billing/opd`) | `src/modules/hospital/reception/billing/billing.service.ts:80` | `tests/modules/hospital/reception_phase5.test.ts` |
| Diagnostic Orders Unpaid Worklist (`GET /encounters/:id/unpaid-orders`) | `src/modules/hospital/reception/billing/billing.service.ts:130` | `tests/modules/hospital/reception_phase5.test.ts` |
| Walk-In Diagnostic Order & Outside Rx Upload (`POST /orders/walk-in`) | `src/modules/hospital/reception/billing/billing.service.ts:165` | `tests/modules/hospital/reception_phase5.test.ts` |
| Discount Limits & Approval Hold (`POST /bills/:id/discount`) | `src/modules/hospital/reception/billing/billing.service.ts:210` | `tests/modules/hospital/reception_phase5.test.ts` |
| Multi-Mode Split Payments (`POST /bills/:id/pay`) | `src/modules/hospital/reception/billing/billing.service.ts:260` | `tests/modules/hospital/reception_phase5.test.ts` |
| Order Release Gating on Payment (`releaseOrdersOnPaymentCore`) | `src/modules/hospital/core/orders.core.ts:75` | `tests/modules/hospital/reception_phase5.test.ts` |
| IPD Running Bill Snapshot (`GET /encounters/:id/running-bill`) | `src/modules/hospital/reception/billing/billing.service.ts:320` | `tests/modules/hospital/reception_phase5.test.ts` |
| IPD Interim Bill & Final Settlement (`POST /billing/ipd/final`) | `src/modules/hospital/reception/billing/billing.service.ts:380` | `tests/modules/hospital/reception_phase5.test.ts` |
| Settle IPD Balance / Refund (`POST /encounters/:id/settle`) | `src/modules/hospital/reception/billing/billing.service.ts:430` | `tests/modules/hospital/reception_phase5.test.ts` |

### Module 6: Cash Ledger
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Current Active Drawer Query (`GET /cash-ledgers/current`) | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:25` | `tests/modules/hospital/reception_phase4.test.ts` |
| Open Shift Drawer (`POST /cash-ledgers/open`) | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:55` | `tests/modules/hospital/reception_phase4.test.ts` |
| Mandatory Drawer Enforcement (Rule 6) | `src/modules/hospital/core/ledgers.core.ts:25` | `tests/modules/hospital/reception_phase4.test.ts` |
| Petty Cash Expenditures (`POST /cash-ledgers/:id/expenditures`) | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:95` | `tests/modules/hospital/reception_phase4.test.ts` |
| Shift Close & Denomination Counting (`POST /cash-ledgers/:id/close`) | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:135` | `tests/modules/hospital/reception_phase4.test.ts` |
| Cash Handover & Float Acknowledgment | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:180` | `tests/modules/hospital/reception_phase4.test.ts` |
| Shift Closing Printable Sheet (`GET /cash-ledgers/:id/print`) | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:220` | `tests/modules/hospital/reception_phase4.test.ts` |

### Module 7: Coupons
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Search Coupons (`GET /coupons?patientId=`) | `src/modules/hospital/reception/coupons/coupons.service.ts:20` | `tests/modules/hospital/reception_phase5.test.ts` |
| Validate Coupon Code (`POST /coupons/validate`) | `src/modules/hospital/reception/coupons/coupons.service.ts:45` | `tests/modules/hospital/reception_phase5.test.ts` |
| Issue Manual Front-Desk Coupon (within Admin daily limit) | `src/modules/hospital/reception/coupons/coupons.service.ts:80` | `tests/modules/hospital/reception_phase5.test.ts` |

### Module 8: Admissions & Beds
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Live Bed Board (`GET /admissions/bed-board`) | `src/modules/hospital/reception/admissions/admissions.service.ts:25` | `tests/modules/hospital/reception_phase6.test.ts` |
| Admission Desk Admit (`POST /admissions/admit`) | `src/modules/hospital/reception/admissions/admissions.service.ts:75` | `tests/modules/hospital/reception_phase6.test.ts` |
| Bed Reservation & Cancellation (`/reserve`, `/cancel-reservation`) | `src/modules/hospital/reception/admissions/admissions.service.ts:135` | `tests/modules/hospital/reception_phase6.test.ts` |
| Nurse Bed Receipt (`POST /admissions/receive`) | `src/modules/hospital/reception/admissions/admissions.service.ts:180` | `tests/modules/hospital/reception_phase6.test.ts` |
| Bed Transfers (`POST /admissions/transfer`) | `src/modules/hospital/reception/admissions/admissions.service.ts:220` | `tests/modules/hospital/reception_phase6.test.ts` |
| Discharge Desk Tracker (`GET /admissions/discharge-checklist/:id`) | `src/modules/hospital/reception/admissions/admissions.service.ts:270` | `tests/modules/hospital/reception_phase6.test.ts` |
| Release Bed & Housekeeping SLA Task (`POST /admissions/release-bed`) | `src/modules/hospital/reception/admissions/admissions.service.ts:315` | `tests/modules/hospital/reception_phase6.test.ts` |
| Admission / Consent / Wristband Printable Forms | `src/modules/hospital/reception/admissions/admissions.service.ts:370` | `tests/modules/hospital/reception_phase6.test.ts` |

### Module 9: Emergency Desk
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Pre-Alert Log (`POST /emergency/pre-alerts`, `GET /emergency/board`) | `src/modules/hospital/reception/emergency/emergency.service.ts:25` | `tests/modules/hospital/reception_phase7.test.ts` |
| Rapid Arrival Registration (Unknowns Allowed) (`POST /emergency/arrivals`) | `src/modules/hospital/reception/emergency/emergency.service.ts:65` | `tests/modules/hospital/reception_phase7.test.ts` |
| Deferred Treatment Billing (Treatment Without Prepayment) | `src/modules/hospital/reception/emergency/emergency.service.ts:110` | `tests/modules/hospital/reception_phase7.test.ts` |
| Identify / Merge Unknown Emergency Record (`POST /emergency/:id/identify`) | `src/modules/hospital/reception/emergency/emergency.service.ts:145` | `tests/modules/hospital/reception_phase7.test.ts` |

### Module 10: Operational Reports
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Daily Collections Report (By mode, cashier, and service) | `src/modules/hospital/reception/reports/reports.service.ts:25` | `tests/modules/hospital/reception_phase7.test.ts` |
| Doctor OPD Visits & Waiting Times Report | `src/modules/hospital/reception/reports/reports.service.ts:70` | `tests/modules/hospital/reception_phase7.test.ts` |
| Bed Occupancy & Turnaround Snapshot Report | `src/modules/hospital/reception/reports/reports.service.ts:115` | `tests/modules/hospital/reception_phase7.test.ts` |
| Referral Source Tracking & Commission Summary Report | `src/modules/hospital/reception/reports/reports.service.ts:160` | `tests/modules/hospital/reception_phase7.test.ts` |
| Excel (`.xlsx`) and PDF Export Streaming | `src/modules/hospital/reception/reports/reports.service.ts:200` | `tests/modules/hospital/reception_phase7.test.ts` |

---

## 4. The 17 Core Business Rules (PART F)

| # | Business Rule | Enforcing File / Function | Test Verification |
|---|---|---|---|
| **1** | **Search before create**: Duplicate warning on mobile + similar name + age. | `src/modules/hospital/reception/patients/patients.service.ts:65` | `tests/modules/hospital/reception_phase2.test.ts` |
| **2** | **Clinical Shield**: Receptionist never sees diagnoses, SOAP notes, results, or clinical orders. | `src/modules/hospital/common/clinicalShield.ts` | `tests/modules/hospital/reception_phase1.test.ts` |
| **3** | **Tariff Integrity**: Prices always come from active Admin price list; receptionist cannot change rates. | `src/modules/hospital/core/charges.core.ts:40` | `tests/modules/hospital/reception_phase5.test.ts` |
| **4** | **Discount Approval Gates**: Discounts/refunds above limit route to approvals and hold bill. | `src/modules/hospital/reception/billing/billing.service.ts:210` | `tests/modules/hospital/reception_phase5.test.ts` |
| **5** | **Coupon Validation**: Valid only for specific patient, service, dates, and uses. | `src/modules/hospital/reception/coupons/coupons.service.ts:45` | `tests/modules/hospital/reception_phase5.test.ts` |
| **6** | **Mandatory Open Drawer**: Cash payments and refunds strictly blocked without an open counter cash ledger. | `src/modules/hospital/core/ledgers.core.ts:25` | `tests/modules/hospital/reception_phase4.test.ts` |
| **7** | **Exact Ledger Math**: Expected closing formula verified; excess/shortage raises approval/alert. | `src/modules/hospital/reception/cash-ledger/cash-ledger.service.ts:135` | `tests/modules/hospital/reception_phase4.test.ts` |
| **8** | **Bed State Machine**: `available` $\rightarrow$ `reserved` $\rightarrow$ `occupied` $\rightarrow$ `cleaning` $\rightarrow$ `available`. | `src/modules/hospital/core/bed-flow.core.ts:20` | `tests/modules/hospital/reception_phase6.test.ts`<br>`tests/modules/hospital/reception_phase8.test.ts` |
| **9** | **Bed Release Gate**: Bed cannot be released before full settlement or approved credit discharge. | `src/modules/hospital/core/bed-flow.core.ts:180` | `tests/modules/hospital/reception_phase6.test.ts` |
| **10** | **Bed Charge Accuracy**: Charges switch location and rate exactly at the recorded transfer timestamp. | `src/modules/hospital/core/bed-flow.core.ts:140` | `tests/modules/hospital/reception_phase6.test.ts` |
| **11** | **Diagnostic Order Release**: Orders released to Lab/Radiology worklists only after payment (or IPD/credit exception). | `src/modules/hospital/core/orders.core.ts:75` | `tests/modules/hospital/reception_phase5.test.ts` |
| **12** | **Aarogyasri Protection**: Government scheme package items patient share locked at ₹0; collection blocked. | `src/modules/hospital/core/charges.core.ts:110` | `tests/modules/hospital/reception_phase5.test.ts` |
| **13** | **Emergency Treatment Protection**: Emergency care never blocked for payment; charges accumulate. | `src/modules/hospital/reception/emergency/emergency.service.ts:110` | `tests/modules/hospital/reception_phase7.test.ts` |
| **14** | **Bill Settlement Lock**: Final settled bills are immutable; corrections only via approval cancellation. | `src/modules/hospital/core/bills.core.ts:130` | `tests/modules/hospital/reception_phase5.test.ts` |
| **15** | **Audit EMPI Merge**: Merging moves all encounters, orders, bills, and payments; duplicate aliased. | `src/modules/hospital/core/patients.core.ts:95` | `tests/modules/hospital/reception_phase2.test.ts` |
| **16** | **Non-Repeating Sequential Numbers**: Concurrency-safe `SELECT ... FOR UPDATE` sequence generator. | `src/modules/hospital/common/numbering.ts:80` | `tests/modules/hospital/reception_phase8.test.ts` |
| **17** | **Financial Action Audit**: Every payment, refund, discount, and ledger operation records counter & ledger. | `src/modules/hospital/core/payments.core.ts:50` | `tests/modules/hospital/reception_phase4.test.ts`<br>`tests/modules/hospital/reception_phase5.test.ts` |

---

## 5. Scheduled Background Jobs (PART R11)

Implemented in `src/jobs/schedulers.ts` and `src/jobs/receptionJobs.ts`:

| Schedule (Asia/Kolkata) | Job Function | Description |
|---|---|---|
| **Daily 00:00** | `postBedDayChargesJob` | Calculates and posts daily bed charges for occupied beds based on location history. |
| **Daily 18:00** | `sendAppointmentRemindersJob` | Dispatches SMS / WhatsApp reminders for tomorrow's scheduled consultations. |
| **Daily 23:30** | `markNoShowsAndCloseVisitsJob` | Marks non-arrived appointments as `no_show` and closes completed OPD visits. |
| **Every 15 min** | `checkDepositAlertsAndLedgersJob` | Emits alerts when patient bill crosses deposit threshold and notifies unclosed shift drawers. |
| **Daily 01:00** | `expireCouponsJob` | Automatically transitions expired coupon records past validity date to `expired`. |

---

## 6. Automated Test Suite Verification

| Test Suite | Focus Area | Passing Tests |
|---|---|---|
| `reception_dashboard.test.ts` | Operational KPIs, Front-Desk Counters & Quick Action Feeds | **1 / 1** |
| `reception_phase1.test.ts` | Schema Skeleton, Clinical Shield Sanitization & RLS Validation | **5 / 5** |
| `reception_phase2.test.ts` | Patient Search, Quick/Full Registration, Referral Coupons & Merging | **14 / 14** |
| `reception_phase3.test.ts` | Appointments, Doctor Slots, Visit Tokens & Queue Display Feeds | **10 / 10** |
| `reception_phase4.test.ts` | Cash Drawer Shifts, Opening Floats, Petty Cash & Settlement Math | **10 / 10** |
| `reception_phase5.test.ts` | Tariff Calculation, Diagnostic Orders, Split Payments & Final Bills | **17 / 17** |
| `reception_phase6.test.ts` | Live Bed Board, Admissions, Bed Transfers & Discharge Desk Clearance | **12 / 12** |
| `reception_phase7.test.ts` | Emergency Arrivals, Pre-Alerts, Handover & Shift Reporting | **12 / 12** |
| `reception_phase8.test.ts` | Multi-Tenant Isolation, Numbering Concurrency & Zero-Deletion Rule | **8 / 8** |
| **TOTAL** | **Complete Suite of Receptionist Operations & Clinical Core** | **89 / 89 Passed** |
