# Postman Testing Guide — HR Portal Backend

A step-by-step testing and manual verification guide for QA engineers, frontend teams, and API consumers interacting with the **Hospital HR Portal** and **Staff Self-Service** APIs.

---

## 1. Environment & Global Variables

Create a Postman Environment named `HMS-Hospital-HR` with the following variables:

| Variable Name | Initial Value | Description |
|---|---|---|
| `baseUrl` | `http://localhost:3000/api/v1` | Base API Gateway URL |
| `hospitalAdminToken` | `""` | JWT token for Hospital Admin / HR Executive |
| `rosterManagerToken` | `""` | JWT token for Roster Manager |
| `payrollOfficerToken` | `""` | JWT token for Payroll Officer |
| `staffDoctorToken` | `""` | JWT token for Doctor (Self-Service) |
| `staffNurseToken` | `""` | JWT token for Nurse (Self-Service) |
| `deviceKey` | `"biometric-secret-key-123"` | Biometric punch machine API key |
| `employeeId` | `""` | Stored active employee UUID |
| `shiftId` | `""` | Stored scheduled shift UUID |
| `openingId` | `""` | Stored job opening UUID |
| `candidateId` | `""` | Stored job candidate UUID |
| `payrollRunId` | `""` | Stored monthly payroll run UUID |
| `payslipId` | `""` | Stored payslip UUID |

---

## 2. Authentication & Context Setup

### Step 1: Login as Hospital Admin
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
  ```json
  {
    "email": "admin@hospital.local",
    "password": "Password123!"
  }
  ```
- **Tests Script (Postman):**
  ```javascript
  const res = pm.response.json();
  pm.expect(pm.response.code).to.equal(200);
  pm.environment.set("hospitalAdminToken", res.data.token || res.accessToken);
  ```

---

## 3. Workflow 1: Employee Lifecycle & Credentials

### Step 2: Create Employee Record
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/employees`
- **Headers:**
  - `Authorization: Bearer {{hospitalAdminToken}}`
  - `Content-Type: application/json`
- **Body:**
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
      "pan": "ABCPS1234F",
      "aadhaar": "123456789012",
      "pf_applicable": true,
      "esi_applicable": false
    },
    "bank": {
      "account_no": "987654321098",
      "ifsc": "HDFC0001234",
      "bank_name": "HDFC Bank"
    },
    "credentials": [
      {
        "id": "cred-1",
        "type": "medical_council",
        "reg_no": "MCI-45892",
        "council": "Medical Council of India",
        "expiry_date": "2028-12-31",
        "verified": false
      }
    ]
  }
  ```
- **Tests Script:**
  ```javascript
  const res = pm.response.json();
  pm.expect(pm.response.code).to.equal(201);
  pm.environment.set("employeeId", res.employee.id);
  ```

### Step 3: Verify Medical Council Credential
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/credentials/{{employeeId}}/verify`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body:**
  ```json
  {
    "credentialId": "cred-1"
  }
  ```
- **Expectation:** Status `200`, `verified: true`, synchronized with `users.profile.clinical`.

---

## 4. Workflow 2: Duty Roster & On-Call Scheduling

### Step 4: Schedule Morning Ward Shift
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/roster`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body:**
  ```json
  {
    "employeeId": "{{employeeId}}",
    "roleGroup": "doctor",
    "shiftName": "Cardiology Morning Ward",
    "dutyDate": "2026-12-10",
    "startsAt": "2026-12-10T08:00:00.000Z",
    "endsAt": "2026-12-10T16:00:00.000Z",
    "areaType": "ward",
    "periodKey": "2026-12"
  }
  ```
- **Expectation:** Status `201`, shift created in `draft` status.
- **Overlap Protection Test:** Submitting a conflicting shift for the same employee returns HTTP `400` / `409` and is physically blocked by PostgreSQL `btree_gist` exclusion constraint.

### Step 5: Publish Monthly Roster
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/roster/publish`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body:**
  ```json
  {
    "periodKey": "2026-12"
  }
  ```
- **Expectation:** Status `200`, all shifts transitioned to `status: "published"`.

---

## 5. Workflow 3: Biometric Attendance & Daily Processing

### Step 6: Ingest Biometric Device Punches
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/attendance/device-import`
- **Headers:**
  - `Content-Type: application/json`
  - `x-device-key: {{deviceKey}}`
- **Body:**
  ```json
  {
    "punches": [
      {
        "employeeCode": "EMP-2026-0001",
        "timestamp": "2026-12-10T07:55:00.000Z",
        "deviceType": "fingerprint"
      },
      {
        "employeeCode": "EMP-2026-0001",
        "timestamp": "2026-12-10T16:05:00.000Z",
        "deviceType": "fingerprint"
      }
    ]
  }
  ```
- **Expectation:** Status `200`, `importedCount: 2`.

### Step 7: Process Daily Attendance
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/attendance/process`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body:**
  ```json
  {
    "date": "2026-12-10"
  }
  ```
- **Expectation:** Status `200`, punch hours calculated, `status: "present"`.

---

## 6. Workflow 4: Monthly Payroll & Accounts Integration

### Step 8: Calculate Monthly Payroll Draft
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/payroll/calculate`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body:**
  ```json
  {
    "month": "2026-12-01"
  }
  ```
- **Tests Script:**
  ```javascript
  const res = pm.response.json();
  pm.expect(pm.response.code).to.equal(200);
  pm.environment.set("payrollRunId", res.payrollRun.id);
  ```

### Step 9: Submit Payroll Run for Approval
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/payroll/runs/{{payrollRunId}}/submit`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Expectation:** Status `200`, status set to `submitted_for_approval`.

### Step 10: Approve Payroll Run & Create Accounts PaymentOut
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/hr/payroll/runs/{{payrollRunId}}/approve`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Expectation:** Status `200`, status set to `approved`, creates `PaymentOut` record in Accounts.

---

## 7. Workflow 5: Staff Self-Service (`/me/hr`)

### Step 11: View Own Profile (Masked)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/hospital/me/hr/profile`
- **Headers:** `Authorization: Bearer {{staffDoctorToken}}`
- **Expectation:** PAN masked (`XXXXX1234F`), Bank account masked (`XXXXXXXX1098`).

### Step 12: Web Attendance Punch (Check-In)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/hospital/me/hr/attendance/punch`
- **Headers:** `Authorization: Bearer {{staffDoctorToken}}`
- **Body:**
  ```json
  {
    "punchType": "in",
    "method": "web",
    "latitude": 12.9716,
    "longitude": 77.5946
  }
  ```
- **Expectation:** Status `201`, punch recorded.

### Step 13: Download Payslip PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/hospital/me/hr/payslips/{{payslipId}}/pdf`
- **Headers:** `Authorization: Bearer {{staffDoctorToken}}`
- **Expectation:** Status `200`, `Content-Type: application/pdf`.

---

## 8. Workflow 6: Analytical Reports & Excel Exports

### Step 14: Download Headcount Report (.xlsx)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/hospital/hr/reports/headcount?format=xlsx`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Expectation:** Status `200`, `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.

### Step 15: Download Statutory Summary Report (.xlsx)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/hospital/hr/reports/statutory-summary?month=2026-12&format=xlsx`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Expectation:** Status `200`, binary spreadsheet stream containing EPF, ESIC, PT, and TDS wage summaries.
