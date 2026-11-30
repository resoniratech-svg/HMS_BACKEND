# One-Click Accounts & Finance Testing Reference (HMS)

> **Direct Base URL:** `http://localhost:3000`
> **Token:** Include header `Authorization: Bearer <your_token>` (or run 0.1 first)

---

## 0. Authentication

### 0.1: Login as Accounts User

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/auth/login
```

**JSON Body:**
```json
{
  "emailOrMobile": "accounts.executive@hospital.local",
  "password": "Password123!"
}
```

---

## 1. Executive KPI Dashboard

### 1.1: Get Accounts Dashboard Workload Summary

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/dashboard/summary
```

---

### 1.2: Get Accounts Dashboard Summary (Alternative Route)

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/dashboard
```

---

## 2. Billing Audit & Verification

### 2.1: List Bills for Audit Queue

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills?verification=pending&limit=20
```

---

### 2.2: Get Single Bill Detail for Audit Inspection

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills/ae995757-66f2-43cd-ba19-2448a0ee139c
```

---

### 2.3: Verify Single Bill

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills/ae995757-66f2-43cd-ba19-2448a0ee139c/verify
```

**JSON Body:**
```json
{}
```

---

### 2.4: Batch Verify Multiple Bills

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills/verify-batch
```

**JSON Body:**
```json
{
  "ids": [
    "ae995757-66f2-43cd-ba19-2448a0ee139c",
    "121018c4-206b-454b-a7e8-0b1256cf120e"
  ]
}
```

---

### 2.5: Flag Bill with Discrepancy

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills/ae995757-66f2-43cd-ba19-2448a0ee139c/flag
```

**JSON Body:**
```json
{
  "reason": "Rate discrepancy: OT consumables tariff charged higher than scheduled rate"
}
```

---

### 2.6: Resolve Bill Flag

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills/ae995757-66f2-43cd-ba19-2448a0ee139c/resolve-flag
```

**JSON Body:**
```json
{
  "note": "Verified with pharmacy in-charge, rate adjusted per NABH scheduled tier"
}
```

---

### 2.7: Get Automated Bill Audit Checks & Discrepancy Matrix

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bills/checks?date=2026-11-13
```

---

## 3. Main Safe & Cash Management

### 3.1: Get Current Day Main Safe Ledger Status

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger
```

---

### 3.2: Open Main Safe Day Ledger with Opening Float

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/open
```

**JSON Body:**
```json
{
  "openingCounted": 50000,
  "openingDenoms": {
    "100": 20,
    "200": 40,
    "500": 80
  },
  "date": "2026-11-20"
}
```

---

### 3.3: View Pending Counter Shift Handovers

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handovers/pending
```

---

### 3.4: Accept & Receive Counter Cash Handover into Safe

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handovers/47d019f7-fcb9-4e4e-93a1-4f2f22968e73/receive
```

**JSON Body:**
```json
{
  "counted": 2000,
  "denominations": {
    "500": 4
  },
  "differenceReason": "Exact match"
}
```

---

### 3.5: Disburse Petty Cash from Main Safe

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/6ea44fb0-8796-41ed-a2b0-a2dcfe41a7fb/petty-cash
```

**JSON Body:**
```json
{
  "amount": 750,
  "category": "Hospital Admin Expenses",
  "paidTo": "Rajesh Tea & Snacks Canteen",
  "reason": "Refreshments for Clinical Audit Executive Committee meeting"
}
```

---

### 3.6: Dispatch Float Cash to Counter

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/6ea44fb0-8796-41ed-a2b0-a2dcfe41a7fb/float
```

**JSON Body:**
```json
{
  "counterId": "be1e5f46-319d-443b-931d-52ecee6f7bbf",
  "amount": 3000,
  "notes": "Morning shift opening float for OPD billing counter"
}
```

---

