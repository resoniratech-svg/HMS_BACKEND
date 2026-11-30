# Complete Postman Testing Guide: Pharmacy Module & Pharmacist Actions

This document covers **every single action, workflow, and API endpoint** executable by a **Pharmacist** (and Pharmacy Incharge) in the Hospital Management System (HMS).

---

## 1. Postman Environment Setup

Configure these variables in your Postman Environment:

| Variable Name | Actual Seeded Value / Format | Description |
| :--- | :--- | :--- |
| `baseUrl` | `http://localhost:3000` | Local server base URL |
| `token` | *(auto-set by Login script or paste `accessToken`)* | Bearer JWT obtained after logging in |
| `hospitalId` | `73c070fe-523f-4bae-8d79-90ea7181e2e9` | Hospital Tenant UUID |
| `storeId` | `81a1c63b-e700-4b3a-b1b2-8d8487bafd44` | Active Pharmacy Central Store UUID |
| `counterId` | `be1e5f46-319d-443b-931d-52ecee6f7bbf` | Pharmacy Billing Counter 1 UUID |
| `userId` | `e21f271f-bf79-49f7-acf3-32748d6b8ce8` | Pharmacist User UUID |
| `emailOrMobile` | `pharmacist.rahul@hms.local` | Pharmacist Login Email |
| `password` | `SecurePassword@123` | Pharmacist Login Password |
| `patientId` | `079f9720-d336-4074-b9db-5c7438c823f9` | Patient UUID |
| `encounterId` | `a1b2c3d4-e5f6-7890-abcd-ef1234567890` | Active Inpatient/Outpatient Encounter UUID |
| `prescriptionNo` | `RX-2026-00084` | Clinical Prescription Number string |
| `orderId` | `4c8d5e6f-7a8b-9c0d-1e2f-3a4b5c6d7e8f` | Medication Order UUID |
| `billId` | `77a1188d-4959-4672-9cc9-cfca08bfd76e` | Pharmacy Bill UUID |
| `billNo` | `BILL-PHARM-2026-0012` | Pharmacy Bill Number string |
| `ledgerId` | `5c6d7e8f-9a0b-1c2d-3e4f-5a6b7c8d9e0f` | Cash Drawer Shift Ledger UUID |
| `handoverId` | `8e9f0a1b-2c3d-4e5f-6a7b-8c9d0e1f2a3b` | Pharmacist Shift Handover UUID |
| `recallId` | `b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e` | Drug Batch Recall UUID |
| `docId` | `c3d4e5f6-a7b8-9c0d-1e2f-3a4b5c6d7e8f` | Stock Transfer / Indent / GRN UUID |
| `itemId` | `9d554a99-52e1-4560-af30-4e58b8fceb40` | Formulary Drug Item UUID |
| `batchNo` | `PARA-B2026` | Batch Number string |
| `supplierId` | `fa7a493a-d68a-4db5-9e63-71825fa6c9a7` | Approved Pharma Vendor / Supplier UUID |
| `refundNo` | `REF-2026-00004` | Refund Reference / Credit Note string |
| `witnessToken` | `WITNESS-SEC-TOKEN-8491` | Cryptographic / OTP Witness Token |

---

## 2. Standard Request Headers

For all authenticated JSON requests, set:
```json
{
  "Content-Type": "application/json",
  "Authorization": "Bearer {{token}}"
}
```

For PDF / File downloads, set:
```json
{
  "Authorization": "Bearer {{token}}"
}
```

---

## 3. Pharmacist Authentication & Shift Session

### 3.1 Pharmacist Login
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
* **Headers:**
  ```json
  {
    "Content-Type": "application/json"
  }
  ```
* **Body (raw JSON):**
  ```json
  {
    "emailOrMobile": "pharmacist.rahul@hms.local",
    "password": "SecurePassword@123"
  }
  ```
  *(Note: You can also use mobile `"9876949890"` as the `emailOrMobile` value)*

