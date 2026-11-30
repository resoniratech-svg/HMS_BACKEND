# Assumptions & Operational Decisions: Accounts Portal Backend

This document records the foundational assumptions, statutory compliance rules, configuration mappings, and operational decisions for the **Accounts Portal Backend (REST API)** in accordance with **PART A**, **PART B**, **PART C**, and **PART T1 - T8** of the specification.

---

## 1. Statutory Roles, Sub-Roles & Governance

1. **Role Identification & Sub-Roles (PART B, PART T2):**
   * Primary Role Code: `accounts`.
   * Standard Sub-Roles supported:
     * `cashier`: Main cash counter operations, receiving cash handovers from reception and pharmacy counters, petty cash vouchers, bank cash deposits, daily cash drawer balance, and day close.
     * `billing_executive`: Verifying reception and pharmacy bills, discrepancy flagging, IPD deposit monitoring, low-deposit alerts, patient refund reviews, credit discharge decisions within limit, patient dues tracking, and cheque clearance.
     * `insurance_desk`: Insurance (TPA) payer cases (policy verification, pre-auth, queries, approvals, enhancements, final approvals, claim packs, settlements, short settlements, rejections, appeals, and reimbursement document sets).
     * `aarogyasri_desk`: Government health scheme cases (Aarogyasri, PM-JAY, etc.): beneficiary eligibility, package mapping, cashless treatment invariants (zero patient collection for package items), discharge documentation, and scheme claims.
     * `finance_manager`: Corporate credit management, corporate invoicing, unified receivables, accounts payable and disbursements (`payments_out` for suppliers, payroll, doctor payouts, commissions, partners, statutory), bank reconciliation, GST & TDS registers, chart of accounts mapping, month close execution, and all reporting.
2. **Operational Boundaries (What Accounts CANNOT Do - PART B, Rule C1, G1):**
   * Accounts staff **never** create patient bills or post patient clinical charges (reception, nursing, pharmacy, and diagnostic portals post charges).
   * Accounts staff **never** change hospital tariffs or price lists directly (managed strictly by Hospital Admin).
   * Accounts staff **never** alter patient bills directly; all billing corrections route back to the originating counter through verification flags, requiring cancellation or refund approvals.
   * Accounts staff access clinical records (diagnoses, procedure notes, discharge summaries, investigation reports) strictly within the read-only scope of active payer cases (`payer_cases`). No other clinical access is permitted.
   * **No Self-Approvals:** A user can never approve their own approval request (service check + database constraint).

---

## 2. Tax Rates, GST & TDS Statutory Rules

1. **Goods & Services Tax (GST) Architecture:**
   * Health care services provided by clinical establishments or medical practitioners are generally exempt from GST under Notification No. 12/2017-Central Tax (Rate).
   * Outward Supplies:
     * *Pharmacy Medicines & Consumables:* Taxable at standard GST slabs (5%, 12%, 18%, 28%). Rates are captured directly from inventory item master and batch records.
     * *Cosmetic / Elective Non-Health Procedures:* Taxable per hospital mapping.
     * *Exempt Healthcare:* Standard consultations, surgeries, room charges within exempt limits.
   * Inward Supplies & Input Tax Credit (ITC):
     * GST paid on supplier purchases (GRN invoices) recorded for inward GST register.
   * Tax Base Computation (Decimal Arithmetic):
     $$\text{taxable} = \text{round}\left(\frac{\text{gross}}{1 + \frac{\text{gst}\%}{100}}, 2\right)$$
     $$\text{cgst} = \text{round}\left(\frac{\text{gross} - \text{taxable}}{2}, 2\right), \quad \text{sgst} = \text{gross} - \text{taxable} - \text{cgst}$$
2. **Tax Deducted at Source (TDS) Architecture:**
   * **TDS Deducted (Disbursements - `payments_out`):**
     * Section 194J (Professional / Technical Fees - Doctor Payouts): 10% (or 2% for technical/call centre services; 20% if payee has no valid PAN).
     * Section 194C (Contractor Payments - Laundry, Security, Facility): 1% (Individual/HUF) or 2% (Company/Firm).
     * Section 194H (Commission / Brokerage - Referral Partners): 5% (or 2% under amended statutory provisions).
     * Section 194I (Rent for Hospital Buildings / Equipment): 10% (Land/Building) or 2% (Plant/Machinery).
     * Section 192 (Salaries): Computed via payroll deductions.
   * **TDS Suffered (Receivables - `payer_receipt`):**
     * Institutional payers (insurance companies, TPAs, corporate clients) deduct TDS (typically under Section 194J at 10% or 2%) when settling hospital claims.
     * Claim settlement records gross approved amount, TDS amount suffered, and net amount credited to hospital bank account, ensuring complete trail for Form 26AS matching.