### 3.7: Record Other Miscellaneous Safe Receipt

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/6ea44fb0-8796-41ed-a2b0-a2dcfe41a7fb/other-receipt
```

**JSON Body:**
```json
{
  "category": "Scrap & Waste Disposal",
  "amount": 1500,
  "receivedFrom": "M/s Green Bio Recycling Corp",
  "reason": "Payment received for recycled discarded cardboard packaging cartons"
}
```

---

### 3.8: Execute Physical Cash Deposit to Bank Account

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/6ea44fb0-8796-41ed-a2b0-a2dcfe41a7fb/bank-deposit
```

**JSON Body:**
```json
{
  "bankAccountCode": "HDFC-CURRENT-01",
  "amount": 40000,
  "slipNo": "DEP-SLIP-88941"
}
```

---

### 3.9: Close Main Safe Ledger at Day End

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/6ea44fb0-8796-41ed-a2b0-a2dcfe41a7fb/close
```

**JSON Body:**
```json
{
  "counted": 10750,
  "denominations": {
    "50": 1,
    "100": 1,
    "200": 3,
    "500": 20
  },
  "closingNotes": "All physical cash locked in vault safe at day end"
}
```

---

### 3.10: Download Printable Main Safe Ledger PDF

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/main-ledger/6ea44fb0-8796-41ed-a2b0-a2dcfe41a7fb/print
```

---

## 4. Deposits, Patient Dues & Cheques

### 4.1: List Held & Unrefunded Patient IPD Deposits

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/deposits?status=held
```

---

### 4.2: List Patients with Depleted / Low Deposit Balance

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/deposits/low?threshold=5000
```

---

### 4.3: List Pending Deposit Refund Requests

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/refund-requests?status=all
```

---

### 4.4: Decide Deposit Refund Request (Approve for Bank Payout)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/refund-requests/77bb2211-1234-4567-89ab-cdef01234567/decide
```

**JSON Body:**
```json
{
  "decision": "approve",
  "payoutMode": "bank_transfer",
  "bankAccountCode": "HDFC-CURRENT-01",
  "comment": "Verified zero hospital dues; approved for NEFT bank payout"
}
```

---

### 4.5: Record Electronic Bank NEFT Payout with UTR

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/refunds/5798baf3-9e1f-4770-896c-180ba0ca9c6f/bank-paid
```

**JSON Body:**
```json
{
  "bankAccountCode": "HDFC-CURRENT-01",
  "utrNumber": "HDFCR2610938472",
  "paidDate": "2026-11-13",
  "remarks": "NEFT credit to patient bank account confirmed"
}
```

---

### 4.6: List Emergency Credit Discharge Requests

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/credit-requests?status=all
```

---

### 4.7: Authorize Patient Credit Discharge with Limit

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/credit-requests/49886508-e56b-4467-8330-fc7305f7082d/decide
```

**JSON Body:**
```json
{
  "decision": "approve",
  "approvedCreditLimit": 15000,
  "comment": "Undertaking signed; authorized credit discharge with 14-day settlement grace"
}
```

---

### 4.8: List Patient Outstanding Dues by Ageing Bucket

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/dues?ageing=all
```

---

### 4.9: Send Due Payment Reminder (SMS / WhatsApp)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/dues/121018c4-206b-454b-a7e8-0b1256cf120e/reminder
```

**JSON Body:**
```json
{
  "channel": "both",
  "customMessage": "Dear Patient, a pending hospital due of Rs. 3,500 remains outstanding. Kindly settle via the enclosed payment link."
}
```

---

### 4.10: Generate Secure Digital Payment Link

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/dues/121018c4-206b-454b-a7e8-0b1256cf120e/link
```

**JSON Body:**
```json
{
  "expiresInDays": 7
}
```

---

