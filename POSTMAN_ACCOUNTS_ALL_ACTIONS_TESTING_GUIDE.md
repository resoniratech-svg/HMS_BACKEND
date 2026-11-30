# Complete Accounts & Finance Testing Guide for Postman

> **Base URL Variable:** `{{baseUrl}}` = `http://localhost:3000`  
> **Auth Token Variable:** `{{token}}` = JWT Bearer token obtained from Step 0.1  
> **Headers for JSON endpoints:**  
> ```http
> Authorization: Bearer {{token}}
> Content-Type: application/json
> ```

---

## 0. Authentication & Setup

### 0.1: Login as Accounts User (Get `{{token}}`)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:**
  ```http
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "emailOrMobile": "accounts.executive@hospital.local",
    "password": "Password123!"
  }
  ```
- **Postman Test Script (Auto-sets `{{token}}`):**
  ```javascript
  const response = pm.response.json();
  if (response.data && response.data.accessToken) {
    pm.environment.set("token", response.data.accessToken);
    pm.collectionVariables.set("token", response.data.accessToken);
  }
  ```

---

## Module 1: Executive Dashboard

### 1.1: Get Accounts Dashboard Workload Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/dashboard/summary`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 1.2: Get Accounts Dashboard Summary (Alternative Route)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/dashboard`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

---

## Module 2: Billing Audit & Verification

### 2.1: List Bills for Audit Queue
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills?verification=pending&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 2.2: Get System Automated Audit Rule Checks
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills/checks?billId=121018c4-206b-454b-a7e8-0b1256cf120e`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 2.3: Get Single Bill Detail for Audit Inspection
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills/121018c4-206b-454b-a7e8-0b1256cf120e`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 2.4: Verify Single Bill (Mark Audited)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills/121018c4-206b-454b-a7e8-0b1256cf120e/verify`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {}
  ```

### 2.5: Batch Verify Multiple Bills
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills/verify-batch`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "billIds": [
      "121018c4-206b-454b-a7e8-0b1256cf120e",
      "98aa4249-fab4-4e50-a1ca-7e0d578b277b"
    ]
  }
  ```

### 2.6: Flag Bill for Pricing / Clinical Audit Issue
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills/121018c4-206b-454b-a7e8-0b1256cf120e/flag`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "reason": "Missing consultant signature on surgical implant documentation",
    "discrepancyAmount": 4500,
    "assignedTo": "e79b1b9e-aae8-4b20-b5ff-d8dd46b5a9bd"
  }
  ```

### 2.7: Resolve Audit Flag on Bill
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bills/121018c4-206b-454b-a7e8-0b1256cf120e/resolve-flag`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "resolution": "Implant barcode verified and signed copy uploaded",
    "actionTaken": "approved_as_is"
  }
  ```

---

## Module 3: Main Cash Ledger & Safe Management

### 3.1: Get Active Main Safe Cash Ledger Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 3.2: Open Main Safe Daily Ledger
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/open`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "openingCash": 50000,
    "notes": "Opening main hospital vault cash balance"
  }
  ```

