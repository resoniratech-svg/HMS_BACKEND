# Hospital Pharmacy Portal – Comprehensive Architecture & Operational Flows

Node.js 20 LTS · Express 4 + TypeScript (strict) · PostgreSQL 16 · Prisma ORM

---

## 1. Architectural Overview & Security

The Pharmacy Portal is built directly into the HMS SaaS backend with strict multi-tenant isolation, row-level security (RLS) on `hospital_id`, branch scoping, store scoping, and specialized clinical role credentials.

```
[Incoming Request]
       │
       ▼
1. authenticate (JWT Bearer Token)
       │
       ▼
2. tenantContext (RLS set_config app.hospital_id)
       │
       ▼
3. requirePasswordChanged
       │
       ▼
4. requireHospitalActive (Suspended hospital allows emergency / admitted supply)
       │
       ▼
5. hospitalAuthorize('pharmacy', action)
       │
       ▼
6. branchScope (branch_id filter)
       │
       ▼
7. storeScope (Validates user's assigned pharmacy stores / counters)
       │
       ▼
8. Pharmacy Sub-role & Clinical Credential Middleware
       │
       ▼
[Pharmacy Controller & Transactional Services]
```

### Access Control & Sub-Roles
- **Pharmacist (`pharmacist`)**: Dispenses OPD prescriptions, bills counter sales, verifies & supplies IPD ward medications, accepts customer returns, operates shift cash drawer, records GRN, and maintains controlled drug registers. Requires valid council registration (`users.profile.clinical.registration_no` with future expiry date); billing prescription drugs without valid credentials yields `403 CREDENTIAL_INVALID`.
- **Pharmacy Incharge (`pharmacy_incharge`)**: In addition to pharmacist capabilities, approves stock adjustments, handles supplier returns, initiates/closes drug recalls, creates purchase requests, updates hospital drug formulary, and reconciles controlled drug physical discrepancies.
- **Witness Protocol**: Controlled drug issues, destructions, and discrepancy resolutions require a second authenticated user's witness token via `verifyWitnessToken(token, hospitalId, currentUserId)`.

---

## 2. Multi-Store Inventory & FEFO Stock Engine

### Store Hierarchy
Pharmacy stores are configured in the `locations` table with `location_type = 'store'` and `attributes->>'store_type'`:
- **Central Store (`central`)**: Main receiving warehouse for bulk supplier receipts (GRN) and inter-store distribution.
- **Counter Store (`counter` / satellite)**: Point-of-sale dispensary attached to OPD billing desks.
- **Satellite Stores (`satellite`)**: Specialty stores (e.g. ICU satellite, emergency satellite, OT pharmacy).
- **Quarantine Store (`quarantine`)**: Segregated location for expired, damaged, recalled, or returned goods. Stock in this store is strictly marked non-sellable (`sellable: false`) and is never picked for dispensing.

### Stock Invariant & FEFO Picking
- **Zero Negative Stock Invariant**: Inventory may never drop below zero for any `(hospital_id, store_id, item_id, batch_no)`. This is strictly enforced in PostgreSQL transactions using `SELECT ... FOR UPDATE` row-level locks on `stock_movements`.
- **FEFO (First-Expiry-First-Out)**: Automatically picks batches with the earliest valid expiry date (`expiry_date > CURRENT_DATE`). Batches with expiry within 30 days prompt near-expiry warnings; expired batches are locked from dispensing.

---

## 3. Stock Entry & Procurement (GRN)

```
[Purchase Order] ──► [Goods Receipt (GRN)] ──► [Expiry & Shelf-Life Check] ──► [Post to Inventory]
                                                                                      │
                                                                          ┌───────────┴───────────┐
                                                                          ▼                       ▼
                                                                  [Stock Movements]       [Barcode Labels]
```

