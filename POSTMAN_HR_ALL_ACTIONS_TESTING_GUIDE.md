# Postman Testing Guide — All HR Actions (Ready to Copy)

> **Base URL:** `http://localhost:3000` (or Postman variable `{{baseUrl}}`)  
> **Auth Header:** `Authorization: Bearer <token>` (obtained from Request 0.1)  
> **Direct IDs:** All URLs and request payloads contain real, direct database UUIDs pre-staged in PostgreSQL. Copy and paste them directly into Postman without replacing any placeholders.

### 📌 Live Staged Database IDs Quick Reference
| Entity | Live Database ID | Notes |
|---|---|---|
| **Primary Doctor Employee** | `b6a8983f-71b3-4909-a3f8-1c4de9ef81f7` | Dr. Sunita Sharma (Cardiology) |
| **Colleague Employee** | `b3af8df9-2026-4260-b26f-858fbaa33f22` | Colleague for shift swap / cover |
| **System User ID** | `be90fd01-2675-4b63-9def-cc295b13ea33` | Used for `link-user` |
| **Primary Roster Shift** | `56982136-5344-47cb-87bf-5c18a5e943a3` | Assigned to Doctor Employee |
| **Target Swap Shift** | `a30120ed-b357-43fb-beda-a88b065732c9` | Assigned to Colleague Employee |
| **Attendance (Request Regularise)** | `373efa06-6bf3-4795-b430-22a414b9c653` | Unlocked attendance record |
| **Attendance (Decide Regularise)** | `0a95dd86-faa3-49b3-a297-0409cbe49a8d` | Attendance with pending regularisation |
| **Leave Request** | `62d5a964-ad05-42eb-a9d6-a9e392705557` | Pending CL leave request |
| **Payroll Run** | `fbbda62a-0ca4-4ada-9c56-b744c80cb835` | November 2026 computed payroll run |
| **Payslip** | `00c964da-4c18-420d-8d61-4416b56ad868` | Payslip for adjustment & PDF download |
| **Salary Advance** | `7654178b-0e5b-4e9c-a4ca-1dad0c4076fb` | Active advance for approval & disbursement |
| **Job Opening** | `3ea236a3-f43e-4f05-93fc-4ed6bce57c88` | RMO (ICU) active opening |
| **Candidate** | `22c3ac3a-bd01-415e-af84-80f07b5b9134` | Dr. Vivek Menon (Applicant) |
| **Bank Account Code / Item** | `HDFC-CURRENT-01` / `99aa88bb-1234-4567-89ab-cdef01234567` | F&F settlement payout account |

---

## 0. HR Authentication & Session Setup

### 0.1 Title:
```text
Login as Hospital Admin / HR Executive
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/auth/login
```

### Headers:
```http
Content-Type: application/json
```

### JSON Body:
```json
{
  "email": "admin@hospital.local",
  "password": "Password123!"
}
```

> *(Note: Accepts both `"email"` and `"emailOrMobile"`)*

### Postman Test Script (Auto-sets Token):
```javascript
const res = pm.response.json();
if (res.data && res.data.accessToken) {
    pm.environment.set("token", res.data.accessToken);
}
```

---

### 0.2 Title:
```text
Refresh HR Auth Token
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/auth/refresh
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 0.3 Title:
```text
Get Current Authenticated HR User Info
```

> 💡 **Notice:** If you receive `401 Unauthorized: Token expired or invalid`, simply run **0.1 Login HR Admin** to refresh your `{{token}}`!

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/auth/me
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 0.4 Title:
```text
Logout HR Session
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/auth/logout
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

## 1. HR Executive Dashboard & KPIs

### 1.1 Title:
```text
Get HR Dashboard Overview
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/dashboard
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 1.2 Title:
```text
Get HR Metric KPI Breakdown
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/dashboard/summary
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 2. Employee Management & Full Lifecycle

### 2.1 Title:
```text
List Employees with Filters
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees?page=1&limit=20&status=active&department=Cardiology
```