### 3.3: List Pending Counter Shift Handovers for Safe Custody
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/handovers/pending`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 3.4: Receive Cash Handover from OPD/IPD Counter
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/handovers/47d019f7-fcb9-4e4e-93a1-4f2f22968e73/receive`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "notes": "Received evening shift collection cash from Counter 1"
  }
  ```

### 3.5: Record Minor Petty Cash Expense from Main Safe
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/8391c976-2c56-466b-afb2-e569ba0939e6/petty-cash`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "amount": 1500,
    "category": "courier",
    "payee": "Blue Dart Express",
    "receiptNo": "BD-9912401",
    "description": "Courier charges for urgent histopathology slide dispatch"
  }
  ```

### 3.6: Disburse Float / Change Cash to Cashier Counter
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/8391c976-2c56-466b-afb2-e569ba0939e6/float`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "counterLedgerId": "2d1ed3cb-2e8e-4d39-a8bb-123e95dcc533",
    "amount": 5000,
    "notes": "Morning shift opening float in denomination of 100s and 200s"
  }
  ```

### 3.7: Record Miscellaneous Non-Patient Receipt
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/8391c976-2c56-466b-afb2-e569ba0939e6/other-receipt`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "amount": 3500,
    "source": "canteen_rent",
    "receivedFrom": "Green Valley Foods Pvt Ltd",
    "reference": "RENT-NOV-2026",
    "notes": "Monthly kiosk utility reimbursement"
  }
  ```

### 3.8: Record Physical Bank Cash Deposit
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/8391c976-2c56-466b-afb2-e569ba0939e6/bank-deposit`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "amount": 25000,
    "bankAccountCode": "SBI-CA-01",
    "depositSlipNo": "SLIP-202611-091",
    "depositedBy": "e79b1b9e-aae8-4b20-b5ff-d8dd46b5a9bd",
    "notes": "Physical cash deposited via CMS armoured van into State Bank of India"
  }
  ```

### 3.9: Close Daily Main Safe Ledger
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/8391c976-2c56-466b-afb2-e569ba0939e6/close`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "physicalCash": 52000,
    "denominations": {
      "500": 100,
      "200": 8,
      "100": 4
    },
    "notes": "Physical vault count matched system computed closing cash"
  }
  ```

### 3.10: Print Main Safe Ledger Day Sheet
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/main-ledger/8391c976-2c56-466b-afb2-e569ba0939e6/print`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 3.11: Print Cash Receipt / Disbursement Voucher
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/vouchers/VCH-2026-27-000001/print`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

---

## Module 4: Deposits, Patient Dues & Credit Discharges

### 4.1: List IPD Advance Deposits
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/deposits?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 4.2: Get Low / Exhausted Deposit Alerts for Inpatients
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/deposits/low`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 4.3: List Patient Deposit Refund Requests
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/refund-requests?status=pending`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 4.4: Decide on Patient Deposit Refund Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/refund-requests/059e69b9-0588-4e27-b39c-aaff29499358/decide`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "decision": "approved",
    "remarks": "Post-discharge credit balance verified with pharmacy & lab clearance"
  }
  ```

### 4.5: Mark NEFT / Bank Refund as Paid
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/refunds/e428f353-7a44-4a26-8de4-42b7a065d226/bank-paid`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "utr": "SBIN00291048123",
    "bankPaidDate": "2026-11-16",
    "notes": "NEFT processed successfully to patient bank account"
  }
  ```

### 4.6: List Credit Discharge Requests
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/credit-requests?status=pending`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 4.7: Decide on Emergency Credit Discharge Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/credit-requests/1d29cf0f-b571-4cf1-a328-050ef17cb299/decide`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "decision": "approved",
    "remarks": "Signed undertaking and security cheque collected; approved discharge",
    "maxCreditAmount": 25000,
    "dueDate": "2026-11-30"
  }
  ```

### 4.8: List Outstanding Patient Dues
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/dues?status=unpaid&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 4.9: Send Automated SMS / WhatsApp Due Reminder
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/dues/121018c4-206b-454b-a7e8-0b1256cf120e/reminder`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "channel": "sms",
    "message": "Dear Patient, an outstanding balance of Rs. 4,500 is due on Bill BILL-2026-27/000009. Kindly pay online."
  }
  ```

### 4.10: Generate Online UPI / Payment Gateway Link for Dues
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/dues/121018c4-206b-454b-a7e8-0b1256cf120e/link`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "expiryHours": 48
  }
  ```