1. **Purchase Requests & Orders**: Created manually or automatically via cron when stock dips below `reorder_level`.
2. **Goods Receipt Note (GRN)**:
   - Line items capture `item_id`, `batch_no`, `mfg_date`, `expiry_date`, `qty`, `free_qty`, `purchase_rate`, `mrp`, `hsn`, and `gst_percent`.
   - **Shelf-Life Validation**: Rejects batches whose remaining shelf life is below hospital setting `min_shelf_life_days` (default 90 days).
   - **Posting**: Generates `grn_in` stock movements with `purchase_rate`, `mrp`, and batch metadata, updating live inventory.
   - **Barcode Label Generation**: Generates printable Code128 barcode stickers (item barcode / batch barcode / expiry / MRP).

---

## 4. OPD Prescription Dispensing & Billing

The counter workflow is streamlined into a two-step API interaction:

```
[Doctor Prescription] ──► 1. Preview Prescription ──► 2. Atomic Bill & Pay ──► [Receipt PDF]
                                (FEFO Batches + Taxes)     (Stock Out + Bill + Pay)
```

### Step 1: Preview Prescription (`GET /prescriptions/:orderId/preview` or `POST /billing/preview`)
- Loads prescription details, active patient allergies, and live stock.
- Automatically allocates batches using FEFO picking.
- If primary drug is out of stock, suggests approved generic substitutes (`item.attributes.substitutes`).
- Computes pricing:
  - Reverse GST extraction from MRP (since `mrp_inclusive_gst = true`):
    $$\text{Taxable} = \frac{\text{MRP} \times \text{Qty}}{1 + \frac{\text{GST}\%}{100}}$$
    $$\text{Total GST} = (\text{MRP} \times \text{Qty}) - \text{Taxable}$$
    $$\text{CGST} = \frac{\text{Total GST}}{2}, \quad \text{SGST} = \frac{\text{Total GST}}{2}$$
  - Applies line/bill discounts and coupons (`redeemCoupon`).
  - Round-off applied based on hospital setting (`nearest_1` or `none`).

### Step 2: Atomic Bill & Pay (`POST /billing/sell`)
Inside a single isolated database transaction:
1. Locks selected batch stock rows using `SELECT ... FOR UPDATE` and validates sufficient balance.
2. Creates `dispensations` record (`kind: 'opd_rx'`, `status: 'completed'`).
3. Creates `bills` record (`bill_type: 'pharmacy_rx'`, `status: 'paid'`).
4. Creates `payments` record (`payment_method`: cash, card, UPI, credit).
5. Creates `cash_ledger_entries` linking payment to the counter's open cash drawer.
6. Writes `stock_movements` (`movement_type: 'sale_out'`).
7. Updates prescription order `pharmacy_status = 'dispensed'`.
8. Returns receipt data and printable A4/thermal receipt PDF.

### Same-Shift Cancellation (`POST /billing/:billId/cancel`)
Allows counter staff to cancel an accidental bill within the same open shift:
- Reverses `payments` with negative entries in the counter cash drawer.
- Creates `return_in` stock movements restoring batch inventory.
- Sets bill status to `'cancelled'` and dispensation status to `'cancelled'`.

---

## 5. Walk-In & OTC Sales

- **Outside Prescriptions (`pharmacy_walkin`)**: Customer is unregistered (`patient_id: null`); captures customer name, mobile, age, prescriber name, prescriber council registration number, clinic, and prescription photo upload.
- **Over-The-Counter Sales (`otc`)**: Fast sale for approved items (`item.attributes.otc_allowed = true`). Can be operated by non-pharmacist counter staff if hospital setting `otc_by_non_pharmacist = true`.

---

## 6. IPD Ward Medication Supply

Inpatient medication supply flows through verification and ward issue, charging directly to the patient's running inpatient bill:

```
[Doctor Ward Order] ──► [Ward Verification] ──► [Supply to Ward] ──► [Running Bill Charge]
                             │                          │                   (No Counter Payment)
                             ▼                          ▼
                      [Doctor Query]             [FEFO Stock Out]
```