### 4.11: Initiate Bad Debt Write-Off Approval Request

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/dues/121018c4-206b-454b-a7e8-0b1256cf120e/write-off-request
```

**JSON Body:**
```json
{
  "reason": "Exhausted 3 legal reminder notices, patient deceased with no estate assets",
  "notes": "Requesting medical superintendent review for compassionate bad debt write-off"
}
```

---

### 4.12: List Received Cheques Awaiting Clearance

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/cheques?status=all
```

---

### 4.13: Deposit Cheque to Hospital Bank Account

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/cheques/99aa88bb-1234-4567-89ab-cdef01234567/deposit
```

**JSON Body:**
```json
{
  "bankAccountCode": "HDFC-CURRENT-01",
  "depositDate": "2026-11-13"
}
```

---

### 4.14: Mark Deposited Cheque as Cleared

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/cheques/88bb77cc-1234-4567-89ab-cdef01234567/clear
```

**JSON Body:**
```json
{
  "clearanceDate": "2026-11-13"
}
```

---

### 4.15: Record Cheque Bounce & Reopen Bill Dues

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/cheques/88bb77cc-1234-4567-89ab-cdef01234567/bounce
```

**JSON Body:**
```json
{
  "bounceReason": "Funds Insufficient",
  "bounceCharges": 350,
  "notes": "Cheque returned dishonoured; Rs. 350 bank penalty added to bill balance"
}
```

---

## 5. Insurance (TPA) Cashless Desk

### 5.1: Create TPA Cashless Insurance Case

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/insurance
```

**JSON Body:**
```json
{
  "encounterId": "fc2d1556-3ef4-4505-af9f-b046732ce041",
  "patientId": "a5d7b779-438b-4954-aaf9-ad4c46a21085",
  "payerPartyId": "50507546-1a2a-4e0b-8872-7ac0961cf22c",
  "tpaPartyId": "50507546-1a2a-4e0b-8872-7ac0961cf22c",
  "policy": {
    "policyNo": "POL-STAR-992014",
    "memberId": "MEM-STAR-09812",
    "cardId": "TPA-992014-01",
    "sumInsured": 500000,
    "roomRentCap": 5000,
    "coPayPercent": 10,
    "proportionateDeduction": false,
    "exclusions": []
  },
  "estimateAmount": 85000
}
```

---

### 5.2: Run Automated TPA Eligibility Check

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/eligibility
```

**JSON Body:**
```json
{
  "eligibility": "eligible",
  "sumInsuredAvailable": 500000,
  "notes": "Verified active cashless policy under network hospital agreement"
}
```

---

### 5.3: Submit Initial Pre-Authorization Request

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/preauth-request
```

**JSON Body:**
```json
{
  "requestedAmount": 50000,
  "provisionalDiagnosis": "Acute Appendicitis with Localized Peritonitis",
  "plannedProcedure": "Laparoscopic Appendectomy",
  "roomCategory": "Single Deluxe AC Room",
  "documents": [
    "https://storage.hms.local/docs/usg_appendix_report.pdf"
  ]
}
```

---

### 5.4: Record TPA Initial Pre-Auth Sanction Decision

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/preauth-decision
```

**JSON Body:**
```json
{
  "decision": "approved",
  "approvedAmount": 40000,
  "authorizationNo": "AUTH-STAR-2026-90412",
  "conditions": "Subject to final histopathology report submission at discharge"
}
```

---

### 5.5: Submit Enhancement Request during Inpatient Stay

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/enhancement-request
```

**JSON Body:**
```json
{
  "requestedAmount": 25000,
  "additionalReason": "Extended ICU observation required due to post-operative fever spike",
  "justification": "High dependency care extended by 24 hours per intensivist consultation",
  "currentChargesTotal": 65000
}
```

---

### 5.6: Record TPA Enhancement Sanction Decision

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/enhancement-decision
```

**JSON Body:**
```json
{
  "decision": "approved",
  "approvedCurrent": 55000,
  "authorizationNo": "ENH-STAR-2026-003"
}
```

---

### 5.7: Log Inbound TPA Medical Query

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/query
```