* **Postman "Tests" Script (Automatically stores `token`, `hospitalId`, `storeId`, `counterId` into your Postman environment):**
  ```javascript
  const res = pm.response.json();
  if (res.success && res.data) {
    if (res.data.accessToken) {
      pm.environment.set("token", res.data.accessToken);
    }
    if (res.data.hospital && res.data.hospital.id) {
      pm.environment.set("hospitalId", res.data.hospital.id);
    }
    if (res.data.user && res.data.user.id) {
      pm.environment.set("userId", res.data.user.id);
    }
  }
  ```

### 3.2 View Current Profile (`/me`)
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/auth/me`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

---

## 4. Top-Bar Global Search (Patients & Inventory)

### 4.1 Search Formulary Drugs & Live Batches
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/items/search?q=Paracetamol&store={{storeId}}`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/search/items?barcode=8901234567890`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 4.2 Search Patients for Counter Dispensing
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/patients/search?q=Sharma`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

---

## 5. Cash Drawer & Shift Management (Counters)

### 5.1 Open Counter Cash Drawer
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/open`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/shifts/open`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "counterId": "{{counterId}}",
    "shiftName": "Morning Shift",
    "openingBalance": 2000,
    "openingDenoms": {
      "500": 2,
      "200": 3,
      "100": 4
    },
    "openingReceivedFrom": "Accounts Vault"
  }
  ```

### 5.2 Get Current Active Shift & Live Drawer Cash
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/current?counterId={{counterId}}`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/shifts/current`
* **Headers:** Standard JSON

### 5.3 Record Petty Expense / Float In-Out
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/entries`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/shifts/{{ledgerId}}/entries`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "entryType": "expenditure",
    "amount": 150,
    "direction": "out",
    "reason": "Counter Thermal Paper Rolls Purchase",
    "paidTo": "Stationery Vendor"
  }
  ```

### 5.4 Close Shift Cash Drawer with Denominations
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/close`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/shifts/{{ledgerId}}/close`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "countedClosing": 5420,
    "closingDenoms": {
      "500": 8,
      "200": 6,
      "100": 2,
      "20": 1
    },
    "differenceReason": "Exact count matches sales"
  }
  ```

### 5.5 Handover Shift to Accounts / Next Pharmacist
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/handover`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ledger/shifts/{{ledgerId}}/handover`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "toAccounts": 4420,
    "floatKept": 1000,
    "nextLedgerId": "{{ledgerId}}"
  }
  ```

---

## 6. OPD Prescription Queue, Batch Allocation & Prescriber Query

### 6.1 List OPD Prescriptions Queue
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions?status=pending&storeId={{storeId}}&page=1&limit=20`
* **Headers:** Standard JSON

### 6.2 Lock / Claim Prescription for Dispensing
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions/{{prescriptionNo}}/open`
* **Headers:** Standard JSON