> **Department Filter:** Supports both department name (e.g. `department=Cardiology`) and department UUID (e.g. `department=1dfab4ba-ba09-4624-b475-c08de2c961af`). Both return `200 OK`.

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 2.2 Title:
```text
Create New Employee Record (Full KYC, Salary & Credentials)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "fullName": "Dr. Sunita Sharma",
  "gender": "female",
  "dob": "1988-06-15",
  "mobile": "9876543210",
  "email": "dr.sunita@hospital.local",
  "job": {
    "role_code": "doctor",
    "department": "Cardiology",
    "designation": "Consultant Cardiologist",
    "employment_type": "permanent",
    "probation_months": 6
  },
  "salary": {
    "ctc": 1800000,
    "basic": 75000,
    "hra": 37500,
    "special_allowance": 37500
  },
  "statutory": {
    "pan": "ABCPS1234F"
  }
}
```

> *(Note: `"salary"` accepts either an object `{ "ctc": 1800000, ... }` or an array `[{ "ctc": 1800000, ... }]`)*

---

### 2.3 Title:
```text
Confirm Bulk Employee Import Staging
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/import/confirm
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "importId": "imp10101-2222-3333-4444-555555555555"
}
```

> *(Note: Accepts either `"importBatchId"` or `"importId"`)*

---

### 2.4 Title:
```text
Get Single Employee Detail
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 2.5 Title:
```text
Update Employee Profile & Job Details
```

### Method:
`PUT`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "fullName": "Dr. Sunita Sharma",
  "mobile": "9876543211",
  "email": "dr.sunita.sharma@hospital.local",
  "job": {
    "designation": "Senior Consultant Cardiologist",
    "department": "Cardiology"
  }
}
```

---

### 2.6 Title:
```text
View Decrypted Protected Statutory & Bank Fields (AES-256-GCM)
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/protected
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 2.7 Title:
```text
Update Protected Statutory & Bank Details
```

### Method:
`PUT`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/protected
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Correcting bank account details as requested by employee",
  "bank": {
    "account_no": "987654321098",
    "ifsc": "HDFC0001234",
    "bank": "HDFC Bank",
    "holder_name": "Dr. Sunita Sharma",
    "branch": "Main Branch"
  },
  "statutory": {
    "pan": "ABCPS1234F",
    "aadhaar": "123456789012"
  }
}
```

---

### 2.8 Title:
```text
Add / Attach Employee Identity Document
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/documents
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "title": "Medical Degree Certificate",
  "type": "degree_certificate",
  "fileUrl": "https://storage.hms.local/hr/docs/degree_e1010101.pdf"
}
```

---

### 2.9 Title:
```text
Link Existing User Account to Employee Record
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/link-user
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "userId": "be90fd01-2675-4b63-9def-cc295b13ea33"
}
```

---

### 2.10 Title:
```text
Submit Login Request to Admin for Account Provisioning
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/e95b5282-96f0-4dd2-a943-559c16f855e8/login-request
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "role": "doctor",
  "subRole": "specialist",
  "email": "dr.sunita@hospital.local"
}
```

---

### 2.11 Title:
```text
Submit Role Change Request to Admin
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/change-request
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "newRole": "doctor",
  "newSubRole": "department_head",
  "reason": "Promoted to Head of Cardiology Department"
}
```

---

### 2.12 Title:
```text
View Employee Clinical Referrals History
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/referrals?from=2026-01-01&to=2026-11-30
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 3. Professional Credentials, Licenses & Trainings

### 3.1 Title:
```text
List Hospital-Wide Credentials & Expiring Licenses Registry
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/credentials?status=expiring30&page=1&limit=50
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 3.2 Title:
```text
Add Medical Council Credential to Employee
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/credentials
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "type": "medical_council",
  "reg_no": "DMC-90812",
  "council": "Delhi Medical Council",
  "expiry_date": "2029-12-31"
}
```

> *(Note: Accepts both snake_case `"reg_no"` / `"expiry_date"` and camelCase `"regNo"` / `"expiryDate"`)*

---

### 3.3 Title:
```text
Update Credential Details
```

