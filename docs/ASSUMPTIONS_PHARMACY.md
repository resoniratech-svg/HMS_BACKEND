# Assumptions & Operational Decisions: Pharmacy Portal Backend

This document records the foundational assumptions, statutory compliance rules, and operational decisions for the **Pharmacy (Pharmacist) Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T8** of the specification.

---

## 1. Statutory Roles, Sub-Roles & Credential Governance

1. **Role Identification & Sub-Roles (PART B):**
   * Primary Role Code: `pharmacist`.
   * Standard Sub-Roles supported:
     * `pharmacist`: Dispensing, OPD and OTC billing, payment collection, IPD ward supply, ward returns acceptance, counter cash drawer management, stock receipt (GRN), statutory registers maintenance, and shift handover.
     * `pharmacy_incharge`: All capabilities of `pharmacist` plus: stock adjustments, physical stock count audits and count approvals within discretionary limits, supplier returns, purchase requests, controlled-drug difference reconciliation, formulary catalog curation, recall management, and discount/refund approvals within limits.

2. **Statutory Council Credential Verification (PART T2):**
   * Dispensing and billing prescription items requires a valid Pharmacy Council registration number recorded in `users.profile.clinical.registration_no` with `registration_expiry` strictly in the future.
   * If registration is missing or expired, the operation is blocked with HTTP 403 `CREDENTIAL_INVALID`.
   * Non-pharmacist counter staff: May operate counters for Over-The-Counter (OTC) sales only if explicitly permitted by the hospital setting `hospital_settings.pharmacy.otc_by_non_pharmacist = 'yes'`. Attempting to dispense or bill any prescription-only drug without credentials returns HTTP 403 `CREDENTIAL_INVALID`.
   * A daily 06:00 IST cron job audits expiring pharmacist registrations, automatically suspends dispensing privileges upon expiry, and alerts the pharmacy in-charge, HR, and Hospital Admin.

3. **Operational Boundaries (What the Pharmacist CANNOT Do - PART B):**
   * Pharmacy staff **cannot**:
     * Write, modify, or create physician prescriptions (only mark substitutions when the prescribing doctor explicitly permitted it, or send a structured query).
     * Edit selling prices or Maximum Retail Prices (MRP); all pricing is derived strictly from `items.attributes.mrp` / batch MRP and Admin pricing rules.
     * Sell Schedule H, H1, or X medicines without an authentic prescription (internal signed OPD prescription or verified walk-in prescriber details with prescription image).
     * Sell or issue expired, quarantined, or recalled batches under any circumstances.
     * Approve their own discounts or refunds exceeding discretionary role limits.

---

## 2. Pharmacy Clinical Shield & Information Privacy

1. **Information Scoping (PART T2, Rule 2):**
   * Pharmacy staff access patient data strictly through signed prescriptions and active medication orders.
   * Accessible patient data is limited to: full name, age, gender, UHID / patient number, contact mobile, bed/ward location, patient body weight, active drug allergies, renal impairment warning flags, and the prescribing doctor's details.
   * Under no circumstances do pharmacy staff access doctor progress notes, clinical diagnoses, subjective history, surgical operative notes, or confidential diagnostic imaging reports.

---

## 3. Store & Counter Scoping (`storeScope`)

1. **Store Types & Hierarchy (PART T2, T3.1):**
   * Hospital locations include stores (`location_type = 'store'`) and counters (`location_type = 'counter'`).
   * Standard store attributes:
     * `store_type`: `'main_pharmacy'`, `'opd_pharmacy'`, `'ipd_pharmacy'`, `'ward_satellite'`, `'ot_pharmacy'`, or `'quarantine'`.
   * Pharmacy counters are defined with `attributes.counter_kind = 'pharmacy'` and linked to a parent store via `attributes.store_id`.
2. **Quarantine Store Mandate:**
   * Each tenant hospital maintains a dedicated quarantine store.
   * Expired stock, recalled batches, and damaged patient/ward returns are automatically transferred to the quarantine store. Stock in quarantine can never be picked for dispensing or sales.

---

## 4. Stock Accounting & Multi-Batch FEFO Engine