### 6.3 Release Prescription Lock
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions/{{prescriptionNo}}/release`
* **Headers:** Standard JSON

### 6.4 Load Prescription Details with FEFO Batch Suggestions
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions/{{prescriptionNo}}/preview?storeId={{storeId}}`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions/{{prescriptionNo}}?storeId={{storeId}}`
* **Headers:** Standard JSON

### 6.5 Send Clarification Query to Prescriber
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions/orders/{{orderId}}/query`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "question": "Dose frequency unclear. Did you intend BD or TID for 5 days?",
    "reason": "dose_unusual"
  }
  ```

### 6.6 Prescriber Answers Query
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/prescriptions/orders/{{orderId}}/query/answer`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "answer": "Confirming BD (twice daily) for 5 days post-meals.",
    "newStatus": "pending"
  }
  ```

---

## 7. Billing, POS Sales & Counter Dispensing

### 7.1 Sale Price & Tax Preview (Reverse GST Computation)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing/preview`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "patientId": "{{patientId}}",
    "couponCode": "HEALTH10",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 10,
        "mrp": 30.00,
        "discountPercent": 5
      }
    ]
  }
  ```

### 7.2 Atomic Bill & Pay (Prescription Dispense & Cash Sale)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing/sell`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "kind": "opd_rx",
    "storeId": "{{storeId}}",
    "counterId": "{{counterId}}",
    "patientId": "{{patientId}}",
    "prescriptionNo": "{{prescriptionNo}}",
    "lines": [
      {
        "orderId": "{{orderId}}",
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 10,
        "mrp": 30.00,
        "discountPercent": 0
      }
    ],
    "payments": [
      {
        "mode": "cash",
        "amount": 300.00,
        "referenceNo": "CASH-REC-01"
      }
    ]
  }
  ```

### 7.3 Walk-in / OTC Sale (Non-Prescription)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing/sell`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "kind": "walkin",
    "storeId": "{{storeId}}",
    "counterId": "{{counterId}}",
    "customer": {
      "name": "Suresh Raina",
      "mobile": "9876543210",
      "age": 35
    },
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 2,
        "mrp": 50.00,
        "discountPercent": 0
      }
    ],
    "payments": [
      {
        "mode": "upi",
        "amount": 100.00,
        "referenceNo": "UPI-TXN-984218"
      }
    ]
  }
  ```

### 7.4 List Pharmacy Bills
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing?page=1&limit=25&storeId={{storeId}}`
* **Headers:** Standard JSON

### 7.5 Get Specific Bill Details
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing/{{billId}}`
* **Headers:** Standard JSON

### 7.6 Print Pharmacy Bill Receipt (Thermal / A4 PDF)
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing/{{billId}}/print?format=thermal`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 7.7 Cancel Pharmacy Bill
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/billing/{{billId}}/cancel`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "reason": "Billing entry duplicated by cashier error"
  }
  ```

---

## 8. Returns, Refunds & Reversals (OPD, IPD, Supplier)

### 8.1 Lookup Bill for Return
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/opd/lookup?billNo={{billNo}}`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/lookup?billId={{billId}}`
* **Headers:** Standard JSON

### 8.2 Process OPD Patient Counter Return & Refund
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/opd`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "billId": "{{billId}}",
    "storeId": "{{storeId}}",
    "counterId": "{{counterId}}",
    "reason": "Patient discharged with unused strips",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 5,
        "condition": "good",
        "refundRate": 30.00
      }
    ]
  }
  ```

### 8.3 Print Credit Note PDF
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/credit-note/print?refundNo={{refundNo}}`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 8.4 List Pending Inpatient Ward Return Indents
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/ward?storeId={{storeId}}`
* **Headers:** Standard JSON

### 8.5 Accept Ward Return Document into Physical Inventory
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/ward/{{docId}}/accept`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "notes": "Verified good condition by duty pharmacist"
  }
  ```

### 8.6 Direct IPD Ward Return (Reverse Unbilled Pharmacy Charges)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/ipd`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "encounterId": "{{encounterId}}",
    "patientId": "{{patientId}}",
    "reason": "Medication stopped by treating physician",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 2,
        "rate": 30.00,
        "condition": "good"
      }
    ]
  }
  ```

### 8.7 Process Supplier Return (Return to Vendor / Debit Note)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/returns/supplier`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "supplierId": "{{supplierId}}",
    "storeId": "{{storeId}}",
    "reason": "Near-expiry batches returned for replacement",
    "supplierInvoiceNo": "INV-PHARM-2025-998",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 50,
        "rate": 22.50,
        "condition": "near_expiry",
        "reason": "Expiry in 45 days"
      }
    ]
  }
  ```

---

## 9. IPD Inpatient Ward Supply, STAT Orders & Indents

### 9.1 View IPD Ward Medication Orders Queue
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/queue?status=all`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/orders`
* **Headers:** Standard JSON

### 9.2 Pharmacist Clinical Verification of Inpatient Medication Order
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/orders/{{orderId}}/verify`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "orderId": "{{orderId}}",
    "note": "Dose and renal adjustment verified against latest serum creatinine"
  }
  ```

### 9.3 Pharmacist Inpatient Clinical Query
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/orders/{{orderId}}/query`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "orderId": "{{orderId}}",
    "question": "Patient has penicillin allergy flagged in EHR. Please confirm substitute."
  }
  ```

### 9.4 Supply 24-Hour Ward Medication (Direct Running Bill Charge)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/supply`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "encounterId": "{{encounterId}}",
    "patientId": "{{patientId}}",
    "supplyHours": 24,
    "lines": [
      {
        "orderId": "{{orderId}}",
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 3,
        "mrp": 30.00
      }
    ]
  }
  ```

### 9.5 Supply Emergency STAT Bedside Order
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/stat`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "encounterId": "{{encounterId}}",
    "patientId": "{{patientId}}",
    "isStat": true,
    "lines": [
      {
        "orderId": "{{orderId}}",
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 1,
        "mrp": 10.00
      }
    ]
  }
  ```

### 9.6 View Ward Floor Stock Indents
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/indents?storeId={{storeId}}`
* **Headers:** Standard JSON