**JSON Body:**
```json
{
  "queryText": "Provide pre-operative ultrasound scan plates and OT surgeon notes",
  "targetRole": "doctor",
  "deadline": "2026-11-14T18:00:00.000Z"
}
```

---

### 5.8: Send Doctor Response to TPA Query

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/query-response
```

**JSON Body:**
```json
{
  "responseText": "Pre-op USG films and signed OT surgeon notes attached herewith",
  "supportingDocuments": [
    "https://storage.hms.local/docs/signed_ot_notes.pdf"
  ]
}
```

---

### 5.9: Submit Final Discharge Approval from TPA

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/discharge-approval
```

**JSON Body:**
```json
{
  "approvedFinal": 68000,
  "finalAuthLetterNo": "AUTH-FINAL-88319",
  "coPayAmount": 5000,
  "deductions": [
    {
      "reason": "Non-medical consumables",
      "amount": 2000
    }
  ]
}
```

---

### 5.10: Download Unified Claim Pack PDF

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/claim-pack
```

---

### 5.11: Dispatch Physical Claim File to TPA Office

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/dispatch
```

**JSON Body:**
```json
{
  "mode": "courier",
  "courierName": "Blue Dart Express",
  "consignmentNo": "BD-982103984",
  "dispatchDate": "2026-11-13",
  "claimAmount": 68000
}
```

---

### 5.12: Record Final Insurance Settlement & TDS Credit

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/b66f8f77-c154-41e3-a315-d6c509501f7c/settlement
```

**JSON Body:**
```json
{
  "claimedAmount": 68000,
  "settledAmount": 61200,
  "tdsDeducted": 6800,
  "deductions": [],
  "paymentRef": "HDFCR2610938472",
  "settlementDate": "2026-11-13",
  "bankAccountCode": "HDFC-CURRENT-01",
  "notes": "Final settlement with 10% TDS Sec 194J credit"
}
```

---

## 6. Government Schemes Desk (Aarogyasri / PM-JAY)

### 6.1: Create Government Scheme Beneficiary Case

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme
```

**JSON Body:**
```json
{
  "encounterId": "b15aa336-620e-415a-93b7-4fc3b362605a",
  "patientId": "a5d7b779-438b-4954-aaf9-ad4c46a21085",
  "payerPartyId": "f2fe7bac-0a2e-4601-9802-dfad435b7033",
  "schemeDetails": {
    "schemeName": "Dr. YSR Aarogyasri",
    "cardNo": "WAP092817462",
    "beneficiaryId": "URN-AP-2026-9921",
    "familyHeadName": "Venkateswarlu Rao",
    "villageOrWard": "Ward 12, Guntur",
    "district": "Guntur",
    "state": "Andhra Pradesh",
    "biometricVerified": true
  },
  "package": {
    "code": "S12.4.1",
    "name": "Laparoscopic Cholecystectomy with Cholangiography",
    "amount": 35000,
    "specialty": "General Surgery",
    "preOpChecklist": [
      "Ultrasound Abdomen",
      "LFT",
      "CBC",
      "Informed Consent"
    ]
  },
  "estimateAmount": 35000
}
```

---

### 6.2: Submit Aarogyasri Biometric Pre-Authorization Request

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/preauth
```

**JSON Body:**
```json
{
  "clinicalSummary": "Patient presented with acute biliary colic and gallstones",
  "provisionalDiagnosis": "Calculus of gallbladder with acute cholecystitis",
  "procedurePlanned": "Laparoscopic Cholecystectomy",
  "biometricToken": "BIO-AADHAAR-TOKEN-994821",
  "preOpPhotos": [
    "https://storage.hms.local/scheme/pre_op_clinical.jpg"
  ],
  "diagnosticReports": [
    "https://storage.hms.local/scheme/usg_abdomen.pdf"
  ],
  "estimatedStayDays": 3
}
```

---

### 6.2b: Record Scheme Pre-Authorization Approval Decision

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/preauth-decision
```

