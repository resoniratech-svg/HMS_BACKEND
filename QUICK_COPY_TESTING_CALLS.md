# One-Click Postman Testing Reference (Ready to Run)

> **Base URL:** `http://localhost:3000`  
> **Auth Header required for all requests:** `Authorization: Bearer <token>`  
> *(Run Request 0 first to copy the token)*

---

## 0. Authentication (Get Bearer Token)

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/auth/login
```

### JSON Body (1-Click Copy):
```json
{
  "emailOrMobile": "accounts.executive@hospital.local",
  "password": "Password123!"
}
```

---

## 1. Submit Aarogyasri Biometric Pre-Authorization Request

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/payer-cases/scheme/77aa66bb-1234-4567-89ab-cdef01234567/preauth
```

### JSON Body (1-Click Copy):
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

> **Expected Response:** `200 OK` with `"status": "preauth_submitted"`.

---

## 2. Create Corporate Credit Patient Encounter Case

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/cases
```

### JSON Body (1-Click Copy):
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

> **Expected Response:** `201 Created` with `"caseType": "corporate"`, `"status": "approved"`.

---

## 3. Generate Consolidated Monthly Corporate Invoice

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/invoices
```

### JSON Body (1-Click Copy):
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

> **Expected Response:** `201 Created` with `"invoiceNo": "PINV-..."`, `"status": "draft"`.

---

## 4. Record Bulk Corporate Remittance with Section 194J TDS

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/corporate/invoices/67c0c3d4-4d79-49bd-a466-81c8b13ffb5d/payment
```

### JSON Body (1-Click Copy):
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

> **Expected Response:** `200 OK` with `"status": "part_paid"` (Credit = ₹18,000 + ₹2,000 TDS = ₹20,000).

---

## 5. Cash Disbursement Limit — Section 40A(3) Compliance

### Option 5A: Statutory Rejection Test (Negative Validation)
> **Goal:** Verify that the system legally **blocks** cash payments exceeding ₹10,000 as mandated by Indian Income Tax Act Sec 40A(3).

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out
```

### JSON Body (Negative Test — Expects 400 Bad Request):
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

> **Expected Response:** `400 Bad Request` with code `"SEC_40A3_CASH_LIMIT_EXCEEDED"`.

---

### Option 5B: Valid Compliant Cash Payment (Success Test)
> **Goal:** Creates a valid payment voucher under the ₹10,000 statutory limit.

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/payments-out
```

### JSON Body (Success Test — Expects 201 Created):
```json
{
  "payeeType": "supplier",
  "payeePartyId": "b7360695-e56a-4f0e-ae44-e212af48cfaf",
  "gross": 8000,
  "tdsSection": "194C",
  "tdsAmount": 0,
  "net": 8000,
  "mode": "cash",
  "notes": "Compliant cash payment under statutory Sec 40A(3) Rs. 10,000 threshold"
}
```

> **Expected Response:** `201 Created` with `"voucherNo": "VCH-..."`, `"status": "approved"`.

---

## 6. Enforce Month Close Fiscal Lock (Immutable Ledger)

### Option 6A: Close & Lock Month (Success Test)
> **Goal:** Close and lock open financial month `2026-09`.

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/month-close/lock
```

### JSON Body (Success Test — Expects 200 OK):
```json
{
  "month": "2026-09",
  "notes": "September 2026 statutory accounts closed & locked following internal audit"
}
```

> **Expected Response:** `200 OK` with `"message": "Financial month 2026-09 has been successfully closed and locked."`.

---

### Option 6B: Immutability / Double-Locking Rejection Test (Negative Validation)
> **Goal:** Verify that once month `2026-09` is locked, any subsequent attempt to re-lock or edit it is strictly rejected.

### Method:
`POST`

### URL (1-Click Copy):
```text
http://localhost:3000/api/v1/hospital/accounts/month-close/lock
```

### JSON Body (Immutability Test — Expects 409 Conflict):
```json
{
  "month": "2026-09",
  "notes": "Test idempotency / double locking protection"
}
```

> **Expected Response:** `409 Conflict` with code `"MONTH_ALREADY_CLOSED"`, `"message": "Financial month 2026-09 is already closed and locked."`.