### 9.7 Fulfill Ward Floor Stock Requisition (Crash Cart Indent)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/indents/{{docId}}/fulfill`
* **Alternative URLs:** `/issue`, `/dispense`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "indentId": "{{docId}}",
    "storeId": "{{storeId}}",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 10
      }
    ]
  }
  ```

### 9.8 View Discharge Medicines Queue
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/discharge-medicines`
* **Alternative URLs:** `/discharge-meds`, `/discharge`
* **Headers:** Standard JSON

### 9.9 Dispense Take-Home Discharge Medication
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/ward/discharge`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "encounterId": "{{encounterId}}",
    "patientId": "{{patientId}}",
    "prescriptionNo": "{{prescriptionNo}}",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 14,
        "mrp": 25.00
      }
    ]
  }
  ```

---

## 10. Controlled Drugs & Narcotics (Schedule X / NDPS)

### 10.1 View Controlled Drug Register
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/controlled?storeId={{storeId}}&itemId={{itemId}}`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/controlled/register`
* **Headers:** Standard JSON

### 10.2 Export Statutory Inspection Register PDF
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/controlled?storeId={{storeId}}&format=pdf`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 10.3 Issue Schedule X Narcotic with Dual-Witness Authorization
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/controlled/issue`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/controlled/record`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "itemId": "{{itemId}}",
    "batchNo": "{{batchNo}}",
    "transactionType": "issue",
    "quantity": 1,
    "patientId": "{{patientId}}",
    "witnessToken": "{{witnessToken}}",
    "notes": "Emergency ICU bedside administration"
  }
  ```

### 10.4 Reconcile Physical Vault Discrepancy (Pharmacy Incharge)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/controlled/reconcile`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "itemId": "{{itemId}}",
    "shiftDate": "2026-11-09",
    "shiftName": "Morning Shift",
    "countedBalance": 99,
    "actionNote": "1 ampoule broken during emergency ward restocking. Breakage voucher filed."
  }
  ```

---

## 11. Statutory Registers (Schedule H1 & Schedule X)

### 11.1 Query Schedule H1 Antibiotic / Habit-Forming Register
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/registers/h1?from=2026-11-01&to=2026-11-09&format=json`
* **Headers:** Standard JSON

### 11.2 Download Schedule H1 Statutory Register PDF
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/registers/h1?format=pdf`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 11.3 Query Schedule X Narcotic Register
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/registers/x?from=2026-11-01&to=2026-11-09&format=json`
* **Headers:** Standard JSON

### 11.4 Download Schedule X Statutory Register PDF
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/registers/x?format=pdf`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

---

## 12. Drug Recalls, Batch Locking & Quarantine Segregation

### 12.1 List All Active and Past Drug Recalls
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/recalls`
* **Headers:** Standard JSON

### 12.2 Initiate Manufacturer Batch Recall & Lock Stock
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/recalls`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "itemId": "{{itemId}}",
    "batchNos": ["{{batchNo}}"],
    "source": "manufacturer",
    "reason": "Sub-potency reported by CDSCO regulatory alert",
    "noticeFile": {
      "fileName": "cdsco_recall_alert_nov2026.pdf"
    }
  }
  ```