**JSON Body:**
```json
{
  "decision": "approved",
  "sanctionNo": "SANCTION-AP-9921",
  "approvedAmount": 35000,
  "validUntil": "2026-12-31",
  "remarks": "Aarogyasri Trust approval granted for surgical package S12.4.1"
}
```

---

### 6.3: Upload Scheme Post-Op Photos & OT Clinical Notes

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/clinical-docs
```

**JSON Body:**
```json
{
  "documentType": "post_op_photo",
  "url": "https://storage.hms.local/scheme/post_op_wound_photo.jpg",
  "description": "Post-operative laparoscopic surgical site photo with patient bedside view"
}
```

---

### 6.4: Submit Scheme Discharge Biometric Approval

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/discharge-approval
```

**JSON Body:**
```json
{
  "approvedFinal": 35000,
  "dischargeSanctionNo": "SAN-YSR-2026-8812",
  "biometricToken": "BIO-DISCHARGE-TOKEN-7712",
  "postOpPhotos": [
    "https://storage.hms.local/scheme/post_op_wound_photo.jpg"
  ],
  "dischargeDate": "2026-11-13"
}
```

---

### 6.5: Record State Treasury Settlement & Bank UTR

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/settlement
```

**JSON Body:**
```json
{
  "settledAmount": 35000,
  "settlementDate": "2026-11-13",
  "utrNumber": "APTREASURY2611940182",
  "tdsAmount": 0,
  "disallowedAmount": 0,
  "disallowedReasons": []
}
```

---

### 6.6: Schedule Mandatory Free Scheme Follow-up Consultation

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/followups
```

**JSON Body:**
```json
{
  "followupSequence": 1,
  "scheduledDate": "2026-11-20",
  "packageService": "Post-operative scheme consultation & package medicine",
  "status": "scheduled",
  "notes": "Day-7 post-discharge wound inspection and suture removal"
}
```

---

## 7. Corporate Credit Desk

### 7.1: Create Corporate Credit Patient Encounter Case

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/cases
```

**JSON Body:**
```json
{
  "encounterId": "88133b61-3542-47e3-aa7a-31d9bfbe27ca",
  "patientId": "a5d7b779-438b-4954-aaf9-ad4c46a21085",
  "payerPartyId": "2ee4d7b2-4dd1-4be6-8626-146330b54c84",
  "corporateDetails": {
    "companyName": "Tata Consultancy Services",
    "employeeId": "TCS-902814",
    "employeeName": "Rajesh Varma",
    "relation": "self",
    "department": "Engineering",
    "designation": "Lead Architect",
    "creditLimit": 150000,
    "authorizationLetterNo": "TCS-AUTH-2026/092",
    "authorizationDate": "2026-11-10",
    "validUntil": "2026-11-30"
  },
  "estimateAmount": 45000
}
```

---

### 7.2: List Unbilled Bills for Corporate Client

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/companies/2ee4d7b2-4dd1-4be6-8626-146330b54c84/unbilled-bills
```

---

### 7.3: Generate Consolidated Monthly Corporate Invoice

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/invoices
```

**JSON Body:**
```json
{
  "payerPartyId": "2ee4d7b2-4dd1-4be6-8626-146330b54c84",
  "periodFrom": "2026-10-01",
  "periodTo": "2026-10-31",
  "billIds": [
    "cc60f506-7e11-4b4b-bcb8-74cdd6e010a5"
  ],
  "gstRate": 0,
  "notes": "Consolidated employee healthcare billing for October 2026"
}
```

---

### 7.4: Download Printable Corporate Invoice PDF

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/pdf
```

---

### 7.5: Record Bulk Corporate Remittance with Section 194J TDS

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/payment
```

**JSON Body:**
```json
{
  "amount": 18000,
  "tdsAmount": 2000,
  "paymentDate": "2026-11-13",
  "paymentMethod": "rtgs",
  "reference": "SBINR26119401289",
  "notes": "RTGS received in State Bank current account; 10% TDS Sec 194J deducted"
}
```

---

### 7.6: Log Form 16A TDS Credit Certificate

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/tds-credit
```