### 4.11: Request Patient Due Bad Debt Write-Off
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/dues/121018c4-206b-454b-a7e8-0b1256cf120e/write-off-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "reason": "untraceable",
    "amount": 4500,
    "notes": "Patient phone disconnected; address unverified after 3 attempts"
  }
  ```

### 4.12: List Cheques Deposited & Pending Clearing
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/cheques?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 4.13: Deposit Physical Cheque in Bank
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/cheques/192f078b-5249-45cc-9f3d-36deb715a40f/deposit`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "depositSlipNo": "CHQ-SLIP-8812",
    "depositDate": "2026-11-16",
    "bankAccountCode": "SBI-CA-01"
  }
  ```

### 4.14: Mark Cheque Cleared
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/cheques/21f625d7-acca-4ccf-9109-4f2deda01dc7/clear`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "clearedDate": "2026-11-16",
    "bankRefNo": "CLG-SBI-992104"
  }
  ```

### 4.15: Record Cheque Bounce with Statutory Penalties
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/cheques/192f078b-5249-45cc-9f3d-36deb715a40f/bounce`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "bounceDate": "2026-11-16",
    "bounceReason": "insufficient_funds",
    "bankCharges": 590,
    "notes": "Cheque dishonoured; penalty fee of Rs. 500 + GST debited to patient due ledger"
  }
  ```

---

## Module 5: Insurance (TPA) Cashless Desk

### 5.1: Create New Cashless Insurance Pre-Admission Case
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/insurance`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "encounterId": "02c175c4-7172-4be6-ac67-f557016ff7b7",
    "patientId": "09b9bac2-1d40-40c9-bbe5-12b79faa4d92",
    "payerPartyId": "50507546-1a2a-4e0b-8872-7ac0961cf22c",
    "policy": {
      "policyNumber": "STAR-HL-2026-992184",
      "cardHolderName": "Suresh Kumar",
      "sumInsured": 500000,
      "validFrom": "2026-01-01",
      "validTo": "2026-12-31"
    },
    "estimateAmount": 85000
  }
  ```

### 5.2: List Insurance Cases by Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/insurance?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 5.3: Get Single Insurance Case Details
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 5.4: Perform Policy Eligibility & Coverage Check
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/eligibility`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "status": "eligible",
    "notes": "Policy active; room rent cap 1% of sum insured (Rs. 5,000/day)"
  }
  ```

### 5.5: Submit Cashless Pre-Authorization Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/preauth-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "initialAmount": 65000,
    "provisionalDiagnosis": "Acute Appendicitis with Localised Peritonitis",
    "icdCode": "K35.80",
    "expectedStayDays": 3,
    "roomType": "single_private",
    "treatmentPlan": "Emergency Laparoscopic Appendectomy"
  }
  ```

### 5.6: Record TPA Pre-Authorization Decision
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/preauth-decision`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "decision": "approved",
    "sanctionNo": "STAR-AP-2026-90412",
    "approvedAmount": 50000,
    "validUntil": "2026-11-20",
    "conditions": {
      "copay": 0,
      "deductible": 0
    },
    "remarks": "Initial cashless approval granted up to Rs. 50,000"
  }
  ```

### 5.7: Request Interim Pre-Auth Enhancement
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/enhancement-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "additionalAmount": 25000,
    "clinicalReason": "Extended post-op antibiotic therapy and high dependency care",
    "updatedEstimate": 75000
  }
  ```

### 5.8: Record Enhancement Decision
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/enhancement-decision`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "decision": "approved",
    "sanctionNo": "STAR-ENH-90412-1",
    "totalApproved": 75000,
    "remarks": "Enhanced cashless coverage sanctioned"
  }
  ```

### 5.9: Record Payer Query / Defect Notice
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/query`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "queryType": "medical",
    "description": "Provide intra-operative histopathology report and anesthesia chart"
  }
  ```

### 5.10: Respond to Payer Query with Supporting Documents
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/query-response`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "queryId": "0",
    "responseText": "Uploaded signed histopathology slide confirmation and OT notes",
    "documentUrls": [
      "https://storage.hms.local/claims/histo_report_9921.pdf"
    ]
  }
  ```

### 5.11: Record Final Discharge Cashless Approval
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/discharge-approval`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "finalSanctionNo": "STAR-FINAL-2026-9921",
    "approvedFinal": 72000,
    "deductions": [
      {
        "code": "NON_PAYABLE_CONSUMABLES",
        "description": "Gloves, syringes and admin kit",
        "amount": 3000
      }
    ],
    "dischargeDate": "2026-11-16"
  }
  ```

### 5.12: Get Consolidated Claim Pack Documents
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/claim-pack`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 5.13: Record Physical / Digital Claim Docket Dispatch
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/dispatch`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "mode": "courier",
    "docketNumber": "POD-DTDC-99210941",
    "dispatchedAt": "2026-11-16T10:00:00.000Z",
    "totalClaimAmount": 72000,
    "recipientAddress": "Star Health Claims Hub, Somajiguda, Hyderabad"
  }
  ```