### Method:
`PUT`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/credentials/c51acf98-a102-4a48-b4bb-f99448276124
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "regNo": "MCI-45892-R",
  "expiryDate": "2030-12-31"
}
```

---

### 3.4 Title:
```text
Verify Professional Credential (Primary Source Verification)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/credentials/c51acf98-a102-4a48-b4bb-f99448276124/verify
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "verified": true,
  "notes": "Verified directly via State Medical Council register portal"
}
```

---

### 3.5 Title:
```text
Direct Credential Verification by Employee ID
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/credentials/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/verify
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "credentialId": "c51acf98-a102-4a48-b4bb-f99448276124",
  "verified": true,
  "remarks": "Direct verification accepted"
}
```

---

### 3.6 Title:
```text
Log Mandatory Training Course (BLS/ACLS/Fire Safety)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/employees/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/trainings
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "name": "Advanced Cardiac Life Support (ACLS)",
  "trainer": "American Heart Association",
  "completedAt": "2026-11-10",
  "validTill": "2028-11-10",
  "certificateUrl": "https://storage.hms.local/hr/certs/acls_doc.pdf"
}
```

---

### 3.7 Title:
```text
Track Due & Overdue Mandatory Trainings
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/trainings/due?days=60&status=all
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 4. Shift Rostering & Scheduling (Rule Engine & Staffing)

### 4.1 Title:
```text
List Roster Shifts with Filters
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster?from=2026-11-01&to=2026-11-30&areaType=icu&status=all
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 4.2 Title:
```text
Create Single Roster Shift
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "roleGroup": "doctor",
  "dutyDate": "2026-11-20",
  "shiftName": "Morning Shift",
  "startsAt": "2026-11-20T08:00:00.000Z",
  "endsAt": "2026-11-20T16:00:00.000Z",
  "areaType": "icu",
  "status": "draft"
}
```

---

### 4.3 Title:
```text
Pre-flight Shift Validation Check (11-Rule Staffing Engine)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/check
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "roleGroup": "doctor",
  "dutyDate": "2026-11-21",
  "startsAt": "2026-11-21T20:00:00.000Z",
  "endsAt": "2026-11-22T08:00:00.000Z",
  "areaType": "icu"
}
```

---

### 4.4 Title:
```text
AI/Engine Suggest Eligible Candidates for Uncovered Gap
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/suggest
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "roleGroup": "doctor",
  "startsAt": "2026-11-22T08:00:00.000Z",
  "endsAt": "2026-11-22T16:00:00.000Z",
  "areaType": "icu",
  "limit": 5
}
```

---

### 4.5 Title:
```text
Batch Create Roster Shifts
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/batch
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "shifts": [
    {
      "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
      "roleGroup": "doctor",
      "dutyDate": "2026-11-24",
      "shiftName": "Morning Shift",
      "startsAt": "2026-11-24T08:00:00.000Z",
      "endsAt": "2026-11-24T16:00:00.000Z",
      "areaType": "icu",
      "status": "draft"
    }
  ]
}
```

---

### 4.6 Title:
```text
Replicate Prior Period Roster to Next Period
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/replicate
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "sourceFrom": "2026-11-01",
  "sourceTo": "2026-11-07",
  "targetFrom": "2026-11-08",
  "roleGroup": "doctor",
  "areaType": "icu",
  "status": "draft"
}
```

---

### 4.7 Title:
```text
Publish Draft Roster Shifts
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/publish
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "from": "2026-11-01",
  "to": "2026-11-30"
}
```

---

### 4.8 Title:
```text
Update Roster Shift
```

### Method:
`PUT`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/56982136-5344-47cb-87bf-5c18a5e943a3
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "shiftType": "evening",
  "startTime": "16:00",
  "endTime": "00:00"
}
```

---

### 4.9 Title:
```text
Delete / Cancel Roster Shift
```