**JSON Body:**
```json
{
  "certificateNo": "TDS-16A-2026-Q2-0982",
  "tdsAmount": 2000,
  "financialYear": "2026-27",
  "quarter": "Q2",
  "notes": "Form 16A certificate verified on TRACES portal"
}
```

---

### 7.7: Send Formal Overdue Payment Reminder to Corporate Client

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/statements/2ee4d7b2-4dd1-4be6-8626-146330b54c84/reminder
```

**JSON Body:**
```json
{
  "reminderType": "first_reminder",
  "recipientEmail": "claims@tcs-medical.com"
}
```

---

## 8. Accounts Receivable Management

### 8.1: Get Unified Receivables Summary by Ageing Bucket

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/receivables/summary
```

---

### 8.2: List Filtered Itemized Receivables

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/receivables?page=1&limit=20
```

---

### 8.3: Send Unified Receivable Reminder

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/receivables/reminder
```

**JSON Body:**
```json
{
  "refId": "c9d41466-4be6-4192-8734-5ea8c179bb53",
  "refType": "payer_case",
  "reminderType": "first_reminder",
  "channel": "email",
  "recipient": "accounts@tcs-medical.com",
  "notes": "Formal payment reminder for outstanding corporate healthcare invoice"
}
```

---

### 8.4: Request Write-Off for Uncollectable Receivable

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/receivables/write-off-request
```

**JSON Body:**
```json
{
  "refId": "c9d41466-4be6-4192-8734-5ea8c179bb53",
  "refType": "payer_case",
  "amount": 1000,
  "reason": "Contractual dispute resolution adjustment on pharmacy charges",
  "notes": "Agreed settlement discount approved by Accounts Head"
}
```

---

## 9. Accounts Payable & Vendor Disbursements

### 9.1: List Outstanding Supplier Payables from Pharmacy & Central Store

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payables
```

---

### 9.2: Inspect Single Supplier Payables Ledger with Credit Note Offset

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payables/suppliers/b7360695-e56a-4f0e-ae44-e212af48cfaf
```

---

### 9.3: Create Vendor Payment Voucher (Maker-Checker Workflow)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out
```

**JSON Body:**
```json
{
  "payeeType": "supplier",
  "payeePartyId": "b7360695-e56a-4f0e-ae44-e212af48cfaf",
  "gross": 24500,
  "tdsSection": "194C",
  "tdsAmount": 490,
  "net": 24010,
  "mode": "bank_transfer",
  "bankAccountCode": "HDFC-CURRENT-01",
  "notes": "Payment for surgical gloves and catheters invoice INV-9021"
}
```

---

### 9.4: Enforce Cash Disbursement Limit (Income Tax Sec 40A(3) Rejection Test)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out
```

**JSON Body:**
```json
{
  "payeeType": "supplier",
  "payeePartyId": "b7360695-e56a-4f0e-ae44-e212af48cfaf",
  "gross": 15000,
  "tdsSection": "194C",
  "tdsAmount": 0,
  "net": 15000,
  "mode": "cash",
  "notes": "Attempt cash payment above statutory Sec 40A(3) Rs. 10,000 threshold"
}
```

---

### 9.5: Supervisor Voucher Approval (Separation of Duties)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out/66cc55dd-1234-4567-89ab-cdef01234567/approve
```

**JSON Body:**
```json
{
  "decision": "approved",
  "remarks": "Approved after three-way match with GRN and purchase order"
}
```

---