### 5.14: Record Final Claim Settlement & Remittance
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/settlement`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "settledAmount": 64800,
    "tds": 7200,
    "disallowed": 0,
    "utr": "HDFCR2611940129",
    "settlementDate": "2026-11-16",
    "disallowedReasons": []
  }
  ```

### 5.15: Request Payer Disallowance Write-Off
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/d021ff92-e99e-472c-8fe3-7077ece3d98b/write-off-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "amount": 3000,
    "reason": "Administrative consumable exclusion not covered under policy"
  }
  ```

---

## Module 6: Schemes Desk (Aarogyasri / PM-JAY)

### 6.1: Create Scheme Patient Encounter Case
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "encounterId": "02c175c4-7172-4be6-ac67-f557016ff7b7",
    "patientId": "09b9bac2-1d40-40c9-bbe5-12b79faa4d92",
    "payerPartyId": "f2fe7bac-0a2e-4601-9802-dfad435b7033",
    "schemeDetails": {
      "cardNo": "YSR-RATION-9921841029",
      "rationCardType": "white",
      "headOfFamily": "Ramesh V",
      "relation": "father"
    },
    "package": {
      "code": "S12.4.1",
      "name": "Laparoscopic Cholecystectomy",
      "amount": 35000
    }
  }
  ```

### 6.2: List Scheme Cases
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 6.3: Get Single Scheme Case Details
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 6.4: Submit Aarogyasri Biometric Pre-Authorization
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/preauth`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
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

### 6.5: Record Trust Pre-Auth Sanction Decision
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/preauth-decision`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "decision": "approved",
    "sanctionNo": "SANCTION-AP-9921",
    "approvedAmount": 35000,
    "validUntil": "2026-12-31",
    "remarks": "Aarogyasri Trust approval granted for surgical package S12.4.1"
  }
  ```

### 6.6: Upload Scheme Mandated Clinical Verification Documents
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/clinical-docs`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "docType": "post_op_photo",
    "url": "https://storage.hms.local/scheme/post_op_wound_photo.jpg",
    "description": "Post-operative laparoscopic surgical site photo with patient bedside view"
  }
  ```

### 6.7: Record Scheme Patient Discharge & Trust Approval
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/discharge-approval`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "finalSanctionNo": "SAN-YSR-2026-8812",
    "approvedFinal": 35000,
    "deductions": [],
    "dischargeDate": "2026-11-16",
    "biometricToken": "BIO-DISCHARGE-TOKEN-7712",
    "postOpPhotos": [
      "https://storage.hms.local/scheme/post_op_wound_photo.jpg"
    ]
  }
  ```

### 6.8: Generate State Portal E-Claim XML / JSON Export
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/eclaim`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 6.9: Record Treasury Direct Settlement
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/settlement`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "settledAmount": 35000,
    "tds": 0,
    "disallowed": 0,
    "utr": "APTREASURY2611940182",
    "settlementDate": "2026-11-16"
  }
  ```

