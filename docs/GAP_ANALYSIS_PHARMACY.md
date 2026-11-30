# Gap Analysis: Pharmacy (Pharmacist) Portal Backend

## 1. Executive Summary

This document establishes the comprehensive Gap Analysis for building the **Pharmacy (Pharmacist) Portal Backend (REST API)** within the multi-tenant SaaS Hospital Management System (HMS).

The existing backend platform currently provides:
1. **Super Admin Platform (11 tables):** System governance, tenant hospitals, subscription plans, invoices, master items (drug master, drug schedules, dosage forms), global templates, support tickets, data imports, platform settings, password requests, and audit logs.
2. **Hospital Admin Portal (16 tables):** Tenant locations (branches, wards, rooms, beds, counters, OT rooms, stores), clinical and administrative departments, hospital settings (counters, escalation matrices, clinical rules, pharmacy rules), roles, parties (insurers, TPAs, suppliers, referral partners), price items (tariffs, packages), rules (discount limits, pricing rules), approvals, coupons, compliance records, tasks (housekeeping, maintenance), MRD entries, items (catalogs), stock documents, stock movements, and notifications.
3. **Receptionist / Shared Core Data Layer (9 tables):** Patients (EMPI, demographics, payer profiles), encounters (OPD visits, IPD admissions, Emergency triage, Day-Care sessions, Tele-consultations, Diagnostic walk-ins), encounter locations (bed occupancy, transfer tracking), service orders (diagnostic and procedure orders), charges (unified billing line items), bills (invoices), payments (receipts, deposits, refunds), cash ledgers, and cash ledger entries.
4. **Doctor / Shared Clinical Layer (12 tables):** Clinical notes, diagnoses, allergies, medication orders (OPD and IPD), observations (vital signs & scores), surgeries, handovers, alerts, favourites, last viewed, access grants, and duty roster.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents, and controlled drug register. Ward indents, returns, and controlled drug administration with witness verification.
6. **Laboratory and Radiology Portals:** Diagnostic specimen/study execution, lab results/reports, QC runs, blood bank, PACS links, and diagnostic equipment management.