### Method:
`DELETE`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/56982136-5344-47cb-87bf-5c18a5e943a3
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for DELETE)
```

---

### 4.10 Title:
```text
Request Shift Swap
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/swaps
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "myShiftId": "56982136-5344-47cb-87bf-5c18a5e943a3",
  "targetShiftId": "a30120ed-b357-43fb-beda-a88b065732c9",
  "reason": "Personal medical emergency"
}
```

---

### 4.11 Title:
```text
Decide / Approve Shift Swap Request
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/swaps/8554aa92-c767-4aec-86e4-69acc29445b2/decide
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "approved": true,
  "notes": "Approved by Roster Manager"
}
```

---

### 4.12 Title:
```text
Mark Shift Absent with Alert
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/56982136-5344-47cb-87bf-5c18a5e943a3/absent
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Unplanned medical absence",
  "notifyManager": true
}
```

---

### 4.13 Title:
```text
Assign Emergency Replacement for Absent Shift
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/56982136-5344-47cb-87bf-5c18a5e943a3/replace
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "replacementEmployeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "reason": "Emergency cover assignment"
}
```

---

### 4.14 Title:
```text
Get Department Shift Coverage View
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/coverage?from=2026-11-16&to=2026-11-22&areaType=icu
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 4.15 Title:
```text
Get Live Staff On Duty Now
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/roster/on-duty-now
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 5. On-Call Rota Management

### 5.1 Title:
```text
Real-time Emergency On-Call Lookup for Doctors / Specialists
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/oncall/now?speciality=Cardiology
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 5.2 Title:
```text
List On-Call Rota Schedules
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/oncall?from=2026-11-01&to=2026-11-30&speciality=Cardiology
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 5.3 Title:
```text
Create On-Call Duty Shift
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/oncall
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "specialityCode": "Cardiology",
  "dutyDate": "2026-11-20",
  "startsAt": "2026-11-20T18:00:00.000Z",
  "endsAt": "2026-11-21T08:00:00.000Z",
  "dutyKind": "on_call",
  "shiftName": "Cardiology On-Call Rota"
}
```

---

## 6. Biometric Attendance & Regularisation

### 6.1 Title:
```text
Biometric Device Punch Import (Webhook / Bulk Upload)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/device-import
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "punches": [
    {
      "employeeCode": "DOC-CARD-008",
      "punchTime": "2026-11-16T08:02:15.000Z",
      "direction": "in",
      "deviceId": "BIO-GATE-MAIN-01"
    },
    {
      "employeeCode": "DOC-CARD-008",
      "punchTime": "2026-11-16T17:05:42.000Z",
      "direction": "out",
      "deviceId": "BIO-GATE-MAIN-01"
    }
  ]
}
```

---

### 6.2 Title:
```text
Run Daily Attendance Reconciliation Job
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/process-daily
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "date": "2026-11-16"
}
```

---

### 6.3 Title:
```text
Manual Attendance Marking / Direct Adjustment
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/manual
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "workDate": "2026-11-16",
  "status": "present",
  "firstIn": "2026-11-16T08:00:00.000Z",
  "lastOut": "2026-11-16T17:00:00.000Z",
  "reason": "Manual punch adjustment authorized by HR"
}
```

---

### 6.4 Title:
```text
Request Attendance Regularisation for Missed Punch
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/373efa06-6bf3-4795-b430-22a414b9c653/regularise
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Biometric terminal network failure during morning punch",
  "requestedIn": "2026-11-16T08:00:00.000Z",
  "requestedOut": "2026-11-16T17:00:00.000Z",
  "requestedStatus": "present"
}
```

---

### 6.5 Title:
```text
Decide (Approve/Reject) Attendance Regularisation
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/0a95dd86-faa3-49b3-a297-0409cbe49a8d/regularise/decide
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "approved": true,
  "notes": "Verified against ward logbook"
}
```

---

### 6.6 Title:
```text
Month-End Attendance Lock for Payroll Freezing
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/lock
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "month": "2026-11",
  "comments": "Attendance locked for November payroll calculation"
}
```

---

### 6.7 Title:
```text
Month-End Attendance Unlock with Audit Reason
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/unlock
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "month": "2026-11",
  "reason": "Emergency adjustment required for OT surgical team overtime hours"
}
```

---

### 6.8 Title:
```text
List Attendance Records
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance?fromDate=2026-11-01&toDate=2026-11-30&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 6.9 Title:
```text
Get Monthly Attendance Summary for Payroll
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/attendance/summary?month=2026-11
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 7. Leave Management & Policy Rules

### 7.1 Title:
```text
Get Employee Leave Balances (CL, SL, EL)
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/leave/balances/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 7.2 Title:
```text
Apply for Leave on Behalf of Employee
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/leave/apply
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "leaveType": "CL",
  "fromDate": "2026-11-25",
  "toDate": "2026-11-26",
  "reason": "Family function"
}
```