1. **Queue Inspection (`GET /ward/queue`)**: Ward orders grouped by Nursing Ward and Bed Number. Displays clinical warning strip (patient allergies, weight, renal impairment flag).
2. **Order Verification (`POST /ward/verify`)**: Pharmacist verifies dosage, frequency, and potential drug-drug interactions. Queries can be posted directly back to the doctor (`pharmacy_status = 'queried'`).
3. **Ward Supply (`POST /ward/supply`)**:
   - Supplies medication for the configured coverage period (e.g. 24 or 72 hours).
   - Deducts stock from pharmacy store (`movement_type: 'ipd_issue_out'`).
   - Posts charges directly to the patient's active encounter running bill (`source_type: 'pharmacy'`, status `'unbilled'`). **No bill or payment is created at the pharmacy counter.**
   - Updates medication order `supplied_until` timestamp.
4. **STAT / Emergency Orders**: Flagged with high-priority visual indicator; bypasses batch queue for immediate bedside fulfillment.
5. **Ward Floor Stock Indents (`POST /ward/indents/:docId/dispense`)**: Replenishes nursing station crash carts and floor stock via stock transfer documents.
6. **Discharge Take-Home Medications (`POST /ward/discharge-meds`)**:
   - Dispenses discharge medications based on hospital setting `discharge_meds_billing`:
     - `'ipd_final_bill'`: Posts charges to patient's running bill to be settled at main discharge desk.
     - `'pay_at_pharmacy'`: Generates counter pharmacy bill paid directly at the dispensary before discharge clearance.

---

## 7. Returns & Refunds

```
OPD Return ──► Inspect Stock ──► Restock (Active Store) OR Quarantine (Damaged) ──► Cash Drawer Refund + Credit Note
IPD Return ──► Accept Return ──► Restock Store ──► Post Negative Charge ('pharmacy_return') ──► Discharge Milestone
```

- **OPD Counter Returns (`POST /returns/opd`)**:
  - Validates return against original bill within `return_policy_days` (default 15 days).
  - Undamaged items restocked to active store (`movement_type: 'return_in'`); damaged items moved to quarantine store.
  - Cash refund deducted from current counter cash drawer; generates printable Credit Note PDF.
- **IPD Ward Returns (`POST /returns/ipd`)**:
  - Restocks unused medication from ward to pharmacy store.
  - Posts negative charge to inpatient account (`source_type: 'pharmacy_return'`, negative `gross` and `net`).
  - Marks discharge milestone `encounter.discharge.milestones.pharmacy_returns_done = true`.

---

## 8. Counter Cash Drawer Ledgers

- Counter locations have `attributes.counter_kind = 'pharmacy'` and `attributes.store_id`.
- **Open Shift (`POST /ledger/open`)**: Records opening cash float and shift number.
- **Shift Transactions**: Every cash sale and OPD cash refund automatically appends an entry to `cash_ledger_entries`.
- **Close Shift (`POST /ledger/close`)**: Pharmacist inputs physical cash denomination count (₹2000, ₹500, ₹200, ₹100, ₹50, ₹20, ₹10, coins). The system compares physical cash with expected ledger cash. Any discrepancy is recorded; discrepancies exceeding configured threshold require Incharge approval.

---

## 9. Controlled Drugs & Registers (Schedule X & Narcotics)

- **Pharmacy Register (`GET /controlled/register`)**: Reuses `controlled_drug_register` table with `register_scope = 'pharmacy'` and `ward_id = store_id`.
- **Mandatory Second-Person Witness Verification (`POST /controlled/issue`)**:
  - Dispensing or discarding controlled drugs requires a witness user token generated via `/auth/confirm`.
  - Verified using `verifyWitnessToken(token, hospitalId, currentUserId)`.
- **Incharge Discrepancy Reconciliation (`POST /controlled/reconcile`)**: Resolves count differences with mandatory reason and corrective action log.
- **Statutory PDF Export (`GET /controlled/export`)**: Produces official Drugs & Cosmetics Act inspection-ready register PDF.

---

## 10. Statutory Registers (Schedule H1 & Schedule X)

- Backed by real-time view `h1_x_register_view` auto-populated from completed dispensations.
- Captures: Date, Dispensation No, Patient Name & Address, Doctor Name & Council Reg No, Drug Name, Quantity, Batch No, and Manufacturer.
- Endpoints:
  - `GET /registers/h1`: Schedule H1 register view.
  - `GET /registers/x`: Schedule X register view.
  - `GET /registers/export?schedule=H1|X`: Generates statutory PDF export formatted to national regulatory standards.