The **Pharmacy Portal** introduces outpatient (OPD) prescription dispensing and counter billing, unregistered walk-in and Over-The-Counter (OTC) sales, inpatient (IPD) ward supply (charged to the patient's running bill without upfront payment), ward indents and returns, pharmacy cash drawer ledgers, multi-store stock management with batch/expiry/schedule tracking, goods receipt (GRN) and purchase requests, Schedule H1 / X and controlled drug registers, batch recall workflows, shift handovers, and statutory pharmacy reporting.

To maintain architectural integrity, avoid bloat, and strictly adhere to the **2-Table Rule (PART T3.2)**, exactly 2 new tables are added:
1. `dispensations` (every dispensing event across OPD, walk-in, OTC, IPD, STAT, ward indents, and discharge)
2. `drug_recalls` (quarantine tracking of recalled batches, affected patient tracing, and clinician notification)

All other pharmacy workflows map directly into targeted, non-breaking schema enhancements to existing tables (`bills`, `charges`, `medication_orders`, `items`, `stock_movements`, `locations`, `stock_documents`, `approvals`, `controlled_drug_register`, and `hospital_settings`).

---

## 2. Existing Infrastructure & Reusable Platform Assets

| Infrastructure Area | Existing Asset / Path | Reusable Capability for Pharmacy Portal |
|---|---|---|
| **Runtime & Language** | Node.js 20 LTS, Express 4, TypeScript Strict | Consistent runtime environment, strict typing, async/await error propagation. |
| **Database & ORM** | PostgreSQL 16, Prisma ORM 5.22 | Schema migrations, Prisma models, type-safe query client, transactions, advisory locks, and raw SQL views. |
| **Multi-Tenant Context** | `src/modules/hospital/common/tenantContext.ts` | Injects `req.hospitalId`, runs `withTenantSession()` injecting `app.hospital_id` and `app.user_id` into PostgreSQL session for RLS. |
| **Active Hospital Guard** | `src/modules/hospital/common/requireHospitalActive.ts` | Suspended tenant handling: ensures emergency and admitted inpatient pharmacy supply continues without disruption. |
| **Role Authorization** | `src/modules/hospital/common/hospitalAuthorize.ts` | Evaluates `roles.permissions + users.extra_access ∩ package modules`. |
| **Statutory Pharmacy Credential** | `src/modules/hospital/common/hospitalAuthorize.ts` | Validates pharmacist council registration (`users.profile.clinical.registration_no` with future `registration_expiry`); enforces HTTP 403 `CREDENTIAL_INVALID` for dispensing prescription drugs. |
| **Branch Scoping** | `src/modules/hospital/common/branchScope.ts` | Scopes pharmacy counters, stores, and transactions to user's assigned branch. |
| **Store & Counter Scoping** | `src/modules/hospital/pharmacy/common/storeScope.ts` (to build) | Validates user's assigned pharmacy stores and counters from user profile/attributes. |
| **Audit Logging** | `src/utils/audit.ts` (`audit_logs` table) | Mandated for every dispensation, sale, refund, return, adjustment, GRN, controlled drug transaction, and recall. |
| **Atomic Numbering** | `src/modules/hospital/common/numbering.ts` | Concurrency-safe sequence generation with row-level locks on `hospital_settings.counters` (`dispense_no`, `bill_no`, `payment_no`, `recall_no`, `grn_no`). |
| **Clinical Shield** | `src/modules/hospital/common/clinicalShield.ts` | Pharmacy staff see only prescription header, patient demographics, weight, allergies, and renal warning—never progress notes or clinical history. |
| **Bills & Billing Core** | `src/modules/hospital/core/bills.core.ts` | Core bill creation, totals computation, and discount approval integration. |
| **Payments Core** | `src/modules/hospital/core/payments.core.ts` | Payment recording with split modes (cash, card, UPI), receipt sequencing, and ledger validation. |
| **Cash Ledger Core** | `src/modules/hospital/core/ledgers.core.ts` | Shift cash drawers, opening balances, cash sale counts, refunds, petty cash entries, and closing discrepancy checks. |
| **Charges Core Service** | `src/modules/hospital/core/charges.core.ts` | Posting IPD running bill charges (`source_type = 'pharmacy'`) and credit adjustments (`source_type = 'pharmacy_return'`). |
| **Approvals Engine** | `src/modules/hospital/approvals/approvals.service.ts` | Reused for discounts above limit, refunds, bill cancellations, stock adjustments, and supplier returns. |
| **Coupons Engine** | `src/modules/hospital/coupons/coupons.service.ts` | Validation and redemption of patient discount coupons applicable to pharmacy services. |
| **Shared Stock Core** | `src/modules/hospital/core/stock/` (to establish) | Live balance calculation, FEFO multi-batch picking, pessimistic row/advisory locking, and zero-negative-stock invariants. |
| **Second-Person Witness Token**| `src/modules/hospital/nurse/common/secondPersonToken.ts` | Reused for witness verification on controlled drug issue and wastage. |
| **Discharge Tracker** | `src/modules/hospital/reception/encounters/` | Gating discharge clearance step: updates `pharmacy_returns_done` upon acceptance of IPD returns. |
| **Templating & PDF** | `src/utils/pdf.ts`, `templateRenderer.ts` | Generation of PDF pharmacy bills, OTC bills, refund receipts, GRN vouchers, and Schedule H1 / X registers. |
| **Job Scheduling** | `src/jobs/index.ts` & `src/jobs/hospital/index.ts` | Background cron scheduler (Asia/Kolkata) for STAT alerts, expiry quarantine, low-stock notifications, ledger audits, and registration checks. |

---

## 3. Module-by-Module Gap Analysis (11 Modules + Top Bar & Shared Core)

### 3.1 Top Bar & Search
* **Current State:** Global search handles patient lookup and bed queries. Store module searches items by code and name.
* **Pharmacy Requirements:**
  * Top bar item search by barcode, brand, generic name, or composition.
  * Rapid lookup returns available stock by batch in FEFO order, current MRP, statutory schedule, and approved substitutes (same composition and strength).
  * Counter and cash ledger status pill (active counter name, ledger status: open/closed, current cash balance).
  * Store selector dropdown (Main Pharmacy, OPD Counter, Ward Stores, OT Satellite Store) scoped to user's permissions.
  * Patient search returning non-clinical demographic details (name, UHID, mobile, age, gender) for prescription attachment.
* **Gap to Implement:**
  * Endpoint `GET /api/v1/hospital/pharmacy/items/search?q=&barcode=&store=`.
  * Endpoint `GET /api/v1/hospital/pharmacy/patients/search?q=`.
  * Store context resolution middleware `storeScope`.

### 3.2 Module 1: Dashboard & Updates
* **Current State:** Doctor, nurse, and admin dashboards exist; no pharmacist-specific dashboard.
* **Pharmacy Requirements:**
  * Real-time operational metric cards:
    * OPD prescriptions waiting / in progress.
    * IPD medication orders to verify / supply.
    * Emergency STAT requests pending.
    * Ward indents awaiting issue.
    * IPD returns awaiting acceptance (discharge gating).
    * Today's sales breakdown (OPD, OTC, IPD issues, total revenue).
    * Active cash ledger status (opening balance, cash collected, expected closing cash).
    * Inventory alerts (low stock below reorder level, expiring in 30/60/90 days, expired batches blocked in quarantine).
    * Controlled-drug shift verification due.
    * Handover awaiting incoming acknowledgement.
  * Quick action triggers: Next prescription, New OTC sale, Ward request, Accept return, Stock entry (GRN).
  * Long polling / incremental update endpoint (`GET /updates?since=`) for counter screens.
* **Gap to Implement:**
  * Service `pharmacyDashboard.service.ts` aggregating metrics in parallel queries.
  * Endpoints: `GET /dashboard`, `GET /updates?since=`.

### 3.3 Module 2: Prescription Queue (OPD)
* **Current State:** Doctors create `medication_orders` with context `'opd'`. Orders have `pharmacy_status = 'pending'` when signed. Receptionist cannot see them due to clinical shield.
* **Pharmacy Requirements:**
  * List signed prescriptions with filters (`status=waiting|in_progress|done`, date range `from` / `to`).
  * Detailed prescription viewer displaying:
    * Patient header (name, age, gender, patient ID, mobile, weight, active allergies in red).
    * Prescribing doctor name and registration number.
    * Prescribed lines: form prefix (TAB, SYP, INJ), brand/name, strength, composition, dosage pattern, frequency, duration, calculated quantity, substitution allowed flag.
    * Stock availability status per line: in stock, low, out of stock.
    * Suggested batches sorted by FEFO (earliest expiry first), rack location, MRP.
    * Safety warnings: known patient allergies, drug interactions, duplicate therapy.
  * Line-level pharmacist actions:
    * Confirm/edit quantity.
    * Change batch (restricted to non-expired, non-quarantined batches).
    * Substitute item: permitted only when doctor flagged `substitution_ok = true` and target item has identical composition and strength. Automatically notifies doctor.
    * Mark line out of stock: triggers doctor notification requesting alternative prescription.
    * Mark line not taken by patient with mandatory reason.
    * Link free-text item: map non-formulary / free-text item to an active stock item with doctor agreement note, or flag "buy outside".
  * Direct hand-off to Counter Billing (Module 4) upon line confirmation.
* **Gap to Implement:**
  * Prescription queue service in `src/modules/hospital/pharmacy/prescriptions/`.
  * Endpoints: `GET /prescriptions`, `GET /prescriptions/:no`, `POST /prescriptions/:no/lines/:lineId/out-of-stock`, `POST /prescriptions/:no/lines/:lineId/substitute`, `POST /prescriptions/:no/lines/:lineId/not-taken`, `POST /prescriptions/:no/lines/:lineId/link-item`.

### 3.4 Module 3: Ward Orders & Requests (IPD)
* **Current State:** IPD medication orders exist in `medication_orders` with context `'ipd'`. Nurse MAR administers doses but does not perform inventory dispensing or charge posting.
* **Pharmacy Requirements:**
  * Verification workflow (3a): List new IPD medication orders by ward and patient. Pharmacist reviews dose, route, allergies, and renal warning flags. Pharmacist can "Verify" or "Query" the prescriber. Queried orders show `pharmacy_status = 'queried'` with structured query details visible to doctor.
  * IPD Supply workflow (3b): Verified orders selected for supply over hospital-configured window (e.g. 24 or 72 hours). System calculates required units, auto-picks batches via FEFO, deducts stock via `ipd_issue_out`, posts charges to patient's running bill (`source_type = 'pharmacy'`), and marks `medication_orders` as `dispensed` with `supplied_until` timestamp. Nurse MAR immediately reflects "supplied".
  * Ward Indents (3c): Nurses raise `stock_documents` of type `'requisition'` for patient-specific items or ward floor stock. Pharmacist issues items: patient-specific lines post charges; ward stock lines post `stock_movements` (`transfer_out`/`transfer_in`) without charging until administered.
  * STAT / Emergency Orders (3d): High-priority emergency orders float to top of queue, dispensed immediately without upfront billing or administrative delay.
  * Discharge Medicines (3f): Doctors create discharge prescriptions. Pharmacy dispenses medicines, routed either to IPD final bill or collected at pharmacy counter based on `hospital_settings.pharmacy.discharge_meds_billing`. Updates discharge tracker.
  * Stopped / Changed Orders (3g): Orders modified or stopped by doctors automatically prevent further supply (`ORDER_NOT_ACTIVE`).
* **Gap to Implement:**
  * Ward order management service in `src/modules/hospital/pharmacy/ward/`.
  * Endpoints: `GET /ward/orders`, `POST /ward/orders/:orderId/verify`, `POST /ward/orders/:orderId/query`, `POST /ward/supply`, `POST /ward/stat`, `GET /ward/indents`, `POST /ward/indents/:docId/issue`, `GET /ward/discharge-medicines`, `POST /ward/discharge-medicines/:prescriptionNo/dispense`.

### 3.5 Module 4: Billing & Sales
* **Current State:** Reception billing covers OPD consultations, lab, and radiology bills via `bills.core.ts`. Counter cash drawer enforced for receptionists.
* **Pharmacy Requirements:**
  * Four retail sale types:
    1. OPD Prescription Sale: Linked to OPD prescription; automatically loads priced lines.
    2. Walk-in Sale with Outside Prescription: Fast-entry customer profile (name, mobile, age), outside prescriber metadata (doctor name, council registration, clinic), prescription image/PDF upload. Required for Schedule H/H1/X items.
    3. OTC Sale: Over-the-counter and Schedule S (cosmetics) items only; customer details optional; no prescription required.
    4. Staff Sale: Hospital staff discount rule applied automatically.
  * Financial & Tax Calculations:
    * Decimal arithmetic (preventing floating point inaccuracies).
    * MRP inclusive of GST: $\text{taxable} = \frac{\text{amount}}{1 + \frac{\text{gst}\%}{100}}$, $\text{CGST} = \text{SGST} = \frac{\text{amount} - \text{taxable}}{2}$.
    * Hospital rounding policy (`nearest_1` or `none`).
  * Approval Gates:
    * Discretionary pharmacist discount compared against `rules.discount_limit`. Exceeding limits creates `approvals` record and holds bill in `pending_approval`.
    * Coupon code validation via core `coupons.service`.
  * Atomic Sale Transaction (`POST /sales`):
    * Validates stock balances, batch status, prescription requirements.
    * Creates `dispensations` record.
    * Posts `sale_out` stock movements per batch.
    * Creates `bills` record (bill_type: `pharmacy_rx`, `pharmacy_walkin`, `otc`, `pharmacy_staff`).
    * Records `payments` record with payment splits (cash requires active user's open pharmacy ledger).
    * Creates Schedule H1 / X and controlled drug register entries.
    * Updates `medication_orders.pharmacy_status`.
    * All executed inside an atomic database transaction.
  * Bill cancellation: Same-day cancellation before goods leave requires supervisor approval; generates reversal stock movements.
  * Printing & Messaging: PDF pharmacy invoice (GST, drug licence nos, pharmacist details, batch/expiry, "goods once sold" policy text) and WhatsApp sharing.
* **Gap to Implement:**
  * Billing service in `src/modules/hospital/pharmacy/billing/`.
  * Endpoints: `POST /sales/preview`, `POST /sales`, `POST /sales/:billId/approval-status`, `POST /bills/:id/cancel-request`, `GET /bills/:id/print`, `POST /bills/:id/send`, `POST /walkin/prescription-upload`.

### 3.6 Module 5: Returns & Refunds
* **Current State:** General billing allows refunds against billed items; reception handles financial refunds. No physical pharmacy stock return flow.
* **Pharmacy Requirements:**
  * OPD / Walk-in Returns: Search original bill by `bill_no`. Select items and quantities returned. Pharmacist inspects seal and condition. If fit for sale, stock is returned to the original batch (`return_in`); if damaged/expired, routed to quarantine store. Refund issued (cash from ledger or original digital mode). If refund amount exceeds pharmacist limit, routes to supervisor approval.
  * IPD Ward Returns: Nurses return discontinued or post-discharge medicines via `stock_documents` (`return_to_store`). Pharmacist verifies physical units, accepts items as fit or damaged, creates `return_in` or `quarantine_in` stock movements, and posts negative charges (`source_type = 'pharmacy_return'`) to the running bill.
  * Discharge Gating: Accepting all pending IPD returns for a discharging patient completes the discharge tracker milestone `pharmacy_returns_done`.
  * Supplier Returns: In-charge identifies expired, damaged, or near-expiry items. Creates return document to vendor, triggers `supplier_return` approval, and generates `supplier_return_out` movements with debit notes for Accounts.
* **Gap to Implement:**
  * Returns service in `src/modules/hospital/pharmacy/returns/`.
  * Endpoints: `GET /returns/opd/lookup`, `POST /returns/opd`, `GET /returns/ward`, `POST /returns/ward/:docId/accept`, `POST /returns/supplier`.

### 3.7 Module 6: Cash Ledger
* **Current State:** Core ledger service (`ledgers.core.ts`) manages reception counters.
* **Pharmacy Requirements:**
  * Pharmacy counters operate as `locations` of type `'counter'` with `attributes.counter_kind = 'pharmacy'` and linked `store_id`.
  * Shift-based cash drawer management:
    * Open drawer with counted physical denominations and float.
    * Cash sales and cash refunds automatically accumulate.
    * Petty cash expenditures recorded with vouchers.
    * Close drawer at shift end: compare counted cash with system expected cash; discrepancy exceeding threshold raises approval request.
    * Handover cash to incoming pharmacist or Accounts.
    * Strict enforcement: no cash sale or cash refund permitted without an active open ledger for that user and counter.
* **Gap to Implement:**
  * Thin pharmacy ledger controller in `src/modules/hospital/pharmacy/ledger/` delegating to `ledgers.core.ts`.
  * Endpoints: `GET /ledger/current`, `POST /ledger/open`, `POST /ledger/:id/expenditures`, `POST /ledger/:id/close`, `POST /ledger/:id/handover`, `GET /ledger/:id/print`.

### 3.8 Module 7: Stock & Formulary Management
* **Current State:** Store module tracks general inventory with basic FIFO/manual movements.
* **Pharmacy Requirements:**
  * Live stock balance view by store, item, batch, expiry date, MRP, purchase rate, rack location.
  * Stock status classification: available, near expiry (30, 60, 90 days), expired-blocked, damaged, quarantined, recalled.
  * Inter-Store Transfers: Transfer stock from Central Pharmacy Store to OPD Counter Store, Ward Satellite Stores, or OT Store with receipt acknowledgement (`transfer_out` -> `transfer_in`).
  * Stock Adjustments: Breakage, spillage, loss, count corrections. Requires in-charge role; amounts above threshold require Admin approval.
  * Physical Stock Count / Audit: Generate count sheet by rack/category, enter physical counts, identify variances, and submit for adjustment approval.
  * Hospital Formulary: Curate drug catalog from global drug master (`master_items`) or create local items with clinical justification. Define reorder levels, rack locations, high-alert status, controlled drug flag, OTC eligibility, and therapeutic substitutes.
* **Gap to Implement:**
  * Stock service in `src/modules/hospital/pharmacy/stock/`.
  * Endpoints: `GET /stock`, `GET /stock/:itemId/batches`, `POST /stock/transfers`, `POST /stock/transfers/:docId/receive`, `POST /stock/adjustments`, `POST /stock/audits`, `PUT /stock/audits/:docId/counts`, `POST /stock/audits/:docId/submit`, `GET /formulary`, `POST /formulary`, `PATCH /formulary/:itemId`.

### 3.9 Module 8: Stock Entry & Purchase
* **Current State:** Store module has purchase orders and basic GRN.
* **Pharmacy Requirements:**
  * Purchase Requests: Pharmacist generates purchase requests from reorder lists or manual entry, routed to Hospital Admin Store & Purchase.
  * Purchase Orders: Pharmacy views open purchase orders placed with approved pharmaceutical suppliers.
  * Goods Receipt (GRN):
    * Record inward supplier delivery against PO or direct.
    * Detailed batch metadata per line: generic name, brand, manufacturer, dosage form, pack size, batch number, manufacturing date, mandatory future expiry date, received quantity, free quantity, purchase rate, MRP, selling rate, HSN code, GST %, statutory schedule (optional override), rack location, store ID.
    * Mandatory statutory checks: reject already-expired stock; warn if shelf life is below hospital minimum (`min_shelf_life_days`); warn if MRP is lower than purchase rate; detect duplicate supplier invoices.
    * Generates `grn_in` stock movements, updates linked PO fulfillment status, and routes supplier invoice to Accounts for payables processing.
* **Gap to Implement:**
  * Purchase and GRN service in `src/modules/hospital/pharmacy/purchase/`.
  * Endpoints: `POST /purchase-requests`, `GET /purchase-requests`, `GET /purchase-orders`, `POST /grn`, `GET /grn/:docId/print`.

### 3.10 Module 9: Controlled Drugs & Registers
* **Current State:** Nurse module manages ward-level controlled drug register in `controlled_drug_register`.
* **Pharmacy Requirements:**
  * Pharmacy Store Controlled Drug Register:
    * Reuses `controlled_drug_register` table with `register_scope = 'pharmacy'` and `ward_id` holding the pharmacy store location ID.
    * Tracks opening balance, received from supplier (GRN), issued to wards/patients, wasted (spillage/breakage), returned from wards, and closing balance.
    * Mandatory witness token (`verifyAndConsumeSecondPersonToken`) for any controlled drug issue or wastage.
    * Shift end balance verification by two checkers. Any discrepancy automatically triggers an alert to the pharmacy in-charge.
  * Statutory Schedule H1 / X Register:
    * Mandated by drug control authorities for habit-forming, psychotropic, and restricted antibiotics.
    * Auto-populated on every sale/dispensation containing Schedule H1 or X drugs.
    * Records date, patient name and address/mobile, prescribing doctor name and council registration, medicine brand and composition, quantity dispensed, and bill/dispensation number.
    * Exportable to PDF/Excel for statutory drug inspector audits.
* **Gap to Implement:**
  * Controlled drugs and statutory registers service in `src/modules/hospital/pharmacy/registers/`.
  * Endpoints: `GET /controlled`, `POST /controlled/:rowId/entry`, `POST /controlled/:rowId/close`, `GET /registers/h1-x`, `GET /registers/controlled`.

### 3.11 Module 10: Handover
* **Current State:** Clinical handovers exist for doctors and nurses (`handovers` table).
* **Pharmacy Requirements:**
  * End-of-shift structured handover containing:
    * Pending OPD prescriptions.
    * Unverified or unsupplied IPD orders.
    * Open STAT/emergency requests.
    * Pending ward indents and returns.
    * Cash ledger handover status and float transferred.
    * Controlled drug balance count completion and unresolved discrepancies.
  * Incoming pharmacist review and explicit acknowledgement. Unacknowledged handovers escalate to the pharmacy in-charge, then Medical Officer on Duty (MOD).
* **Gap to Implement:**
  * Shift handover service in `src/modules/hospital/pharmacy/handover/`.
  * Endpoints: `GET /handover/draft`, `POST /handover`, `POST /handover/:id/acknowledge`.

### 3.12 Module 11: Reports
* **Current State:** Hospital admin and reception reports cover census, collections, and billing.
* **Pharmacy Requirements:**
  * Comprehensive suite of operational, financial, clinical, and statutory reports:
    1. Pharmacy Sales Report (by day, payment mode, pharmacist, prescriber).
    2. GST Summary Report (taxable, CGST, SGST, HSN breakdown).
    3. Discount & Coupon Audit Report.
    4. Returns & Refunds Ledger.
    5. Counter Cash Ledger Shift History.
    6. Stock Valuation Report (FIFO / purchase rate by store).
    7. Low Stock & Reorder Report.
    8. Expiry Analysis Report (expired, 30, 60, 90 days).
    9. Fast & Slow-Moving Stock Analysis (ABC / FSN).
    10. Purchase & GRN Register.
    11. Supplier Return Summary.
    12. Stock Adjustments & Wastage Report.
    13. Controlled Drug Register Export.
    14. Schedule H1 / X Statutory Register Export.
    15. Out-of-Stock & Substitution Audit (clinical governance).
* **Gap to Implement:**
  * Pharmacy reporting service in `src/modules/hospital/pharmacy/reports/`.
  * Endpoint: `GET /reports/:report?from=&to=&store=&format=`.

### 3.13 Recalls (Dedicated Safety Workflow)
* **Current State:** No recall management mechanism in existing modules.
* **Pharmacy Requirements:**
  * Formal batch recall workflow:
    * In-charge registers recall: item ID, affected batch numbers, source (regulator, manufacturer, internal QA), official notice file, reason.
    * Immediately moves all inventory of specified batches across all hospital stores to the quarantine store (`quarantine_out`/`quarantine_in`), blocking them from sale.
    * Automatically traces all historical dispensations containing the recalled batches.
    * Generates list of affected patients, encounters, and prescribing doctors.
    * Dispatches urgent alerts to prescribing doctors for clinical follow-up.
* **Gap to Implement:**
  * Recall service in `src/modules/hospital/pharmacy/recalls/`.
  * Endpoints: `POST /recalls`, `GET /recalls`, `PATCH /recalls/:id`.

### 3.14 Shared Core Stock Service
* **Current State:** Doctor prescribing checks medication orders without live batch awareness.
* **Pharmacy Requirements:**
  * Shared core service located at `src/modules/hospital/core/stock/`:
    * `GET /api/v1/hospital/core/stock/live?drugCode=&composition=`
    * Aggregates live available stock across pharmacy stores by drug code or active composition.
    * Classifies availability: `in_stock`, `low_stock`, `out_of_stock`.
    * Suggests available formulary alternatives with identical composition and strength.
    * Enforces rule: batch numbers and internal pricing are never exposed on external prints or doctor notes.
* **Gap to Implement:**
  * Core stock service and controller in `src/modules/hospital/core/stock/`.

---

## 4. Technical & Architectural Gaps

### 4.1 Concurrency & Negative Stock Prohibition
* **Gap:** Existing store issue checks aggregate balances, but concurrent requests could cause overselling.
* **Solution:** Pessimistic locking. In PostgreSQL, lock stock movement rows or utilize transaction-scoped advisory locks on `(store_id, item_id)` during sale and issue transactions. Every deduction verifies that available units $\ge$ requested quantity. The stock service strictly raises HTTP 409 `INSUFFICIENT_STOCK` if a batch cannot be fulfilled.

### 4.2 Multi-Batch FEFO Engine
* **Gap:** Doctors prescribe a single quantity (e.g. 15 tablets), but inventory may be distributed across multiple batches (e.g. 5 tablets expiring next month, 10 tablets expiring next year).
* **Solution:** Automated First-Expiry-First-Out (FEFO) allocation engine. Line requests are automatically split into discrete batch allocation legs ordered by `expiry_date ASC`, skipping expired, quarantined, or recalled batches.

### 4.3 GST-Inclusive Decimal Precision
* **Gap:** Standard JavaScript numbers suffer from floating point representation anomalies.
* **Solution:** Mandate `decimal.js` or `Prisma.Decimal` for all rate, discount, GST, and net calculations. Compute taxable base backwards from GST-inclusive MRP:
  $$\text{taxable} = \text{round}\left(\frac{\text{amount}}{1 + \frac{\text{gst}\%}{100}}, 2\right)$$
  $$\text{cgst} = \text{round}\left(\frac{\text{amount} - \text{taxable}}{2}, 2\right), \quad \text{sgst} = \text{amount} - \text{taxable} - \text{cgst}$$

### 4.4 Statutory Credential & Second-Person Witness Checks
* **Gap:** Ensure only legally registered pharmacists dispense prescription drugs, and narcotic issues are double-checked.
* **Solution:**
  * Guard all prescription dispensing and billing routes with statutory credential validation (`users.profile.clinical.registration_no` with valid future expiry date).
  * Require a short-lived, signed JWT witness token (`verifyAndConsumeSecondPersonToken`) for controlled drug issues and wastage entries.

---

## 5. Summary of Deliverables by Phase

* **Phase 0:** Gap analysis, data model architecture, and operational assumptions documentation (no code).
* **Phase 1:** Migrations (schema changes + 2 new tables + RLS), store scope middleware, credential and witness checks, numbering sequences, hospital formulary, quarantine stores, and core stock service (balances, FEFO, locking).
* **Phase 2:** Stock management (lists, batches, transfers) and Stock entry / purchase (GRN with validations, purchase requests, PO links).
* **Phase 3:** Prescription queue (FEFO batch suggestions, warnings, substitutions, out of stock) and Cash ledger (pharmacy counters).
* **Phase 4:** Billing & sales (preview, atomic sale transaction, pricing rules, GST, discounts with approval, coupons, schedule compliance, split payments, prints, cancellations).
* **Phase 5:** Ward orders & requests (verification, queries, IPD supply with running bill charges, STAT orders, ward indents, discharge medicines, order stop handling).
* **Phase 6:** Returns & refunds (OPD, IPD ward returns with negative charges and discharge tracker, quarantine routing, supplier returns), controlled drugs & registers (H1/X, narcotics), drug recalls, stock audits & adjustments.
* **Phase 7:** Shift handover, dashboard, reports, scheduled background jobs (node-cron, Asia/Kolkata), and live stock endpoint for doctors.
* **Phase 8:** Full test suite (Jest + Supertest), Swagger documentation, and final end-to-end verification checklist.
* **Phase 9:** Capstone Multi-Module Integration & End-to-End Operational Lifecycles (`tests/modules/hospital/pharmacy_phase9.test.ts`), modeling and validating all clinical, statutory, and cross-functional lifecycles (OPD prescription-to-dispense with FEFO & reverse GST, IPD ward supply & return reversal with running bill milestone, emergency STAT bedside dispatch, crash cart floor stock indents, controlled drug dual-witness verification & discrepancy reconciliation, batch recall quarantine segregation & prescriber tracing, cold-chain GRN & supplier debit note, shift succession, and background automated cron jobs).