---

### 7.3 Title:
```text
List Leave Requests with Filters
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/leave?status=pending&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 7.4 Title:
```text
Get Leave Request by ID
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/leave/62d5a964-ad05-42eb-a9d6-a9e392705557
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 7.5 Title:
```text
Approve or Reject Leave Request
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/leave/62d5a964-ad05-42eb-a9d6-a9e392705557/decide
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "approved",
  "comment": "Eligible leave balance verified, approved by HR"
}
```

---

### 7.6 Title:
```text
Cancel Leave Application
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/leave/62d5a964-ad05-42eb-a9d6-a9e392705557/cancel
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Employee requested cancellation to attend scheduled patient surgeries"
}
```

---

## 8. Payroll Processing, Statutory Compliance & Salary Advances

### 8.1 Title:
```text
Compute / Recalculate Monthly Payroll Run
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/compute
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "month": "2026-11"
}
```

---

### 8.2 Title:
```text
List Monthly Payroll Runs
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.3 Title:
```text
Get Payroll Run Detail & Aggregate Breakdown
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.4 Title:
```text
Decide (Approve / Reject) Draft Payroll Run
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/decide
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "approved": true,
  "comment": "Approved by Finance and HR Controller"
}
```

---

### 8.5 Title:
```text
Handover Approved Payroll Run to Accounts (Creates PaymentOut)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/handover-accounts
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "mode": "bank_transfer",
  "bankAccountCode": "HDFC-MAIN-001"
}
```

---

### 8.6 Title:
```text
Mark Payroll Run Paid Post-Disbursement
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/mark-paid
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 8.7 Title:
```text
Release Payslips for Employee Access (Dual Control Release)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/release-payslips
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 8.8 Title:
```text
Export Bank Transfer Sheet CSV for Corporate Salary Credit
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/bank-export
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.9 Title:
```text
Export Statutory Returns CSV (EPFO ECR / ESIC / PT / TDS 24Q)
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/statutory-export?type=epfo
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.10 Title:
```text
Request Salary Advance for Employee
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/advances
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "amount": 25000,
  "recoveryMonths": 3,
  "reason": "Medical emergency in family"
}
```

---

### 8.11 Title:
```text
List Salary Advance Applications
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/advances?status=pending&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.12 Title:
```text
Approve Salary Advance Request
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/advances/7654178b-0e5b-4e9c-a4ca-1dad0c4076fb/approve
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "approved": true,
  "notes": "Approved against salary entitlement"
}
```

---

### 8.13 Title:
```text
Disburse Approved Salary Advance
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/advances/7654178b-0e5b-4e9c-a4ca-1dad0c4076fb/disburse
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 8.14 Title:
```text
List Payslips for a Payroll Run
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/runs/fbbda62a-0ca4-4ada-9c56-b744c80cb835/payslips?page=1&limit=50
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.15 Title:
```text
Pre-approval Adjustment on Payslip
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/payslips/00c964da-4c18-420d-8d61-4416b56ad868/adjust
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "adjustments": [
    {
      "component": "special_allowance",
      "amount": 2500,
      "type": "addition",
      "reason": "Night on-call duty incentive"
    }
  ]
}
```

---

### 8.16 Title:
```text
Get Single Payslip Detail
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/payslips/00c964da-4c18-420d-8d61-4416b56ad868
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 8.17 Title:
```text
Download / Stream Payslip PDF
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/payroll/payslips/00c964da-4c18-420d-8d61-4416b56ad868/pdf
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 9. Recruitment & Hiring Pipeline

### 9.1 Title:
```text
Create Job Opening Requisition
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/openings
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "title": "Resident Medical Officer (ICU)",
  "departmentId": "1dfab4ba-ba09-4624-b475-c08de2c961af",
  "posts": 3,
  "employmentType": "permanent",
  "salaryRange": {
    "min": 60000,
    "max": 85000
  }
}
```

---

### 9.2 Title:
```text
List Job Openings with Filters
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/openings?status=open&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 9.3 Title:
```text
Get Job Opening by ID
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/openings/3ea236a3-f43e-4f05-93fc-4ed6bce57c88
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 9.4 Title:
```text
Update Job Opening Status / Details
```

### Method:
`PATCH`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/openings/3ea236a3-f43e-4f05-93fc-4ed6bce57c88
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "closed",
  "remarks": "All positions filled"
}
```