### 6.10: Schedule Mandated 1-Year Post-Op Follow-Up Visit
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/followups`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "followupSequence": 1,
    "scheduledDate": "2026-11-23",
    "packageService": "Post-operative scheme consultation & package medicine",
    "notes": "Day-7 post-discharge wound inspection and suture removal"
  }
  ```

### 6.11: Update Package Code / Tariff
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payer-cases/scheme/883f6575-205d-4e23-b4be-642f21cafdad/package`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "code": "S12.4.2",
    "name": "Laparoscopic Cholecystectomy with Intraoperative Cholangiogram",
    "amount": 42000
  }
  ```

---

## Module 7: Corporate Credit Desk

### 7.1: Create Corporate Credit Patient Encounter Case
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/cases`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "encounterId": "02c175c4-7172-4be6-ac67-f557016ff7b7",
    "patientId": "09b9bac2-1d40-40c9-bbe5-12b79faa4d92",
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

### 7.2: List Corporate Cases
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/cases?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.3: Update Authorisation Letter / Credit Limit on Case
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/cases/61691ae8-8daf-494c-affd-58c84b2bb0ff/authorisation`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "authorizationLetterNo": "TCS-AUTH-2026/092-REV1",
    "creditLimit": 200000,
    "validUntil": "2026-12-15"
  }
  ```

### 7.4: List Empanelled Corporate Companies
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/companies`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.5: Get Unbilled Employee Bills for Corporate Company
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/companies/2ee4d7b2-4dd1-4be6-8626-146330b54c84/unbilled-bills`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.6: Generate Consolidated Monthly Corporate Invoice
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "payerPartyId": "2ee4d7b2-4dd1-4be6-8626-146330b54c84",
    "periodFrom": "2026-10-01",
    "periodTo": "2026-10-31",
    "billIds": [
      "98aa4249-fab4-4e50-a1ca-7e0d578b277b"
    ],
    "gstRate": 0,
    "notes": "Consolidated employee healthcare billing for October 2026"
  }
  ```

### 7.7: List Generated Corporate Invoices
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.8: Get Single Corporate Invoice Details
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.9: Download / Stream Corporate Tax Invoice PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/pdf`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.10: Mark Invoice Sent to Corporate HR
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/4420866a-f589-4706-829f-5ca472162e85/send`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {}
  ```

### 7.11: Record Bulk Corporate Remittance with Section 194J TDS
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/payment`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "amount": 18000,
    "tdsAmount": 2000,
    "paymentDate": "2026-11-16",
    "paymentMethod": "rtgs",
    "reference": "SBINR26119401289",
    "notes": "RTGS received in State Bank current account; 10% TDS Sec 194J deducted"
  }
  ```

### 7.12: Cancel Draft Corporate Invoice
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/2a1bd244-5ad5-4827-9701-c06d91015e2e/cancel`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {}
  ```

### 7.13: Request Corporate Invoice Write-Off
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/write-off-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "amount": 5000,
    "reason": "Negotiated corporate volume rebate per annual SLA agreement"
  }
  ```

### 7.14: Get Consolidated Statement of Account for Company
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/statements/2ee4d7b2-4dd1-4be6-8626-146330b54c84`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 7.15: Send Corporate Statement Overdue Reminder Email
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/statements/2ee4d7b2-4dd1-4be6-8626-146330b54c84/reminder`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "recipientEmail": "healthbenefits.admin@tcs.local",
    "notes": "Reminder: Q3 corporate health statement balance of Rs. 58,000 is overdue."
  }
  ```

### 7.16: Record Form 16A TDS Credit Certificate
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/tds-credit`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "tdsCertificateNo": "TDS-2611-Q2-0941",
    "tdsQuarter": "Q2",
    "financialYear": "2026-27",
    "amount": 2000,
    "notes": "Form 16A verified on TRACES portal"
  }
  ```

---

## Module 8: Accounts Receivables (AR)

### 8.1: Get Comprehensive Accounts Receivables Aging Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/receivables/summary`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 8.2: List Filtered Receivables by Aging Bucket
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/receivables?agingBucket=61_90&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 8.3: Send Overdue Aging Notice
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/receivables/reminder`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "partyId": "2ee4d7b2-4dd1-4be6-8626-146330b54c84",
    "message": "Notice: Outstanding invoices past 60 days require immediate settlement per contract."
  }
  ```