1. **First-Expiry-First-Out (FEFO) Picking (PART T5):**
   * For every requested item line, the system auto-picks batches from the user's active store ordered by `expiry_date ASC`.
   * Batches that are expired (`expiry_date < CURRENT_DATE`), quarantined, or listed in an active recall are excluded.
   * If a single batch cannot fulfill the requested quantity, the line is automatically split across consecutive non-expired batches.
   * Pharmacists may select a different batch only if that batch is non-expired, non-quarantined, and has sufficient stock.
2. **Zero-Negative-Stock & Concurrency Locking (PART T5):**
   * Stock balance for any `(store_id, item_id, batch_no)` can never drop below zero.
   * Inside the sale or supply transaction, row-level locks (`SELECT ... FOR UPDATE`) or transaction-scoped PostgreSQL advisory locks (`pg_advisory_xact_lock(hashtext(store_id || item_id))`) are acquired.
   * If available stock is less than the requested quantity, the transaction is rejected with HTTP 409 `INSUFFICIENT_STOCK`.
3. **Derived Batch Status:**
   * `expired`: `expiry_date < CURRENT_DATE`.
   * `near_expiry`: Expiring within 30, 60, or 90 days.
   * `blocked`: Batch present in quarantine store or listed in an open `drug_recalls` record.

---

## 5. Pricing, GST & Discount Rules

1. **Deterministic Pricing (PART T5):**
   * Selling rates are derived from batch MRP or the Admin's pharmacy pricing rule (rules table: e.g. sell at MRP, or MRP minus %, staff discount, senior citizen discount).
   * MRP is GST-inclusive. Tax calculations use decimal arithmetic:
     $$\text{taxable} = \text{round}\left(\frac{\text{gross}}{1 + \frac{\text{gst}\%}{100}}, 2\right)$$
     $$\text{cgst} = \text{round}\left(\frac{\text{gross} - \text{taxable}}{2}, 2\right), \quad \text{sgst} = \text{gross} - \text{taxable} - \text{cgst}$$
   * Round-off is calculated per hospital setting (`nearest_1` or `none`).
2. **Discretionary Discounts & Approvals:**
   * Pharmacist discount percentages are validated against `rules.discount_limit`.
   * If the requested discount exceeds the user's limit, a formal approval request (`approval_type = 'discount'`) is created and the sale is held in `pending_approval`. Payment cannot proceed until approved.
3. **Coupons:**
   * Patient coupons covering the pharmacy service are validated and applied via the core coupons service (`coupons.service.ts`).

---

## 6. Statutory Drug Schedules & Prescriptions

1. **Schedule Precedence (PART C5, T5):**
   * Effective schedule is resolved in order: Batch-level schedule override (`stock_movements.schedule`) $\rightarrow$ Formulary item schedule (`items.attributes.schedule`) $\rightarrow$ Global drug master schedule (`master_items.data.schedule`).
   * If all are empty, the item is treated as prescription-only unless explicitly flagged as `otc_allowed = true`.
2. **Prescription Requirements:**
   * Schedules `H`, `H1`, and `X`: Strictly require an authentic prescription.
     * OPD: Linked to signed `medication_orders`.
     * Walk-in: Requires customer name, mobile, age, outside prescriber name, medical council registration number, clinic name, and uploaded prescription document.
   * Schedules `OTC` and `S` (cosmetics): Allowed to be sold without prescription details.
3. **Statutory Register Integration:**
   * Every sale of Schedule `H1` or `X` drugs automatically generates an entry in the statutory Schedule H1 / X register view, recording patient details, prescriber details, brand, batch, quantity, and bill reference.

---

## 7. Inpatient (IPD) Supply & Running Bill Integration

1. **No Counter Cash Collection for IPD (PART C3, T5):**
   * IPD medication supplies, emergency STAT issues, and patient-specific ward indent issues are never paid at the pharmacy counter.
   * Supplies post line items to the universal billing ledger (`charges` table) with `source_type = 'pharmacy'` and `status = 'unbilled'`.
   * Payer splits, TPA/insurance claims, and Aarogyasri government scheme rules are resolved at patient discharge at the reception counter.