---

### 9.5 Title:
```text
Register New Job Candidate / Applicant
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "openingId": "3ea236a3-f43e-4f05-93fc-4ed6bce57c88",
  "fullName": "Dr. Amit Patel",
  "email": "dr.amit.patel@gmail.com",
  "mobile": "9812345678",
  "source": "referral",
  "resumeUrl": "https://storage.hms.local/recruitment/amit_patel_cv.pdf"
}
```

---

### 9.6 Title:
```text
List Candidates with Stage Filter
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates?openingId=3ea236a3-f43e-4f05-93fc-4ed6bce57c88&stage=interview
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 9.7 Title:
```text
Get Candidate Profile & Interview History
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 9.8 Title:
```text
Update Candidate Pipeline Stage
```

### Method:
`PUT`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/stage
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "stage": "interview_scheduled",
  "notes": "Shortlisted for clinical interview panel"
}
```

---

### 9.9 Title:
```text
Schedule Candidate Interview
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/schedule-interview
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "round": "Technical Round 1",
  "interviewerUserId": "6fb85224-1934-4347-af30-e36d059b9e1f",
  "scheduledAt": "2026-11-20T14:30:00.000Z",
  "mode": "in_person",
  "locationOrLink": "Board Room 2"
}
```

---

### 9.10 Title:
```text
Submit Technical Interview Feedback
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/interview-feedback
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "round": "Technical Round 1",
  "rating": 9,
  "recommendation": "hire",
  "notes": "Strong clinical knowledge in critical care resuscitation"
}
```

---

### 9.11 Title:
```text
Make Formal Job Offer to Candidate
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/offer
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "ctc": 960000,
  "basic": 40000,
  "hra": 20000,
  "specialAllowance": 20000,
  "offeredDesignation": "Senior RMO (ICU)",
  "joiningDate": "2026-12-01",
  "probationMonths": 6
}
```

---

### 9.12 Title:
```text
Download Generated Formal Offer Letter PDF
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/offer-letter
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 9.13 Title:
```text
Download Official Appointment Letter PDF
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/appointment-letter
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 9.14 Title:
```text
Onboard Selected Candidate into Full Employee Record
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/hiring/candidates/22c3ac3a-bd01-415e-af84-80f07b5b9134/onboard
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "joiningDate": "2026-12-01",
  "role_code": "doctor",
  "department": "Critical Care",
  "designation": "Senior RMO (ICU)",
  "bankAccountNo": "12345678901234",
  "ifsc": "ICIC0000104",
  "pan": "BKPPA9081G",
  "aadhaar": "908123456789"
}
```

---

## 10. Separation, Clearances & Full & Final (F&F) Settlement

### 10.1 Title:
```text
List Employee Exit Cases
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits?status=in_notice
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 10.2 Title:
```text
Initiate Resignation / Exit Notice
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/initiate
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "b6a8983f-71b3-4909-a3f8-1c4de9ef81f7",
  "resignationDate": "2026-11-16",
  "lastWorkingDay": "2026-12-16",
  "reason": "Relocating abroad for higher medical studies",
  "noticePeriodDays": 30
}
```

---

### 10.3 Title:
```text
Check Open Clinical Responsibilities (Safety Rule G10)
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/responsibilities
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 10.4 Title:
```text
Get Exit Details & Clearance Checklist
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 10.5 Title:
```text
Update Exit Clearance Checklist Item (IT, Pharmacy, Accounts)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/checklist
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "itemKey": "it_clearance",
  "cleared": true,
  "notes": "Laptop, security badge, and hospital email deactivated"
}
```

---

### 10.6 Title:
```text
Calculate Full & Final (F&F) Settlement
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/settlement
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "lastWorkingDay": "2026-12-16",
  "encashableLeaveDays": 12,
  "gratuityApplicable": true
}
```

