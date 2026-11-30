# Gap Analysis: Accounts Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Accounts Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend platform currently comprises:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items (ICD-10, drug schedules, tariff templates), global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms, stores), clinical and administrative departments, hospital settings (counters, escalation matrices, clinical rules, pharmacy rules, numbering), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules (discount limits, pricing rules, doctor payout rules), approvals, coupons, compliance records, tasks, MRD entries, items (catalogs), stock documents, stock movements, and notifications.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins), encounter locations (bed occupancy, transfer tracking), service orders, charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
   * *Reserved Core Endpoints for Accounts:*
     - `PATCH /core/encounters/:id/payer-approval`
     - `PATCH /core/bills/:id/verification`
     - `POST /core/ledgers/:id/receive`
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes, diagnoses, allergies, medication orders, observations, surgeries, handovers, alerts, favourites, last viewed, access grants, duty roster, and doctor payer-query answering.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, controlled drug register, ward indents, returns, and witness verification.
6. **Laboratory and Radiology Portals:** Diagnostic specimen/study execution, lab results/reports, QC runs, blood bank, PACS links, diagnostic equipment, and partner costs for outsourced tests / teleradiology.
7. **Pharmacy Portal Layer (2 tables: `dispensations`, `drug_recalls`):** Outpatient dispensing, OTC/walk-in billing, IPD ward medication supplies, pharmacy shift cash drawers, GRN supplier invoices, and batch recall workflows.

The **Accounts Portal** is the financial nerve center and fiscal clearinghouse of the hospital. It encompasses:
- Daily verification and audit of all bills generated at reception and pharmacy counters (never re-billing patients directly).
- Management of the hospital's daily Main Cash Ledger, receiving physical cash handovers from reception and pharmacy counters, petty cash vouchers, counter cash floats, and bank cash deposits.
- Inpatient deposit tracking, patient dues management, credit discharge approvals, bank refund settlements, and cheque realization tracking.
- End-to-end Insurance (TPA) and Government Scheme (Aarogyasri / PM-JAY) case lifecycles: eligibility, pre-auth submission, doctor queries, interim approvals, enhancement tracking, final discharge approval (unblocking reception final bills), consolidated claim-pack generation, and settlement accounting with TDS and deductions.
- Corporate credit agreements, periodic corporate invoicing, and debt servicing.
- Unified hospital receivables and ageing analysis.
- Accounts payable and disbursements (`payments_out`): supplier GRN invoices, monthly staff payroll batch payments, doctor payouts, referral partner commissions, partner costs, and statutory payments (GST, TDS, PF/ESI).
- Bank statement import, card/UPI expected settlement generation, and automated reconciliation.
- Statutory GST and TDS tax registers, accounting books (Day Book, Cash Book, Bank Book), chart of accounts mapping, and Tally/ERP accounting export.
- Strict accounting month-close and fiscal locking enforced via PostgreSQL database triggers and application guards.
- Comprehensive financial reporting and shift-end handover continuity.

To maintain architectural integrity, avoid bloat, and strictly adhere to the **5-Table Rule (PART T3.2)**, exactly 5 new tables are added:
1. `payer_cases` (Insurance, Scheme, and Corporate case management per encounter)
2. `payer_invoices` (Corporate monthly consolidated invoices and payer statements)
3. `payments_out` (All disbursements: suppliers, salary batches, doctor payouts, commissions, partner payouts, statutory)
4. `bank_items` (Card/UPI settlements, cheques, deposits, bank statement lines)
5. `account_closes` (Monthly financial close snapshots and fiscal lock records)