### 8.4: Request Receivables Bad Debt Write-Off
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/receivables/write-off-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "partyId": "2ee4d7b2-4dd1-4be6-8626-146330b54c84",
    "amount": 10000,
    "reason": "Contractual dispute settlement approved by executive committee"
  }
  ```

---

## Module 9: Accounts Payables & Payments Out (AP)

### 9.1: List Outstanding Payables & Invoices Due
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payables?status=unpaid&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 9.2: Get Supplier Statement with Available Credit Notes
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payables/suppliers/b7360695-e56a-4f0e-ae44-e212af48cfaf`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 9.3: Create Payment Out Voucher (With Section 194C TDS)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "payeeType": "supplier",
    "payeePartyId": "b7360695-e56a-4f0e-ae44-e212af48cfaf",
    "gross": 25000,
    "tdsSection": "194C",
    "tdsAmount": 500,
    "net": 24500,
    "mode": "bank_transfer",
    "bankAccountCode": "SBI-CA-01",
    "notes": "Surgical consumable procurement invoice INV-APEX-8821 payment"
  }
  ```

### 9.4: Enforce Cash Disbursement Limit (Income Tax Sec 40A(3) Rejection Test)
> *Note: This is an intentional negative test confirming that cash payments > ₹10,000 are blocked.*
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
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

### 9.5: List Payment Out Vouchers
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 9.6: Get Single Payment Out Voucher Detail
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out/096a8b71-d700-46c0-a7b8-ea09623fd997`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 9.7: Download Payment Voucher PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out/096a8b71-d700-46c0-a7b8-ea09623fd997/pdf`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 9.8: Approve Payment Voucher (Maker-Checker Protocol)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out/096a8b71-d700-46c0-a7b8-ea09623fd997/approve`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "remarks": "GRN inspection verified against physical delivery; approved for payment"
  }
  ```

### 9.9: Execute Disbursed Payment with Bank UTR
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out/096a8b71-d700-46c0-a7b8-ea09623fd997/execute`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "paidOn": "2026-11-16",
    "reference": "SBINR2611940182",
    "bankAccountCode": "SBI-CA-01"
  }
  ```

### 9.10: Import & Disburse Bulk Monthly Payroll Batch
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/payments-out/salary-batch`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "month": "2026-10",
    "totalNetSalary": 850000,
    "employeeCount": 24,
    "bankAccountCode": "HDFC-SALARY-01",
    "notes": "October 2026 hospital staff net payroll disbursement"
  }
  ```

---

## Module 10: Bank Statement Reconciliation (BRS)

### 10.1: List Registered Hospital Bank Accounts
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/accounts`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 10.2: Import Electronic Bank Statement
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/statement/upload`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "bankAccountCode": "SBI-CA-01",
    "lines": [
      {
        "txDate": "2026-11-16",
        "reference": "HDFCN26109481230",
        "description": "CMS Cash collection deposit",
        "amount": 25000,
        "type": "credit"
      },
      {
        "txDate": "2026-11-16",
        "reference": "SBINR2611940182",
        "description": "NEFT Apex Surgical Supplier Payment",
        "amount": 24500,
        "type": "debit"
      }
    ]
  }
  ```

### 10.3: Run Automated BRS Matching Engine
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/auto-match`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "bankAccountCode": "SBI-CA-01",
    "dateFrom": "2026-11-01",
    "dateTo": "2026-11-16"
  }
  ```