---

### 10.7 Title:
```text
Settle F&F and Handover to Accounts (Payment Voucher)
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/settle-handover
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "mode": "bank_transfer",
  "bankAccountCode": "HDFC-CURRENT-01",
  "bankAccountId": "99aa88bb-1234-4567-89ab-cdef01234567",
  "paymentDueDate": "2026-12-20",
  "remarks": "F&F settlement approved for payout"
}
```

---

### 10.8 Title:
```text
Trigger Automated Exit Deactivations Job
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/process-deactivations
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 10.9 Title:
```text
Download Official Experience Certificate PDF
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/experience-letter
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 10.10 Title:
```text
Download Official Relieving Order PDF
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/exits/b6a8983f-71b3-4909-a3f8-1c4de9ef81f7/relieving-letter
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 11. Statutory & Management HR Reports

### 11.1 Title:
```text
Get Headcount & Attrition Management Report
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/reports/headcount
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 11.2 Title:
```text
Get Attendance, Lateness & Overtime Analytics Report
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/reports/attendance-overtime?month=2026-11
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 11.3 Title:
```text
Get Annual Leave Utilization & Encashment Liability Report
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/reports/leave-utilization?year=2026
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 11.4 Title:
```text
Get Statutory Returns Compliance Summary Report (PF, ESI, PT, TDS)
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/reports/statutory-summary?financialYear=2026-2027
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

## 12. Hospital HR Policies & Settings

### 12.1 Title:
```text
Get Hospital HR Policy Settings
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/settings
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 12.2 Title:
```text
Update Hospital HR Policy Settings
```

### Method:
`PUT`

### URL:
```text
http://localhost:3000/api/v1/hospital/hr/settings
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "workingHoursPerDay": 8,
  "overtimeMultiplier": 1.5,
  "lateGraceMinutes": 15,
  "biometricAttendanceEnabled": true,
  "providentFundRate": 12,
  "esiRate": 0.75
}
```

---

## 13. Staff Self-Service (`/me/hr`)

### 13.1 Title:
```text
Get Self Profile & Compensation Summary
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/profile
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.2 Title:
```text
Get My Published Duty Roster
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/roster?from=2026-11-01&to=2026-11-30
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.3 Title:
```text
View My Shift Swap Requests
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/roster/swaps
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.4 Title:
```text
Apply for Shift Swap with Colleague
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/roster/swaps
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "myShiftId": "56982136-5344-47cb-87bf-5c18a5e943a3",
  "colleagueShiftId": "a30120ed-b357-43fb-beda-a88b065732c9",
  "reason": "Personal conflict"
}
```

---

### 13.5 Title:
```text
View My Leave Balances
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/leave/balances
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.6 Title:
```text
Submit Self Leave Application
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/leave/apply
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "leaveType": "casual",
  "startDate": "2026-11-28",
  "endDate": "2026-11-29",
  "reason": "Personal work"
}
```

---

### 13.7 Title:
```text
View My Monthly Attendance & Clocking Records
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/attendance?month=2026-11
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.8 Title:
```text
Clock In / Clock Out Web Punch
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/attendance/punch
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "direction": "in",
  "location": "Hospital Ward 3"
}
```

---

### 13.9 Title:
```text
List My Released Payslips
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/payslips
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.10 Title:
```text
Download My Payslip PDF
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/payslips/00c964da-4c18-420d-8d61-4416b56ad868/pdf
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.11 Title:
```text
Submit My Resignation
```

### Method:
`POST`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/resignation
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Pursuing academic fellowship abroad",
  "intendedLastDay": "2026-12-31"
}
```

---

### 13.12 Title:
```text
Download My Experience Letter
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/letters/experience
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.13 Title:
```text
Download My Relieving Letter
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/letters/relieving
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```

---

### 13.14 Title:
```text
Download My Appointment Letter
```

### Method:
`GET`

### URL:
```text
http://localhost:3000/api/v1/hospital/me/hr/letters/appointment
```

### Headers:
```http
Authorization: Bearer {{token}}
```

### JSON Body:
```text
(No Body for GET)
```