---

## 11. Drug Batch Recalls & Quarantine

```
[Recall Notice] ──► 1. Lock Batch & Transfer to Quarantine ──► 2. Patient & Prescriber Tracing ──► 3. Closure Dossier
```

1. **Initiate Recall (`POST /recalls`)**:
   - Immediately locks batch across all hospital stores.
   - Generates `quarantine_out` and `quarantine_in` movements transferring remaining stock to the quarantine store.
   - Automatically traces all patients and doctors who received or prescribed the batch from `dispensations`.
   - Sends emergency alerts (`alertType: 'drug_recall'`) to all prescribing doctors.
2. **Recall Dossier (`GET /recalls/:id/dossier`)**: Generates comprehensive PDF audit dossier containing batch history, stock quarantined, patients treated, and doctor acknowledgments.
3. **Close Recall (`POST /recalls/:id/close`)**: Records supplier return or bio-waste destruction certificate.

---

## 12. Shift Handover Workflow

- **Create Handover (`POST /handover`)**: Outgoing pharmacist logs physical cash drawer counts, controlled drug physical counts, pending OPD prescriptions count, and handover notes. Generates alert for incoming pharmacist.
- **Acknowledge Handover (`POST /handover/acknowledge`)**: Incoming pharmacist verifies counts, notes any discrepancies, and formally accepts shift responsibility.

---

## 13. Operational & Statutory Reports (15 Reports)

Available via `GET /reports?reportType=...&format=json|csv|pdf`:
1. `daily_sales`: Daily revenue breakdown by payment mode and bill type.
2. `item_sales`: Quantities and sales revenue grouped by item.
3. `batch_sales`: Outflow and revenue grouped by batch.
4. `gst_breakdown`: Taxable value, CGST, SGST, and round-off audit.
5. `expiry`: Expired batches and batches expiring in 30/60/90 days.
6. `fast_slow_moving`: Consumption-velocity ranking over selected period.
7. `stock_valuation`: FIFO/FEFO purchase valuation vs. retail MRP valuation.
8. `stock_ledger`: Complete audit trail of stock movements per item/store.
9. `purchase_register`: Posted GRNs with invoice numbers and tax breakdowns.
10. `supplier_summary`: Consolidated purchase spend grouped by supplier.
11. `controlled_consumption`: Opening, receipts, issues, wastage, and closing for narcotics.
12. `ward_consumption`: Medication charges broken down by ward.
13. `reorder_level`: Inventory items below reorder thresholds.
14. `returns_refunds`: Adjustments for patient refunds and supplier returns.
15. `prescribing_audit`: Prescribing frequency and generic vs. branded patterns by physician.

---

## 14. Automated Background Scheduler

Runs via `node-cron` with timezone `Asia/Kolkata` in `src/jobs/hospital/index.ts`:
- **Daily Expiry & Quarantine (`5 0 * * *` - 00:05 IST)**: Scans active stores for batches past expiry and automatically moves stock into quarantine; flags alerts for batches expiring within 30 days.
- **Reorder Level Monitor (`0 6 * * *` - 06:00 IST)**: Evaluates current stock against reorder thresholds and automatically drafts daily purchase requests.
- **Standing Recalls Monitor (`0 */4 * * *` - Every 4 hours)**: Alerts Incharge for recalls open > 24 hours.
- **Handover Timeout Monitor (`*/15 * * * *` - Every 15 minutes)**: Escalates unacknowledged shift handovers pending > 2 hours.

---

## 15. Doctor Portal Shared Live Stock

- Prescribing doctors query real-time medication availability via `GET /api/v1/hospital/pharmacy/stock/live?drugCode=...&composition=...`.
- Returns availability indicator (`in_stock`, `low_stock`, `out_of_stock`) and approved substitutes.
- Strictly hides internal cost prices, purchase rates, and batch numbers from clinical screens.