All other accounts functionality leverages targeted, non-breaking schema enhancements to existing tables (`encounters`, `bills`, `charges`, `payments`, `cash_ledgers`, `cash_ledger_entries`, `approvals`, `stock_documents`, `hospital_settings`, and `parties`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for Accounts Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Schema migrations, Prisma models, type-safe query client, multi-tenant RLS, and transactions. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Ensures suspended tenant hospitals cannot execute financial disbursements or settlements. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Sub-Role Enforcement** | `src/modules/hospital/accounts/common/accountsAuthorize.ts` (to build) | Sub-role specific permission enforcement (`cashier`, `billing_executive`, `insurance_desk`, `aarogyasri_desk`, `finance_manager`). |
| **Month-Lock Guard** | `src/modules/hospital/accounts/common/monthLockGuard.ts` (to build) | Guard and database trigger rejecting writes to financial entities dated in closed months with HTTP 409 `MONTH_CLOSED`. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes counter handovers, main ledger, and billing verifications to user's assigned branch. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every bill verification, flag, handover receipt, pre-auth, payer approval, claim, settlement, payment out, reconciliation, and month close. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`case_no`, `payer_inv_no`, `voucher_no`, `main_ledger_no`). |
| **Clinical Read Shield** | Case document resolver | Accounts staff access clinical documents (discharge summary, operation notes, lab/radiology reports) strictly within the context of an open payer case; all other clinical notes are shielded. |
| **Bills & Billing Core** | `src/modules/hospital/core/bills.core.ts` | Inspection of bill line items, charge breakdown, verification flags, and cancellation approval checks. |
| **Payments Core** | `src/modules/hospital/core/payments.core.ts` | Recording payer receipts (`payer_receipt`, `patient_due_receipt`), TDS deductions, and deposit refunds. |
| **Cash Ledger Core** | `src/modules/hospital/core/ledgers.core.ts` | Counter ledger statuses, handover verification, shift closing discrepancy checks, and integration with the daily main cash ledger. |
| **Charges Core Service** | `src/modules/hospital/core/charges.core.ts` | Reading encounter charges, inspecting payer vs patient shares, and applying payer split adjustments. |
| **Approvals Engine** | `src/modules/hospital/approvals/approvals.service.ts` | Reused for `payment_out`, `payer_write_off`, `write_off`, `refund`, `credit_discharge`, and `cash_difference`. Enforces no self-approvals. |
| **Coupons Engine** | `src/modules/hospital/coupons/coupons.service.ts` | Audit of coupon redemptions during bill verification. |
| **Templating & PDF** | `src/utils/pdf.ts`, `templateRenderer.ts`, `pdfkit`, `pdf-lib` | Generation of claim-pack cover pages, merged claim-pack PDFs, corporate invoices, payment vouchers, petty cash vouchers, daily main ledger sheets, and account statements. |
| **Excel & CSV Engine** | `exceljs`, CSV parser | Bank statement parsing, salary sheet imports, GST/TDS registers, and accounting report exports. |
| **Job Scheduling** | `src/jobs/index.ts` & `src/jobs/hospital/index.ts` | Background cron scheduler (Asia/Kolkata) for awaiting-payer alerts, enhancement alerts, daily settlement expectations, dues reminders, unrefunded deposits, unhanded counter alerts, weekly ageing summaries, and monthly statement runs. |

---

## 3. Module-by-Module Gap Analysis (14 Modules + Top Bar & Shared Core)

### 3.0 Shared Core Endpoints Reserved for Accounts (PART A & T3.1)
The core REST routing layer (`src/modules/hospital/core/core.routes.ts`) exposes three endpoints specifically reserved for Accounts operations:

1. **`PATCH /api/v1/hospital/core/encounters/:id/payer-approval`**
   * **Purpose:** Updates pre-auth approval amount, reference, and preauth status from the Accounts Insurance/Scheme desk.
   * **Dual Synchronization:** Updates both the legacy `encounters.payer` JSON (for backward-compatible reading across the clinical platform) AND the new real columns:
     - `encounters.approved_amount` (`numeric(12,2)`)
     - `encounters.payer_status` (`'none'`, `'pending'`, `'approved'`, `'final_approved'`, `'rejected'`)
     - `encounters.payer_type` (`'cash'`, `'insurance'`, `'scheme'`, `'corporate'`, `'reimbursement'`)
   * **Audit:** Emits `hospital.encounter.payer_preauth_updated`.

2. **`PATCH /api/v1/hospital/core/bills/:id/verification`**
   * **Purpose:** Allows accounts billing executives to record audit verification or raise audit discrepancy flags directly on counter-generated bills.
   * **Dual Synchronization:** Updates both `bills.verification` JSON (detailed flag reason, audit actor ID, timestamp) AND the real indexed column:
     - `bills.verification_status` (`'pending'`, `'verified'`, `'flagged'`)
   * **Audit:** Emits `hospital.bill.verification_updated`.

3. **`POST /api/v1/hospital/core/ledgers/:id/receive`**
   * **Purpose:** Acknowledges physical cash handover receipt from reception/pharmacy counter shift drawers (`status = 'handed_over'`).
   * **Action:** Transitions counter ledger status to `'received'`, timestamps `handover.received_at`, and captures `handover.received_by`. Integrates with Accounts Main Cash Ledger `handover_in` entries.
   * **Audit:** Emits `hospital.ledger.received_by_accounts`.

### 3.1 Top Bar & Search
* **Current State:** Global search exists for patients and encounters.
* **Accounts Requirements:**
  * Universal Accounts search endpoint: rapid query across patients (UHID, name, mobile), bills (bill number), payer cases (case number, policy number), payer invoices (invoice number), payment vouchers (voucher number), and cheques/UTR references.
  * Real-time notification badge for pending approvals, unverified flagged bills, awaiting-payer patients, and unhanded counter drawers.
* **Gaps to Implement:**
  * Endpoint `GET /api/v1/hospital/accounts/search?q=`.
  * Endpoint `GET /api/v1/hospital/accounts/updates?since=`.

### 3.2 Module 1: Dashboard & Live Updates
* **Current State:** Specialized dashboards exist for Admin, Doctor, Nurse, Lab, Radiology, and Pharmacy. No unified accounts and finance dashboard exists.
* **Accounts Requirements:**
  * Real-time financial operational metric cards:
    - Today's collections breakdown by payment mode (Cash, Card, UPI, Cheque, Bank Transfer) and by source department (OPD, IPD, Lab, Radiology, Pharmacy).
    - Unhanded counter cash drawers count and amount.
    - Active Main Cash Ledger status (opening balance, receipts, disbursements, current physical cash in safe).
    - Unverified and flagged bills count requiring audit.
    - Pending refund requests and credit discharge requests awaiting finance approval.
    - Insurance & Scheme cases pipeline by status: Pre-auth pending, Queries raised, Approved (interim), Final approval requested, Claims pending submission, Settlements pending.
    - Awaiting-payer IPD patients currently blocked at discharge with elapsed waiting minutes.
    - Receivables snapshot across Insurers, Schemes, Corporates, and Patients with ageing buckets.
    - Payables due within the current week (Suppliers, Doctor payouts, Partner dues).
    - Unreconciled card/UPI settlements and uncleared cheques.
  * Quick action triggers: Receive Handover, Verify Bills, Open Payer Case, Enter Payer Approval, Record Settlement, Create Payment Out.
* **Gaps to Implement:**
  * Service `accountsDashboard.service.ts` aggregating financial and pipeline metrics across multiple tables in optimized parallel queries.
  * Endpoint `GET /api/v1/hospital/accounts/dashboard`.

### 3.3 Module 2: Bill Verification
* **Current State:** Bills are generated by reception and pharmacy. Core endpoint `PATCH /core/bills/:id/verification` updates verification JSON. There is no dedicated accounts verification queue, automated discrepancy detector, or batch verification engine.
* **Accounts Requirements:**
  * Unified list of all patient and customer bills across OPD, Lab, Radiology, IPD interim/final, Emergency, Day-Care, Pharmacy Rx/OTC, and Staff.
  * Filters: date range (`from`, `to`), counter ID, cashier user ID, shift, bill type, verification status (`pending`, `verified`, `flagged`), discount given, coupon used, cancelled, refunded.
  * Automated audit checks on bill detail:
    1. *Rate Mismatch:* Bill item rate deviates from active `price_items` tariff.
    2. *Discount Without Approval:* Discretionary discount exceeded cashier limit or lacked approval ID.
    3. *Refund Without Approval:* Refund issued without finance approval.
    4. *Post-Payment Cancellation:* Bill was cancelled after receipts were recorded.
    5. *Duplicate Service Billing:* Multiple charges billed to the same patient for the identical service on the same date.
  * Verification Actions:
    - `POST /bills/:id/verify`: Mark single bill as verified.
    - `POST /bills/verify-batch`: Batch verify a list of clean bills.
    - `POST /bills/:id/flag`: Flag bill back to originating counter staff with mandatory reason (e.g. wrong tariff, missing charge, unapproved discount, wrong payer category). Originating staff must correct or void through standard cancellation approval workflows. Accounts never alters patient bills directly.
* **Gaps to Implement:**
  * Schema change: Add `verification_status` ('pending','verified','flagged') to `bills` with index `(hospital_id, verification_status, created_at)`.
  * Service `billVerification.service.ts` and automated audit discrepancy engine `billAuditChecks.ts`.
  * Endpoints: `GET /bills`, `GET /bills/:id`, `POST /bills/:id/verify`, `POST /bills/verify-batch`, `POST /bills/:id/flag`, `GET /bills/checks`.

### 3.4 Module 3: Main Cash Ledger
* **Current State:** Cash ledgers exist for individual shift counters (`ledger_type = 'counter'`). Handover marks status `'handed_over'`, and `receiveLedger` marks `'received'`. There is no hospital-level daily Main Cash Ledger, petty cash voucher register, counter float disbursement tracking, or safe-to-bank deposit tracking.
* **Accounts Requirements:**
  * Daily Main Cash Ledger per hospital branch:
    - One main ledger per hospital branch per business date (`UNIQUE (hospital_id, branch_id, business_date) WHERE ledger_type = 'main'`).
    - Opening balance carries forward previous business date's closing cash balance (or verified by cashier).
  * Receiving Counter Cash Handovers:
    - Lists counter ledgers awaiting handover receipt (`GET /handovers/pending`).
    - Cashier counts physical cash received from the counter cashier.
    - Compares handed-over expected amount with physical counted cash.
    - Records `handover_in` entry in main ledger referencing `source_ledger_id`.
    - If discrepancy exceeds threshold, triggers `cash_difference` approval.
    - Updates counter ledger status to `'received'` via core service.
  * Main Ledger Operations:
    - Petty cash disbursements (`POST /main-ledger/:id/petty-cash`): records expense category, amount, payee, receipt voucher, and triggers approval if exceeding limit.
    - Float to counter (`POST /main-ledger/:id/float`): issues opening cash float to a specific counter drawer.
    - Other receipts (`POST /main-ledger/:id/other-receipt`): miscellaneous non-patient cash receipts (e.g., scrap sales, tender document fees).
    - Bank cash deposit (`POST /main-ledger/:id/bank-deposit`): records cash transported from safe to hospital bank account with deposit slip number and attachment; creates corresponding `bank_items` record.
  * Day Close (`POST /main-ledger/:id/close`):
    - Physical cash denomination count.
    - Calculation of cash discrepancy (counted vs expected safe balance).
    - Unhanded counters validation and alert generation.
    - Marks main ledger closed with `day_closed_at` and `day_closed_by`.
  * Printable Vouchers: Daily Main Cash Ledger sheet, Petty Cash Voucher, Bank Deposit Slip.
* **Gaps to Implement:**
  * Schema changes: `cash_ledgers` gains `business_date`, `day_closed_at`, `day_closed_by`. `cash_ledger_entries` gains `source_ledger_id`, `voucher_no`, `counted_amount`, `difference`, `difference_reason`, `bank_item_id`.
  * Service `mainLedger.service.ts`.
  * Endpoints: `GET /main-ledger`, `POST /main-ledger/open`, `GET /handovers/pending`, `POST /handovers/:counterLedgerId/receive`, `POST /main-ledger/:id/petty-cash`, `POST /main-ledger/:id/float`, `POST /main-ledger/:id/other-receipt`, `POST /main-ledger/:id/bank-deposit`, `POST /main-ledger/:id/close`, `GET /main-ledger/:id/print`, `GET /vouchers/:no/print`.

### 3.5 Module 4: Deposits & Patient Dues
* **Current State:** Reception records deposits and applies them to final bills. Refund requests and credit discharges route through approvals. There is no accounts-side monitoring of low deposits, unrefunded post-discharge deposits, patient due reminders, online payment links, write-off processing, or cheque realization tracking.
* **Accounts Requirements:**
  * Deposit Management:
    - Track active deposits by IPD patient: total collected, applied, refunded, and available balance.
    - Alert list of IPD patients with running bill exceeding deposit alert percentage (e.g., bill > 80% of deposit).
    - Audit list of unrefunded deposits remaining X days post-discharge.
  * Refund Decisions & Payout:
    - Review refund requests submitted by reception/pharmacy above counter limits.
    - Finance approval or rejection with reason.
    - Recording bank transfer refund payout with UTR number, bank account, and date.
  * Credit Discharge Decisions:
    - Approve/reject credit discharge requests when patients leave with outstanding dues (evaluating amount, guarantor, promise date).
    - Approved credit balances automatically register as active patient dues.
  * Patient Dues & Collections:
    - Ageing patient dues list (0-30, 31-60, 61-90, 90+ days).
    - Trigger payment reminder via SMS/Email/WhatsApp per schedule.
    - Generate secure online payment link.
    - Request write-off approval for uncollectible patient dues.
  * Cheque Management:
    - Track patient cheques through lifecycle: `received` -> `deposited` -> `cleared` or `bounced`.
    - Bounced cheque reopens patient due on the original bill, records bank charges, and marks `bank_items` status `'bounced'`.
* **Gaps to Implement:**
  * Service `depositsDues.service.ts` and `chequeManagement.service.ts`.
  * Endpoints: `GET /deposits`, `GET /deposits/low`, `GET /refund-requests`, `POST /refund-requests/:approvalId/decide`, `POST /refunds/:paymentId/bank-paid`, `GET /credit-requests`, `POST /credit-requests/:approvalId/decide`, `GET /dues`, `POST /dues/:billId/reminder`, `POST /dues/:billId/link`, `POST /dues/:billId/write-off-request`, `GET /cheques`, `POST /cheques/:bankItemId/deposit`, `POST /cheques/:bankItemId/clear`, `POST /cheques/:bankItemId/bounce`.

### 3.6 Module 5: Insurance (TPA) Desk
* **Current State:** Encounters store payer profile in `payer` JSON. Doctor discharge summary exists. Reception final bill applies basic payer share if manually entered. There is no automated pre-auth engine, doctor query bridge, claim-pack compiler, or settlement ledger.
* **Accounts Requirements:**
  * Dedicated Insurance Case per Encounter (`payer_cases` where `case_type = 'insurance'`):
    - Policy verification: policy number, TPA member ID, validity, sum insured, available balance, room rent limit, co-pay %, exclusions, and document cards.
    - Pre-auth draft generator: aggregates patient demographics, doctor diagnosis, planned treatment/surgery, room category, and reception cost estimate.
    - Pre-auth submission tracking: submission date, channel (portal/email), reference number, uploaded forms.
    - TPA Queries: Accounts logs insurance query; automatically dispatches clinical query to treating doctor (creating doctor task/alert); doctor answers from doctor portal; Accounts transmits answer back to TPA.
    - Interim Approval: Approved amount, approval number, room limit condition, co-pay %, non-payable codes, approval letter upload. Updates encounter payer approval and synchronizes running payer-split.
    - Enhancement Tracking: Running bill vs approved amount. Alert triggered when running bill crosses enhancement percentage (e.g. 80%). Enhancement request submission and new approval recording.
    - Final Discharge Approval: Pre-discharge request with itemized bill and provisional discharge summary. TPA final approval captures final approved amount, room rent deductions, co-pay deductions, non-payables.
    - Reception Final Bill Unblock: Final approval updates encounter payer status to `'final_approved'`, executes deterministic payer-split, and transitions reception final bill from `'awaiting_payer'` to `'unpaid'` (if patient share > 0) or `'paid'` (if patient share = 0). Marks discharge tracker step `'payer_approval'`.
    - Claim Pack Compilation: Validates checklist (final bill, itemized bill, discharge summary, diagnostic reports, OT notes, pre-auth/approvals, ID card, policy card, implant stickers); merges all PDFs using `pdf-lib` into a single indexed PDF.
    - Claim Submission & Queries: Tracks claim submission reference and post-discharge claim queries.
    - Settlement Accounting: Records settlement receipt (`payments` of type `'payer_receipt'`), TDS deducted, deductions with reasons, and links to bank transfer/cheque. Short settlement balances route to write-off approval or remain in receivables.
    - Rejection Handling: Pre-discharge rejection automatically converts encounter payer to `'cash'`, notifies reception to collect cash tariff; post-discharge rejection initiates appeal workflow or write-off request.
    - Reimbursement Workflow: Prepares certified claim document set for patients paying out-of-pocket and claiming reimbursement directly from their insurer.
* **Gaps to Implement:**
  * Table: `payer_cases`.
  * Service `payerSplit.service.ts` in `src/modules/hospital/core/payer/`.
  * Service `insuranceCase.service.ts` and `claimPack.service.ts`.
  * Endpoints: `GET /cases`, `POST /cases`, `GET /cases/:id`, `POST /cases/:id/verify`, `GET /cases/:id/preauth-draft`, `POST /cases/:id/preauth`, `POST /cases/:id/queries`, `POST /cases/:id/queries/:qid/send-answer`, `POST /cases/:id/approval`, `POST /cases/:id/enhancement-request`, `POST /cases/:id/enhancement`, `POST /cases/:id/final-request`, `POST /cases/:id/final-approval`, `GET /cases/:id/claim-checklist`, `POST /cases/:id/claim-pack`, `POST /cases/:id/claim`, `POST /cases/:id/claim-queries`, `POST /cases/:id/claim-queries/:qid/answer`, `POST /cases/:id/settlement`, `POST /cases/:id/write-off-request`, `POST /cases/:id/reject`, `POST /cases/:id/appeal`, `POST /cases/:id/close`, `POST /cases/:id/reimbursement`, `GET /cases/:id/reimbursement-docs`, `POST /cases/:id/notes`.

### 3.7 Module 6: Aarogyasri / Government Schemes Desk
* **Current State:** No government scheme package workflow or cashless validation exists.
* **Accounts Requirements:**
  * Scheme Cases (`payer_cases` where `case_type = 'scheme'`):
    - Beneficiary validation: scheme card / ration card / beneficiary ID, family ID, scheme eligibility, and admission photograph upload.
    - Package Selection: Links clinical encounter to standardized government scheme package code from `price_items` (e.g. Aarogyasri / PM-JAY package tariff).
    - Pre-auth logging: Submissions on state trust portals logged with reference number; clinical queries routed to doctor.
    - Absolute Cashless Enforcement (Rule C3, G5): Once approved, all package services are 100% covered by scheme. Reception billing blocks collection of any money from patient for package items (`patient_share = 0`). Any non-package items ordered require explicit scheme authorization or are flagged.
    - Discharge & Claim Pack: Captures mandatory discharge photograph, discharge summary, and submits package claim.
    - Mandatory Post-Discharge Follow-ups: Logs scheme-mandated follow-up consultation dates and dispatches patient reminders.
    - Settlement & Short-Settlement reconciliation.
* **Gaps to Implement:**
  * Scheme handling inside `payerCases.service.ts` and `payerSplit.service.ts`.
  * Endpoints: `POST /cases/:id/package`, `POST /cases/:id/followups`.

### 3.8 Module 7: Corporate Credit
* **Current State:** Corporate party records exist in `parties`. No corporate credit tracking, credit limit enforcement, or monthly consolidated invoicing exists.
* **Accounts Requirements:**
  * Corporate Credit Agreement Management:
    - Company parties configured with credit limits, agreement validity dates, and agreed service tariffs.
    - Verification of company employee authorization letter (validity, covered limit, employee ID).
    - Real-time credit limit breach alerts when outstanding balance exceeds agreement limit.
  * Monthly Consolidated Corporate Invoices (`payer_invoices`):
    - Monthly draft invoice generation selecting all corporate bills for a specific company and billing period (`period_from` to `period_to`).
    - Stamping `bills.payer_invoice_id` to prevent duplicate billing.
    - GST computation on corporate invoice items.
    - PDF corporate invoice generation with itemized employee roster.
    - Recording corporate bulk receipts with TDS deductions and invoice balance reduction.
* **Gaps to Implement:**
  * Table: `payer_invoices`.
  * Service `corporateCredit.service.ts`.
  * Endpoints: `GET /corporates`, `POST /cases/:id/authorisation`, `POST /payer-invoices/draft`, `PATCH /payer-invoices/:id`, `POST /payer-invoices/:id/send`, `GET /payer-invoices/:id/print`, `POST /payer-invoices/:id/receipt`, `POST /payer-invoices/:id/write-off-request`.

### 3.9 Module 8: Unified Receivables
* **Current State:** Outstanding balances are scattered across bills, payments, and encounters without centralized aggregation.
* **Accounts Requirements:**
  * Unified Receivables View (`receivables_view`):
    - Aggregates all monies owed to the hospital across four distinct payer classes:
      1. Insurers / TPAs (approved claims pending settlement)
      2. Government Schemes (package claims pending settlement)
      3. Corporate Clients (unpaid corporate invoices)
      4. Patients (outstanding final bill dues and bounced cheques)
    - Aging buckets: 0–30 days, 31–60 days, 61–90 days, and 90+ days.
    - Follow-up CRM: Log follow-up notes with next action date.
    - Automated reminder generation (email/letter) to payer contacts.
    - Bad debt write-off approval initiation.
* **Gaps to Implement:**
  * Database view `receivables_view`.
  * Service `receivables.service.ts`.
  * Endpoints: `GET /receivables`, `POST /receivables/followup`, `POST /receivables/reminder`.

### 3.10 Module 9: Payments Out (Disbursements)
* **Current State:** Payments table handles inbound receipts and patient refunds. No disbursement or accounts payable infrastructure exists.
* **Accounts Requirements:**
  * Unified Disbursements Engine (`payments_out`):
    - Payee Types: `supplier`, `salary_batch`, `doctor`, `referral_partner`, `partner` (outsourced lab/radiology), `patient_refund`, `statutory` (GST, TDS, PF, ESI), and `other`.
    - Gross disbursement, TDS deduction under applicable Income Tax sections (194C, 194J, 194H, 192), and net payable computation.
  * Disbursement Streams:
    1. *Supplier Invoices:* Payables derived from pharmacy and store GRN `stock_documents` (`supplier_invoice`), adjusting supplier credit notes (`return_to_supplier`). Updates GRN `paid_amount` and `payment_status`.
    2. *Staff Salary Batches:* Import monthly payroll sheet (Excel) mapping employee user ID, net pay, and bank account; creates single consolidated disbursement; marks payroll paid and triggers HR payslip release.
    3. *Doctor Payout Statements:* Evaluates month's clinical charges against doctor revenue-sharing rules configured by Admin (OPD consults, IPD visits, surgical procedures); generates draft statement; applies Section 194J TDS; routes for review and payment.
    4. *Referral Commissions:* Evaluates referral-linked encounters' bills against commission rules; strictly enforces that **only lines with Admin approval (`approval_type = 'referral_commission'`) are payable** (PART C6, G11); applies Section 194H TDS.
    5. *Diagnostic Partner Invoices:* Outsourced lab tests and teleradiology reading partner statements.
    6. *Patient Bank Refunds:* Disbursement of approved patient refunds via NEFT/RTGS.
    7. *Statutory Payments:* Monthly filing payments for GST, TDS, PF/ESI.
  * Payment Execution:
    - Approval workflow for disbursements exceeding user role limits.
    - Modes: Bank Transfer (NEFT/RTGS/IMPS), Cheque, UPI, or Cash.
    - Cash disbursement constraint: Cash disbursements can originate strictly from the Main Cash Ledger and cannot exceed the configured cash limit (e.g. ₹10,000 per statutory Section 40A(3)).
    - Generates printable Payment Voucher.
* **Gaps to Implement:**
  * Table: `payments_out`.
  * Database view `payables_view`.
  * Service `paymentsOut.service.ts`, `doctorPayouts.service.ts`, `commissionPayouts.service.ts`.
  * Endpoints: `GET /payables`, `POST /payments-out/supplier`, `POST /payments-out/salary-batch`, `POST /payouts/doctors/generate`, `POST /payouts/commissions/generate`, `POST /payments-out/partner`, `POST /payments-out/statutory`, `POST /payments-out/:id/submit`, `POST /payments-out/:id/pay`, `POST /payments-out/:id/cancel`, `GET /payments-out/:id/print`, `GET /payments-out`.

### 3.11 Module 10: Bank & Reconciliation
* **Current State:** Hospital bank accounts are minimally referenced. No statement ingestion, transaction matching, or bank reconciliation ledger exists.
* **Accounts Requirements:**
  * Bank Account Register: Configured bank accounts from `hospital_settings.accounts.bank_accounts` (bank name, account number masked, IFSC, account code).
  * Expected Settlement Engine:
    - Card and UPI collections recorded in `payments` grouped by transaction date, terminal ID / gateway, minus configured Merchant Discount Rate (MDR %).
    - Generates expected settlement records in `bank_items` with status `'expected'`.
  * Bank Statement Ingestion:
    - Parser for bank statements uploaded in Excel (.xlsx) or CSV format.
    - Parses date, value date, description, reference/UTR, debit/credit amount into `bank_items` of type `'statement_line'`.
  * Reconciliation Engine:
    - *Auto-Match:* Matches statement credits against expected card/UPI settlements, payer transfers, cash deposits, and issued cheques using exact amount matching (or within MDR tolerance), reference/UTR matching, and date proximity window (±2 days).
    - *Manual Match / Unmatch:* Interface to link statement lines with hospital receipts, deposits, or disbursements.
    - *Reconciliation Report:* Calculates Bank Balance as per Books vs Bank Balance as per Statement, detailing unpresented cheques, deposits in transit, and unmatched charges.
* **Gaps to Implement:**
  * Table: `bank_items`.
  * Service `bankReconciliation.service.ts`, `statementParser.ts`.
  * Endpoints (Base `/api/v1/hospital/accounts`):
    - `GET /bank/expected-settlements`
    - `POST /bank/statements/import` (alias `POST /bank/statement/upload`)
    - `POST /bank/reconcile` (alias `POST /bank/auto-match`)
    - `GET /bank/brs` (alias `GET /bank/reconciliation-summary`)
    - `GET /bank/accounts`
    - `GET /bank/items`
    - `POST /bank/items/:id/match`
    - `POST /bank/items/:id/unmatch`

### 3.12 Module 11: GST, TDS & Accounting Ledgers
* **Current State:** GST percentage exists on charges and bills. No statutory registers, accounting books, or ERP export integration exist.
* **Accounts Requirements:**
  * Statutory GST Register:
    - Outward Supplies: Taxable pharmacy sales, taxable cosmetic/elective procedures, exempt healthcare services (as mapped in settings), CGST, SGST, IGST, and credit notes from patient refunds/returns.
    - Inward Supplies: GST paid on supplier GRN invoices and eligible Input Tax Credit (ITC).
    - Monthly GSTR-1 and GSTR-3B preparation summaries.
  * Statutory TDS Registers:
    - TDS Deducted (Payables): Tax deducted by hospital on doctor payouts (194J), contracts (194C), commissions (194H), and rent (194I), with payee PAN and challan allocation.
    - TDS Suffered (Receivables): Tax deducted by institutional payers (insurers, corporates) on claim settlements; register for Form 26AS matching.
  * Accounting Books:
    - Day Book: Chronological ledger of all financial events of the day.
    - Cash Book: All physical cash inflows and outflows across counters and main ledger.
    - Bank Book: All bank transactions across all accounts.
    - Departmental Revenue & Expense Books.
  * ERP / Tally Integration:
    - Mapping interface for Account Heads, GST tax categories, and TDS sections.
    - Export engine generating standard CSV or Tally XML format (Receipts, Payments, Sales, Journals).
* **Gaps to Implement:**
  * Database views: `gst_view`, `tds_view`, `day_book_view`, `collections_view`.
  * Service `taxLedgers.service.ts`, `tallyExport.service.ts`.
  * Endpoints (Base `/api/v1/hospital/accounts`):
    - `GET /tax/gst-register` (alias `GET /tax-ledgers/gst-register`)
    - `GET /tax/tds-register` (alias `GET /tax-ledgers/tds-register`)
    - `GET /ledgers/day-book` (alias `GET /tax-ledgers/day-book`)
    - `GET /ledgers/cash-book`
    - `GET /ledgers/bank-book`
    - `POST /export/tally-xml` (alias `POST /tax-ledgers/export`)

### 3.13 Module 12: Month Close
* **Current State:** No fiscal period locking or closing verification exists.
* **Accounts Requirements:**
  * Month Close Checklist:
    1. All counter cash ledgers closed and received into main ledger.
    2. All reception and pharmacy bills verified or flagged issues resolved.
    3. Bank statements reconciled for the month.
    4. Payer claim settlements recorded.
    5. Monthly staff payroll disbursed.
    6. Doctor payouts and referral commissions generated and processed.
    7. GST and TDS registers balanced.
  * Fiscal Locking (`account_closes`):
    - Finance Manager executes Month Close after checklist verification.
    - Records immutable summary snapshot of revenue, collections, discounts, and receivables.
    - **PostgreSQL Database Trigger and Service Guard enforce month lock:** Rejects any INSERT, UPDATE, or DELETE on `payments`, `payments_out`, `cash_ledger_entries`, `bank_items`, `payer_cases` settlement fields, and `bills`/`charges` financial fields whose business date falls in a closed month (returning HTTP 409 `MONTH_CLOSED`).
    - Corrections for closed months are strictly permitted only via reversing entries dated in an open month.
* **Gaps to Implement:**
  * Table: `account_closes`.
  * Database trigger `trg_enforce_month_lock` and middleware `monthLockGuard`.
  * Service `monthClose.service.ts`.
  * Endpoints (Base `/api/v1/hospital/accounts`):
    - `GET /month-close/checklist`
    - `POST /month-close/execute` (alias `POST /month-close/lock`)
    - `GET /month-close/history`

### 3.14 Module 13: Financial Reports
* **Current State:** Administrative reports exist for patient census and high-level revenue.
* **Accounts Requirements:**
  * Financial reporting suite with date filtering and CSV/PDF export:
    - Collections Report (by date, counter, cashier, payment mode, department).
    - Revenue Report (by department, service category, doctor, payer type).
    - Discounts & Coupons Audit Report.
    - Refunds Audit Report.
    - Inpatient Deposits & Dues Report.
    - Insurance TPA Performance & Turnaround Time (TAT) Report.
    - Government Scheme (Aarogyasri) Package Settlement Report.
    - Corporate Statements & Credit Ageing.
    - Receivables Ageing Report (0-30, 31-60, 61-90, 90+ days).
    - Payables & Disbursements Report.
    - Doctor Payout & Referral Commission Report.
    - Bank Reconciliation Statement (BRS).
    - GST & TDS Summary Reports.
    - Cash Ledger Shift Audit Report.
    - Monthly Financial Summary Snapshot.
* **Gaps to Implement:**
  * Service `reports.service.ts`.
  * Endpoints (Base `/api/v1/hospital/accounts`):
    - `GET /reports/collections`
    - `GET /reports/daily-cash` (alias `GET /reports/daily-register`)
    - `GET /reports/dues-ageing`
    - `GET /reports/tpa-performance` (alias `GET /reports/payer-settlements`)
    - `GET /reports/doctor-revenue` (alias `GET /reports/revenue-by-department`)

### 3.15 Module 14: Accounts Shift Handover
* **Current State:** Clinical and nursing handovers exist. No accounts/cashier shift handover module exists.
* **Accounts Requirements:**
  * Shift-end handover for Cashiers and Desk Executives:
    - Pre-filled snapshot: Physical cash in main safe, unhanded counter drawers, pending payer replies, patients awaiting payer approval at discharge, pending refund requests, cheques awaiting deposit.
    - Shift outgoing notes and incoming person acknowledgement.
    - Escalation timer: If handover is not acknowledged within configured window, escalates to Finance Manager, then Manager on Duty (MOD).
* **Gaps to Implement:**
  * Service `handover.service.ts`.
  * Endpoints (Base `/api/v1/hospital/accounts`):
    - `POST /handover`
    - `POST /handover/:id/acknowledge`
    - `GET /handover`
    - `GET /handover/:id`

---

## 4. Cross-Cutting Architectural Patterns

### 4.1 Strict 5-Table Rule & Database Normalization
Per **PART T3.2**, exactly 5 new tables are permitted:
1. `payer_cases`
2. `payer_invoices`
3. `payments_out`
4. `bank_items`
5. `account_closes`

All other operational needs are met via targeted additions to existing tables:
- `encounters`: real columns `payer_type`, `payer_party_id`, `payer_case_id`, `approved_amount`, `payer_status`, with backfill migration from `encounters.payer` JSON.
- `bills`: `verification_status`, `payer_type`, `payer_party_id`, `payer_invoice_id`.
- `charges`: already contains `payer_share`, `patient_share`, `non_payable`.
- `payments`: `payer_case_id`, `payer_invoice_id`, `tds_amount`, `business_date`, `bank_item_id`, and updated payment type check.
- `cash_ledgers`: `business_date`, `day_closed_at`, `day_closed_by`, with unique constraint on `(hospital_id, branch_id, business_date)` for main ledgers.
- `cash_ledger_entries`: `source_ledger_id`, `voucher_no`, `counted_amount`, `difference`, `difference_reason`, `bank_item_id`.
- `approvals`: approval types `'payment_out'`, `'payer_write_off'`.
- `stock_documents`: `supplier_invoice` tracking `due_date`, `paid_amount`, `payment_status`.
- `hospital_settings`: section check adds `'accounts'`.

### 4.2 Multi-Tenant Isolation & Row-Level Security
- All 5 new tables include `hospital_id uuid NOT NULL REFERENCES hospitals(id)` and branch scoping references.
- PostgreSQL Row-Level Security (`ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`) is applied to all 5 tables.
- RLS policies restrict operations to `hospital_id = current_setting('app.hospital_id', true)::uuid`.
- Defense-in-depth: Prisma application queries strictly enforce `where: { hospitalId }`.

### 4.3 Month Lock Architecture
- Inviolable accounting principle: Once a month is closed, historical records cannot be modified or deleted.
- Enforced on two levels:
  1. *Database Trigger (`trg_enforce_month_lock`):* Inspects business dates of mutating rows in financial tables (`payments`, `payments_out`, `cash_ledger_entries`, `bank_items`, `payer_cases`, `bills`, `charges`); throws SQL exception if the business month exists in `account_closes`.
  2. *Application Guard (`monthLockGuard`):* Express middleware checking business date parameters before controller execution, returning HTTP 409 `MONTH_CLOSED`.
- Reversal Pattern: Corrections for closed periods require creating opposite-sign reversal entries dated in an active, open month with audit justification.

### 4.4 Decimal Precision & Financial Rounding
- Zero floating-point arithmetic.
- All database columns use `numeric(12,2)`.
- Application arithmetic uses `decimal.js` (wrapped via `DecimalHelper`).
- Deterministic GST and rounding helpers guarantee that `gross = taxable + cgst + sgst + round_off` and `net = patient_share + payer_share`.

### 4.5 Sub-Role Access Control Matrix (PART T2)

| Module / Operation | cashier | billing_executive | insurance_desk | aarogyasri_desk | finance_manager |
|---|:---:|:---:|:---:|:---:|:---:|
| Main Cash Ledger (open, receive, close) | **Full** | View | - | - | **Full** |
| Petty Cash & Floats | **Full** | - | - | - | Approve / Full |
| Bill Verification & Flagging | - | **Full** | - | - | **Full** |
| Deposits & Low Deposit Alerts | View | **Full** | - | - | **Full** |
| Refund & Credit Discharge Decisions | - | Within Limit | - | - | **Full** |
| Patient Dues & Cheques | Collect | **Full** | - | - | **Full** |
| Insurance Cases & Claims | - | View | **Full** | - | **Full** |
| Aarogyasri / Scheme Cases | - | View | - | **Full** | **Full** |
| Corporate Credit & Invoicing | - | - | - | - | **Full** |
| Receivables Management | - | Patient Dues | Payer Cases | Scheme Cases | **Full** |
| Payments Out (Suppliers, Payroll, Doctors) | - | - | - | - | **Full** |
| Bank Reconciliation & Matching | - | - | - | - | **Full** |
| GST, TDS & Accounting Ledgers | - | - | - | - | **Full** |
| Month Close Execution | - | - | - | - | **Full** |
| Financial Reports | Daily Cash | Dues/Deposits | TPA TAT | Scheme Stats | **All Reports** |
| Shift Handover | Cashier | Billing | Insurance | Scheme | Manager |

### 4.6 Concurrency & Anti-Double-Action Guards
- Concurrency-safe atomic updates:
  - Double Handover Receipt: Enforce counter ledger `status = 'handed_over'` in the update condition; second attempt yields HTTP 409 `HANDOVER_ALREADY_RECEIVED`.
  - Double Settlement: Enforce case status `in ('claim_submitted', 'claim_query')` when recording settlement.
  - Double Payment Out: Enforce `status = 'approved'` when executing disbursement.
  - Double Month Close: Enforce database unique constraint on `(hospital_id, branch_id, month)`.
- Self-Approval Prevention: The approvals engine strictly enforces `decided_by != requested_by` (HTTP 409 `SELF_APPROVAL`).

---

## 5. Scheduled Jobs Mapping (PART T6)

| Frequency / Schedule | Job Name | Action & Escalation Path |
|---|---|---|
| **Every 15 min** | `runAwaitingPayerAlerts` | Checks IPD patients marked for discharge where payer approval is awaited > configured minutes; sends alerts to Insurance/Scheme Desk, then escalates to Finance Manager (MOD out-of-hours). |
| **Every 15 min** | `runEnhancementThresholdAlerts` | Compares running bill charges of active payer cases against `approved_current`; if $\ge$ threshold % (e.g. 80%), triggers enhancement alert to Insurance Desk. |
| **Daily 08:00 IST** | `runDailyPayerActionsDue` | Aggregates pre-auths, queries, claims, expected settlements, and scheme follow-ups due today; creates daily action roster. |
| **Daily 08:00 IST** | `runChequesDueDeposit` | Identifies patient/payer cheques due for bank deposit; notifies Cashier. |
| **Daily 08:00 IST** | `runExpectedSettlementsGenerator` | Generates expected card and UPI settlements for yesterday's transactions minus MDR. |
| **Daily 09:00 IST** | `runPatientDueReminders` | Dispatches automated reminder messages (SMS/WhatsApp/Email) for overdue patient bills per reminder schedule. |
| **Daily 09:00 IST** | `runUnrefundedDepositsAlert` | Audits discharged IPD patients whose available deposits have not been refunded > X days; alerts Billing Executive. |
| **Daily 23:30 IST** | `runUnhandedCountersAudit` | Identifies open or closed counter drawers not yet handed over; sends high-priority alert to Cashier and Hospital Admin. |
| **Daily 23:30 IST** | `runUnclosedMainLedgerAlert` | Checks if today's Main Cash Ledger has not been closed; alerts Cashier and Finance Manager. |
| **Weekly (Monday 07:00)** | `runWeeklyReceivablesAgeing` | Compiles receivables aging digest across all payers and delivers summary to Finance Manager and Hospital Admin. |
| **Weekly (Monday 07:30)** | `runCorporateCreditLimitAudit` | Audits outstanding corporate debt against contractual credit limits; alerts Finance Manager of breaches. |
| **Monthly (1st, 06:00 IST)** | `runMonthlyDoctorPayoutDrafts` | Evaluates previous month's charges against doctor payout rules and drafts monthly payout statements. |
| **Monthly (1st, 06:30 IST)** | `runMonthlyCommissionDrafts` | Evaluates referral-linked encounters and prepares draft commission statements for Admin approval. |
| **Monthly (1st, 07:00 IST)** | `runMonthlyCorporateInvoicingDrafts`| Aggregates previous month's corporate credit bills into draft consolidated corporate invoices. |
| **Monthly (1st, 07:30 IST)** | `runOpenMonthCloseChecklist` | Generates the Month Close checklist record for the previous month. |
| **Shift End (+30 min)** | `runAccountsHandoverTimeout` | If shift handover is unacknowledged after 30 minutes, escalates to Finance Manager, then to Manager on Duty (MOD). |

---

## 6. Implementation Strategy & Phase Milestones

```
Phase 0: Gap Analysis & Data Model Documentation (Current Phase - No Code)
    ↓
Phase 1: Database Migrations (5 New Tables + Table Enhancements + RLS + Triggers)
         Accounts Configuration, Role Templates, Numbering & Decimal Arithmetic Helper
    ↓
Phase 2: Bill Verification Queue & Discrepancy Checks;
         Daily Main Cash Ledger, Counter Handover Receipts, Petty Cash, Floats, Bank Deposits, Day Close
    ↓
Phase 3: Deposits & Patient Dues, Low Deposit Alerts, Credit Discharges,
         Bank Refunds, Dues Ageing, Reminders, Payment Links, Cheques Lifecycle
    ↓
Phase 4: Shared Payer-Split Service (`src/modules/hospital/core/payer/`);
         Insurance (TPA) Desk (Pre-auth, Doctor Queries, Interim Approval, Enhancement, Final Approval,
         Reception Final Bill Unblock, Claim Pack Merging, Settlements, TDS, Short Settlements, Rejections, Reimbursements)
    ↓
Phase 5: Aarogyasri / Government Schemes Desk (Beneficiaries, Packages, Cashless Invariants, Follow-ups);
         Corporate Credit (Authorisation, Monthly Invoices, Receipts, Credit Limits)
    ↓
Phase 6: Unified Receivables View & Follow-ups;
         Payments Out Engine (Suppliers, Salary Batches, Doctor Payouts, Commissions, Partners, Statutory)
    ↓
Phase 7: Bank & Reconciliation (Expected Settlements, Statement Import, Auto-Match, BRS);
         GST & TDS Tax Registers, Accounting Books (Day Book, Cash Book), ERP/Tally Export;
         Month Close Checklist & Fiscal Lock Guard
    ↓
Phase 8: Accounts Dashboard, Reporting Suite, Shift Handover Continuity & Scheduled Jobs
    ↓
Phase 9: Comprehensive Jest Integration Test Suite, Flow Documentation (`docs/ACCOUNTS_FLOW.md`),
         OpenAPI/Swagger Verification, and Final Checklist
```