### 12.3 View Recall Details, Affected Patients & Prescribers
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/recalls/{{recallId}}`
* **Headers:** Standard JSON

### 12.4 Download Statutory Recall Audit Dossier PDF
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/recalls/{{recallId}}/dossier`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 12.5 Formally Close Recall (Returned to Supplier / Destroyed)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/recalls/{{recallId}}/close`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "actionTaken": "returned_to_supplier",
    "notes": "Entire quarantined stock handed over to manufacturer rep against Debit Note"
  }
  ```

---

## 13. Pharmacist Shift Handover Succession

### 13.1 Create Shift Handover Note
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/handover`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "toUserId": "{{witnessUserId}}",
    "shiftDate": "2026-11-09",
    "shiftName": "Morning Shift",
    "cashDrawer": {
      "countedCash": 5420,
      "systemCash": 5420,
      "notes": "Exact tally, float intact"
    },
    "controlledDrugs": [
      {
        "itemId": "{{itemId}}",
        "itemName": "Fentanyl 50mcg Injection",
        "countedQty": 10,
        "systemQty": 10
      }
    ],
    "pendingPrescriptionsCount": 2,
    "notes": "Awaiting lab culture for patient in Bed 204"
  }
  ```

### 13.2 List Shift Handovers
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/handover?storeId={{storeId}}`
* **Headers:** Standard JSON

### 13.3 View Specific Shift Handover
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/handover/{{handoverId}}`
* **Headers:** Standard JSON

### 13.4 Acknowledge & Accept Handover (Successor Pharmacist)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/handover/{{handoverId}}/acknowledge`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/handover/acknowledge`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "handoverId": "{{handoverId}}",
    "acceptedNotes": "Verified vault count and physical cash drawer. Accepted."
  }
  ```

---

## 14. Stock Balances, Store Transfers & Physical Adjustments

### 14.1 List Store Inventory & Low-Stock / Expiring Batches
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock?storeId={{storeId}}&filter=expiring30&page=1&limit=50`
* **Headers:** Standard JSON

### 14.2 Query Real-Time Live Stock & Substitutes
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/live?q=Amoxicillin`
* **Headers:** Standard JSON

### 14.3 View Specific Item Batches
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/{{itemId}}/batches?storeId={{storeId}}`
* **Headers:** Standard JSON

### 14.4 Initiate Inter-Store Stock Transfer
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/transfers`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "fromLocationId": "{{storeId}}",
    "toLocationId": "{{quarantineStoreId}}",
    "reason": "Transfer near-expiry batches to central quarantine",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "qty": 5
      }
    ]
  }
  ```

### 14.5 Receive Stock Transfer at Destination Store
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/transfers/{{docId}}/receive`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "notes": "Verified package seals and accepted into quarantine store"
  }
  ```

### 14.6 Create Stock Variance / Breakage Adjustment
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/adjustments`
* **Alternative URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/audit/adjustments`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "storeId": "{{storeId}}",
    "reason": "breakage",
    "notes": "Accidental drop during morning counter restocking",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "{{batchNo}}",
        "physicalQty": 18,
        "systemQty": 20,
        "adjustmentQty": -2,
        "rate": 30.00,
        "reason": "Vials shattered"
      }
    ]
  }
  ```

### 14.7 Download Physical Stock Audit Sheet
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/audit/sheet?storeId={{storeId}}`
* **Headers:** Standard JSON

---

## 15. Formulary Management (Drug Catalog & Clinical Flags)