### 9.6: Execute Electronic Supplier Payout with Bank UTR

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out/66cc55dd-1234-4567-89ab-cdef01234567/execute
```

**JSON Body:**
```json
{
  "mode": "bank_transfer",
  "bankAccountCode": "HDFC-CURRENT-01",
  "reference": "HDFCN26109481230",
  "paidOn": "2026-11-13",
  "notes": "NEFT executed from HDFC Current Account"
}
```

---

### 9.7: Download Official Payment Disbursement Voucher PDF

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out/d9554927-971c-4195-986a-5cd3577cfbce/pdf
```

---

### 9.8: Batch Import Monthly Staff Payroll with Sec 192 TDS

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out/salary-batch
```

**JSON Body:**
```json
{
  "periodFrom": "2026-10-01",
  "periodTo": "2026-10-31",
  "bankAccountCode": "HDFC-CURRENT-01",
  "employees": [
    {
      "employeeName": "Sister Mary Joseph (Staff Nurse)",
      "department": "Nursing",
      "grossSalary": 38000,
      "deductions": 0,
      "tds": 800,
      "netSalary": 37200,
      "bankAccountMasked": "XXXXXX8123",
      "ifsc": "HDFC0000123"
    },
    {
      "employeeName": "Praveen Sharma (Lab Technician)",
      "department": "Laboratory",
      "grossSalary": 32000,
      "deductions": 0,
      "tds": 500,
      "netSalary": 31500,
      "bankAccountMasked": "XXXXXX9041",
      "ifsc": "SBIN0001234"
    }
  ]
}
```

---

## 10. Bank Reconciliation (BRS)

### 10.1: List Hospital Institutional Bank Accounts

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bank/accounts
```

---

### 10.2: Upload & Parse Bank Statement Lines via CSV Text Parser

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bank/statement/upload
```

**JSON Body:**
```json
{
  "bankAccountCode": "HDFC-CURRENT-01",
  "format": "csv",
  "rawContent": "date,description,reference,credit,debit\n2026-11-12,NEFT CR-STAR HEALTH-HDFCR2610938472,HDFCR2610938472,61200.00,0.00\n2026-11-12,CHQ DEP-CLEARING-CHQ772910,CHQ-772910,15000.00,0.00\n2026-11-12,CASH DEP-BRANCH-SLIP88941,DEP-SLIP-88941,40000.00,0.00"
}
```

---

### 10.3: Execute Rule-Based Statement Auto-Matching with MDR Tolerance

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bank/auto-match
```

**JSON Body:**
```json
{
  "bankAccountCode": "HDFC-CURRENT-01",
  "toleranceDays": 3,
  "mdrTolerancePct": 3
}
```

---

### 10.4: Manually Link Unmatched Bank Line with Payment Voucher

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bank/items/81e7ef43-ede9-47b5-86a1-aa8d5ebdfa5b/match
```

**JSON Body:**
```json
{
  "targetEntity": "payment_out",
  "targetId": "d9554927-971c-4195-986a-5cd3577cfbce",
  "charges": 0,
  "notes": "Matched statement line against executed supplier payment PV-2026-27/00001"
}
```

---

### 10.5: Unmatch / Rollback Reconciled Bank Item

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bank/items/81e7ef43-ede9-47b5-86a1-aa8d5ebdfa5b/unmatch
```

**JSON Body:**
```json
{}
```

---

### 10.6: Compute Live Bank Reconciliation Statement (BRS)

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/bank/reconciliation-summary?bankAccountCode=HDFC-CURRENT-01
```

---

## 11. Statutory Tax Ledgers & ERP Export

### 11.1: Get GST Register (Outward Tax vs Inward ITC)

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/tax-ledgers/gst-register?supplyDirection=all
```

---

### 11.2: Get TDS Register (Deducted vs Suffered by Section)

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/tax-ledgers/tds-register?tdsDirection=all
```

---

### 11.3: Get Chronological Financial Day Book

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/tax-ledgers/day-book?page=1&limit=50
```

---