2. **Emergency STAT Exemption (PART C3, G9):**
   * STAT and emergency medication requests are issued immediately and are never delayed for billing or administrative clearances.
3. **Order Status Governance:**
   * Once supplied, `medication_orders.pharmacy_status` transitions to `'dispensed'` or `'partly_dispensed'`, and `supplied_until` is updated.
   * If an order is discontinued or stopped by a physician, further pharmacy supply is blocked with HTTP 409 `ORDER_NOT_ACTIVE`.

---

## 8. Controlled Drugs & Second-Person Witness Protocol

1. **Institutional Controlled Drug Register (PART C6, T5):**
   * Master pharmacy inventory of Schedule X, narcotics, and psychotropic drugs is managed in `controlled_drug_register` with `register_scope = 'pharmacy'`.
   * Opening balance, received from supplier (GRN), issued to wards/patients, wasted, returned, and closing balance are tracked per shift.
2. **Second-Person Witness Token:**
   * Every controlled drug issue to a ward/patient and every wastage entry (ampoule breakage/spillage) strictly mandates a second user's confirmation token.
   * The token is verified and consumed via `verifyAndConsumeSecondPersonToken` (short-lived, 2-minute validity, single-use, different user).
3. **Shift Handover Count:**
   * Physical count at shift end must be verified by two staff members.
   * Any variance between counted and expected balance automatically dispatches an alert to the pharmacy in-charge and records discrepancy details.

---

## 9. Returns, Refunds & Discharge Gating

1. **Outpatient Returns:**
   * Looked up via original `bill_no`.
   * Sealed and unexpired items are returned to their original batch (`return_in`). Damaged or unsealed items are routed to quarantine (`quarantine_in`).
   * Cash refunds require an active open pharmacy cash ledger. Refunds above the pharmacist's limit trigger an approval request.
2. **Inpatient Ward Returns & Discharge Gating (PART C7, F12):**
   * Unused medicines returned by ward nurses upon order discontinuation or discharge are accepted by the pharmacist.
   * Fit items are returned to stock; damaged items to quarantine.
   * Generates credit charge line items (`source_type = 'pharmacy_return'`, negative `gross` and `qty`) on the patient's running bill.
   * When all pending returns for a discharging patient are processed, the pharmacist completes the discharge milestone `pharmacy_returns_done` on the encounter tracker.
3. **Supplier Returns:**
   * In-charge generates return documents for expired or near-expiry batches. Triggers `supplier_return` approval, removes stock via `supplier_return_out`, and forwards debit details to Accounts.

---

## 10. Cash Ledger Discipline (Pharmacy Counters)

1. **Counter Drawer Rules (PART C3, Module 6):**
   * Pharmacy counters are physical locations with cash drawers.
   * Opening a shift requires counted opening denominations.
   * No cash sale or cash refund can be executed without an active open ledger for that user and counter (HTTP 409 `LEDGER_NOT_OPEN`).
   * Shift closure requires physical denomination entry; discrepancies exceeding configured tolerance generate an approval request.

---

## 11. Scheduled Background Automation (Jobs)

1. **Cron Schedules (Asia/Kolkata):**
   * `*/15 * * * *`: Audit pending STAT / urgent ward requests and long-waiting OPD prescriptions; escalate to pharmacist, then in-charge.
   * `0 7 * * *`: Expiry check (90, 60, 30 days), automatic quarantine movement for expired batches, low-stock reorder suggestions.
   * `30 23 * * *`: Audit unclosed pharmacy cash drawers; alert pharmacist and Accounts.
   * Shift end: Pre-fill handover checklist; controlled-drug count reminder; alert in-charge and MOD if unacknowledged.
   * `0 6 * * *`: Audit pharmacist council registration expiry; suspend dispensing privileges and alert in-charge, HR, Admin.
   * Monthly: Pre-compile Schedule H1 / X and controlled drug registers for statutory inspection.
2. **Idempotence & System Audit:**
   * All scheduled background tasks are idempotent and log actions under actor `userId = 'system'` in `audit_logs`.