---

## 3. Chart of Accounts & Tally / ERP Export Format

1. **Standard Account Head Mapping:**
   * Hospital Admin / Finance Manager configures mapping between hospital revenue/expense streams and General Ledger (GL) account heads in `hospital_settings.accounts.account_heads_mapping`:
     * Revenue Heads: `OPD_CONSULTATION_INCOME`, `IPD_ROOM_RENT_INCOME`, `PHARMACY_SALES`, `LABORATORY_INCOME`, `RADIOLOGY_INCOME`, `SURGERY_INCOME`, `EMERGENCY_INCOME`.
     * Receivables Heads: `INSURANCE_RECEIVABLES`, `SCHEME_RECEIVABLES`, `CORPORATE_RECEIVABLES`, `PATIENT_DUES`.
     * Payables Heads: `SUNDRY_CREDITORS_SUPPLIERS`, `DOCTOR_FEES_PAYABLE`, `REFERRAL_COMMISSION_PAYABLE`, `SALARY_PAYABLE`, `TDS_PAYABLE_194J`, `TDS_PAYABLE_194C`, `TDS_PAYABLE_194H`, `GST_OUTPUT_CGST`, `GST_OUTPUT_SGST`.
     * Cash & Bank Heads: `MAIN_CASH_SAFE`, `HDFC_BANK_CURRENT`, `SBI_BANK_CURRENT`, `CARD_SETTLEMENT_CLEARING`, `UPI_SETTLEMENT_CLEARING`.
2. **Export Formats:**
   * **CSV Format:** Standard flat files for Day Book, Cash Book, Bank Book, Sales Register, and Purchase Register.
   * **Tally XML Format:** Standard Tally XML wrapper (`<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">...`) generating standard XML vouchers:
     * `<VOUCHER VCHTYPE="Receipt" ACTION="Create">`: Counter cash handovers, patient receipts, payer settlement transfers.
     * `<VOUCHER VCHTYPE="Payment" ACTION="Create">`: Supplier payments, doctor payouts, salary disbursements, petty cash vouchers.
     * `<VOUCHER VCHTYPE="Sales" ACTION="Create">`: Outpatient pharmacy bills, inpatient final bills, corporate invoices.
     * `<VOUCHER VCHTYPE="Journal" ACTION="Create">`: Month-end accruals, write-offs, TDS deductions.

---

## 4. Cash Limits & Statutory Compliance

1. **Statutory Cash Transaction Limits:**
   * Section 269ST Compliance: No individual receipt in cash can equal or exceed ₹2,00,000 from a single person in a single day or in respect of a single transaction/bill.
   * Section 40A(3) Compliance: Cash disbursements (`payments_out`) for business expenditures cannot exceed ₹10,000 per person per day (or as configured in `hospital_settings.accounts.cash_payment_limit`).
   * Cash transactions above limits are blocked with HTTP 409 `CASH_LIMIT`.

---

## 5. Payer-Split Rules & Cashless Invariants (PART T5, Rule C3, G5)

1. **Deterministic Payer-Split Algorithm:**
   * Executed by `payerSplit.service.ts` whenever pre-auth or final approval is entered, or when reception prepares final bill:
     1. *Non-payable check:* Any charge whose service code is in the payer's non-payable list or marked `non_payable = true` $\rightarrow$ `patient_share = net`, `payer_share = 0`.
     2. *Room-rent proportionate deductions & explicit approval deductions:* Added directly to `patient_share`.
     3. *Co-pay percentage:* Applied on eligible balance $\rightarrow$ added to `patient_share`.
     4. *Approval Cap:* Remaining eligible amount capped at `approved_current` (or `approved_final`) $\rightarrow$ `payer_share`. Any surplus beyond the approval limit is allocated to `patient_share`.
     5. *Aarogyasri / Government Scheme Invariant (Rule G5):* Package items are 100% covered by scheme. `patient_share = 0` is strictly enforced, and collection from patient is blocked at reception. Non-package items require explicit scheme authorization or are flagged.
2. **Idempotency:** Recalculating the payer split replaces previous share allocations deterministically using decimal precision.