### 11.4: Export Day Book to CSV

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/tax-ledgers/export
```

**JSON Body:**
```json
{
  "type": "day_book",
  "format": "csv",
  "fromDate": "2026-11-01",
  "toDate": "2026-11-30"
}
```

---

### 11.5: Export Accounting Vouchers to Tally ERP XML

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/tax-ledgers/export
```

**JSON Body:**
```json
{
  "type": "day_book",
  "format": "tally_xml",
  "fromDate": "2026-11-01",
  "toDate": "2026-11-30"
}
```

---

## 12. Period-End Month Close & Fiscal Lock

### 12.1: Run Month Close Pre-Lock Checklist

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/month-close/checklist?month=2026-09
```

---

### 12.2: Enforce Month Close Fiscal Lock (Immutable Ledger)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/month-close/lock
```

**JSON Body:**
```json
{
  "month": "2026-09",
  "notes": "September 2026 statutory accounts closed & locked following internal audit"
}
```

---

### 12.3: Verify Backdated Modification Rejection (Immutability Test)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/month-close/lock
```

**JSON Body:**
```json
{
  "month": "2026-09",
  "notes": "Test idempotency / double locking protection"
}
```

---

### 12.4: View Audit History of Closed Fiscal Months

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/month-close/history
```

---

## 13. Accounts MIS & Analytics Reports

### 13.1: Export Daily Collections Summary Report (JSON / CSV)

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/reports/collections?format=json
```

---

### 13.2: Export Daily Cash & Collections Register

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/reports/daily-register?format=json
```

---

### 13.3: Export Departmental Revenue Breakdown Report

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/reports/revenue-by-department?format=json
```

---

### 13.4: Export Doctor-wise Professional Revenue & OPD Footfall Report

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/reports/doctor-revenue?format=json
```

---

### 13.5: Export Payer Settlements & Disallowance Deductions Report

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/reports/payer-settlements?format=json
```

---

### 13.6: Export TPA Turnaround Time (TAT) & Performance Report

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/reports/tpa-performance?format=json
```

---

## 14. Cashier Shift Handover & Custody Transfer

### 14.1: Record Outgoing Cashier Shift Handover with Physical Counts

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handover
```

**JSON Body:**
```json
{
  "toUserId": "e79b1b9e-aae8-4b20-b5ff-d8dd46b5a9bd",
  "shiftName": "Morning Shift (Main Cashier)",
  "shiftDate": "2026-11-13",
  "cashLedgerId": "47d019f7-fcb9-4e4e-93a1-4f2f22968e73",
  "expectedAmount": 25000,
  "countedAmount": 25000,
  "denominations": {
    "500": 50
  },
  "notes": "Physical cash tally balanced with counter drawer register"
}
```

---

### 14.2: Test Discrepancy Approval Requirement (Difference > ₹100)

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handover
```

**JSON Body:**
```json
{
  "toUserId": "e79b1b9e-aae8-4b20-b5ff-d8dd46b5a9bd",
  "shiftName": "Evening Shift (Emergency Cashier)",
  "shiftDate": "2026-11-13",
  "expectedAmount": 15000,
  "countedAmount": 14750,
  "denominations": {
    "50": 1,
    "200": 1,
    "500": 29
  },
  "differenceReason": "Shortage of Rs. 250 under investigation",
  "notes": "Supervisor authorization required due to discrepancy exceeding Rs. 100 threshold"
}
```

---

### 14.3: Incoming Cashier Acknowledge & Accept Cash Handover

**Method:** `POST`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handover/cd290ebe-9919-4d76-914b-a8b63631c63e/acknowledge
```

**JSON Body:**
```json
{
  "notes": "Handover physical cash accepted and verified into central accounts safe"
}
```

---

### 14.4: List All Cashier Shift Handovers

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handovers?status=pending
```

---

### 14.5: Inspect Specific Shift Handover Detail

**Method:** `GET`

**URL:**
```text
http://localhost:3000/api/v1/hospital/accounts/handovers/cd290ebe-9919-4d76-914b-a8b63631c63e
```

---