### 15.1 View Hospital Formulary
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/formulary?page=1&limit=50`
* **Headers:** Standard JSON

### 15.2 Add New Molecule to Formulary (Pharmacy Incharge)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/formulary`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "code": "DRUG-FENT-50",
    "name": "Fentanyl Citrate 50mcg/ml",
    "brand": "Fendrop",
    "generic": "Fentanyl",
    "composition": "Fentanyl Citrate 50 mcg/ml",
    "manufacturer": "Sun Pharma",
    "strength": "50mcg/ml",
    "dosageForm": "Injection",
    "schedule": "X",
    "gstPercent": 12,
    "reorderLevel": 20,
    "highAlert": true,
    "controlled": true,
    "otcAllowed": false,
    "barcode": "8901112223334"
  }
  ```

### 15.3 Update Formulary Item Clinical Metadata
* **Method:** `PATCH`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/stock/formulary/{{itemId}}`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "reorderLevel": 30,
    "rack": "RACK-NARCOTIC-VAULT-1",
    "highAlert": true
  }
  ```

---

## 16. Procurement, Purchase Orders & Goods Receipt (GRN)

### 16.1 Create Indent / Purchase Request to Central Store
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/purchase-requests`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "departmentId": "{{storeId}}",
    "notes": "Emergency restock ahead of weekend rush",
    "lines": [
      {
        "itemId": "{{itemId}}",
        "qty": 500,
        "reason": "Stock below reorder trigger"
      }
    ]
  }
  ```

### 16.2 List Open Purchase Orders Ready for Receipt
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/purchase-orders?status=issued`
* **Headers:** Standard JSON

### 16.3 Post Inward Goods Receipt Note (GRN)
* **Method:** `POST`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/grn`
* **Headers:** Standard JSON
* **Body:**
  ```json
  {
    "supplierId": "{{supplierId}}",
    "storeId": "{{storeId}}",
    "supplierInvoice": {
      "invoiceNo": "INV-PHARM-2026-8841",
      "invoiceDate": "2026-11-09"
    },
    "lines": [
      {
        "itemId": "{{itemId}}",
        "batchNo": "BATCH-NOV2026-X1",
        "mfgDate": "2026-10-01",
        "expiryDate": "2028-10-01",
        "qty": 100,
        "freeQty": 10,
        "purchaseRate": 20.00,
        "mrp": 35.00,
        "gstPercent": 12,
        "hsn": "30049099",
        "schedule": "H"
      }
    ]
  }
  ```

### 16.4 View Specific GRN Document
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/grn/{{docId}}`
* **Headers:** Standard JSON

### 16.5 Print GRN Inward Voucher PDF
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/grn/{{docId}}/print`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

### 16.6 Print Barcode Sticker Labels for Received Batches
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/grn/{{docId}}/barcodes`
* **Headers:**
  ```json
  {
    "Authorization": "Bearer {{token}}"
  }
  ```

---

## 17. Dashboard Analytics & Statutory Reports

### 17.1 View Real-Time Pharmacy Dashboard Metrics
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/dashboard/metrics?storeId={{storeId}}`
* **Headers:** Standard JSON

### 17.2 Daily Sales & Collection Report (JSON / CSV / PDF)
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports/daily_sales?storeId={{storeId}}&format=json`
* **Alternative CSV Export:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports?reportType=daily_sales&format=csv`
* **Headers:** Standard JSON

### 17.3 Expiry & Near-Expiry Summary Report
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports/expiry?storeId={{storeId}}&format=json`
* **Headers:** Standard JSON

### 17.4 Fast & Slow Moving Drug Analytics
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports/fast_slow_moving?storeId={{storeId}}&format=json`
* **Headers:** Standard JSON

### 17.5 Controlled Narcotics Consumption Audit
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports/controlled_consumption?storeId={{storeId}}&format=json`
* **Headers:** Standard JSON

### 17.6 Ward Floor Stock Consumption Report
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports/ward_consumption?storeId={{storeId}}&format=json`
* **Headers:** Standard JSON

### 17.7 GST Tax Breakdown Report
* **Method:** `GET`
* **URL:** `{{baseUrl}}/api/v1/hospital/pharmacy/reports/gst_breakdown?startDate=2026-11-01&endDate=2026-11-09&format=json`
* **Headers:** Standard JSON