### 10.4: Manually Match Unreconciled Bank Line
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/items/192f078b-5249-45cc-9f3d-36deb715a40f/match`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "ledgerEntryId": "e428f353-7a44-4a26-8de4-42b7a065d226",
    "notes": "Matched to physical cheque deposit slip"
  }
  ```

### 10.5: Unmatch Reconciled Bank Item
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/items/2741cd76-753f-429a-8c74-d2bc361e1160/unmatch`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {}
  ```

### 10.6: List Bank Statement Items by Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/items?status=unmatched&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 10.7: Get Bank Reconciliation Statement (BRS) Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/bank/reconciliation-summary?bankAccountCode=SBI-CA-01&asOfDate=2026-11-16`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

---

## Module 11: Statutory Tax Ledgers & Tally Export

### 11.1: Compute Statutory GST Register (Outward Tax Liability)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/tax-ledgers/gst-register?periodFrom=2026-10-01&periodTo=2026-10-31`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 11.2: Compute TDS Register (Sections 194C, 194J & 192)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/tax-ledgers/tds-register?periodFrom=2026-10-01&periodTo=2026-10-31`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 11.3: Generate Comprehensive Hospital Day Book
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/tax-ledgers/day-book?date=2026-11-16`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 11.4: Export Accounting Transactions to Tally ERP/Prime XML
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/tax-ledgers/export`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "format": "tally_xml",
    "periodFrom": "2026-10-01",
    "periodTo": "2026-10-31"
  }
  ```

---

## Module 12: Month Close Fiscal Engine

### 12.1: Run Pre-Closing Diagnostic Checklist
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/month-close/checklist?month=2026-11`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 12.2: Enforce Month Close Fiscal Lock (Success Test)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/month-close/lock`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "month": "2026-09",
    "notes": "September 2026 statutory accounts closed & locked following internal audit"
  }
  ```

### 12.3: Verify Backdated Modification Rejection (Immutability Test)
> *Note: This is an intentional negative test confirming that once locked, any subsequent attempt to re-lock or edit month 2026-09 returns `409 Conflict`.*
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/month-close/lock`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "month": "2026-09",
    "notes": "Test idempotency / double locking protection"
  }
  ```

### 12.4: Get Historical Month Close Audit Trail
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/month-close/history`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

---

## Module 13: Shift Handover

### 13.1: Create Shift Handover to Night Cashier
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/handover`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "toUserId": "e79b1b9e-aae8-4b20-b5ff-d8dd46b5a9bd",
    "shift": "night",
    "closingCash": 12500,
    "denominations": {
      "500": 20,
      "200": 10,
      "100": 5
    },
    "notes": "Evening shift closed. Emergency counter drawer handed over."
  }
  ```

### 13.2: Acknowledge & Accept Cash Drawer Shift Handover
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/handover/067d37f8-0cb5-41f2-9a1b-167f24a7c400/acknowledge`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body:**
  ```json
  {
    "acknowledgedCash": 12500,
    "notes": "Physical cash counted in presence of outgoing cashier. Shift taken over."
  }
  ```

### 13.3: List Cashier Shift Handovers
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/handover?limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 13.4: Get Specific Shift Handover Detail
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/handover/067d37f8-0cb5-41f2-9a1b-167f24a7c400`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

---

## Module 14: Financial MIS Reports

### 14.1: Collections Summary Report by Payment Mode
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/reports/collections?periodFrom=2026-11-01&periodTo=2026-11-16`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 14.2: Daily Cashier Collection Register
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/reports/daily-register?date=2026-11-16`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 14.3: Departmental & Doctor Revenue Breakdown
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/reports/revenue-by-department?periodFrom=2026-11-01&periodTo=2026-11-16`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None

### 14.4: Payer & TPA Settlement Performance Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/accounts/reports/payer-settlements?periodFrom=2026-10-01&periodTo=2026-11-16`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body:** None
