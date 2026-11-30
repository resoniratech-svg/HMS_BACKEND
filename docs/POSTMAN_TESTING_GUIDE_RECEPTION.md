# Receptionist Portal — Complete Postman Testing Guide

This comprehensive Postman guide covers **every module and operational endpoint** of the Multi-Tenant Hospital Management System (HMS) Receptionist Portal & Shared Clinical Core Backend API. It guides front-desk verification step-by-step from patient intake to billing, cash drawers, admissions, bed turnaround, and shift reports.

---

## 1. Postman Environment Setup

Create or update an environment in Postman named `HMS Receptionist` with the following variables:

| Variable | Initial / Current Value | Description |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | Host and Port of the HMS Backend API Server |
| `receptionistToken` | *(Auto-saved after Receptionist Login)* | JWT Access Token for Receptionist / Front Desk |
| `hospitalAdminToken`| *(Auto-saved after Admin Login)* | JWT Access Token for Hospital Admin |
| `counterId` | *(UUID from counter location)* | Active Front-Desk Cash Counter ID |
| `ledgerId` | *(UUID from opened cash ledger)* | Active Shift Drawer Cash Ledger ID |
| `patientId` | *(UUID from registered patient)* | Active Patient Record ID |
| `patientNo` | *(e.g. UHID-2026-000001)* | System-generated Unique Patient Identifier (UHID) |
| `encounterId` | *(UUID from OPD visit / Admission)* | Active Encounter Record ID |
| `appointmentId` | *(UUID from booked appointment)* | Scheduled Appointment Encounter ID |
| `doctorId` | *(UUID from doctor user)* | Active Doctor User ID |
| `departmentId` | *(UUID from clinical department)* | Clinical Department ID |
| `bedId` | *(UUID from bed location)* | Target Bed Location ID |
| `orderId` | *(UUID from diagnostic service order)* | Diagnostic Order ID |
| `billId` | *(UUID from generated bill)* | Outpatient or Inpatient Bill ID |
| `paymentId` | *(UUID from receipt/deposit/refund)* | Payment Transaction ID |
| `couponCode` | *(e.g. CPN-000001)* | Valid Promo / Referral Coupon Code |

### Standard Request Headers
For all protected front-desk API requests:
```http
Authorization: Bearer {{receptionistToken}}
Content-Type: application/json
```

---

## Table of Contents
1. [Authentication & Profile](#1-authentication--profile)
2. [Module 1: Front Desk Operational Dashboard](#2-module-1-front-desk-operational-dashboard)
3. [Module 2: Patient Registration & EMPI](#3-module-2-patient-registration--empi)
4. [Module 3: Doctor Schedules & Appointments](#4-module-3-doctor-schedules--appointments)
5. [Module 4: Queue & Token Engine](#5-module-4-queue--token-engine)
6. [Module 5: Counter Billing (OPD, Lab/Rad Orders, IPD)](#6-module-5-counter-billing-opd-labrad-orders-ipd)
7. [Module 6: Counter Cash Ledger & Shift Drawer Operations](#7-module-6-counter-cash-ledger--shift-drawer-operations)
8. [Module 7: Coupons & Referral Promotions](#8-module-7-coupons--referral-promotions)
9. [Module 8: Admissions, Live Bed Board & Discharge Desk](#9-module-8-admissions-live-bed-board--discharge-desk)
10. [Module 9: Emergency Desk, Pre-Alerts & Police MLC](#10-module-9-emergency-desk-pre-alerts--police-mlc)
11. [Module 10: Operational Reports & Excel Export](#11-module-10-operational-reports--excel-export)

---

# 1. Authentication & Profile

### 1.1 Receptionist User Login
- **Title:** Receptionist Sign-in
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "reception@citycare.org",
  "password": "StaffSecurePass#2026"
}
```
*Save returned `data.accessToken` to `receptionistToken`.*

---

### 1.2 Inspect Active Staff Profile
- **Title:** Get Current Front-Desk User Profile
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/me`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

# 2. Module 1: Front Desk Operational Dashboard

### 2.1 Fetch Real-time Reception Dashboard
- **Title:** Get Executive Front-Desk KPI Overview
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/dashboard`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
*Returns:* Today's appointments breakdown, live waiting queues per doctor, walk-ins count, unpaid diagnostic orders, available beds by category, pending discharges, active shift cash drawer status, low deposit alerts, and emergency pre-alerts.

---

# 3. Module 2: Patient Registration & EMPI

### 3.1 Search Patients Before Registration (Rule 1)
- **Title:** Lookup Patient by Mobile or Name
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients/search?q=9876543210`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 3.2 Check Duplicate Patient Warning
- **Title:** Check Existing Record Duplication Score
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients/duplicate-check`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "mobile": "9876543210",
  "fullName": "Sunita Sharma",
  "gender": "female",
  "dob": "1992-05-14"
}
```

---

### 3.3 Quick Patient Registration
- **Title:** Rapid Front-Desk Patient Registration
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "title": "Mrs",
  "fullName": "Sunita Sharma",
  "gender": "female",
  "mobile": "9876543210",
  "city": "Hyderabad",
  "dob": "1992-05-14",
  "payer": {
    "type": "cash"
  },
  "referral": {
    "type": "self"
  }
}
```
*Save returned `data.id` to `patientId` and `data.patientNo` to `patientNo`.*

---

### 3.4 Full Patient Registration with Identity & Consents
- **Title:** Register Patient with Payer & Consents
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "title": "Mr",
  "fullName": "Rajesh Varma",
  "gender": "male",
  "mobile": "9848022338",
  "email": "rajesh.varma@example.com",
  "city": "Hyderabad",
  "dob": "1985-08-20",
  "bloodGroup": "B+",
  "address": {
    "line1": "Flat 402, Green Meadows",
    "district": "Hyderabad",
    "state": "Telangana",
    "pincode": "500034"
  },
  "idProof": {
    "type": "aadhaar",
    "number": "XXXX-XXXX-4589"
  },
  "payer": {
    "type": "insurance",
    "policyNo": "STAR-HLT-998822",
    "memberId": "MEM-004412"
  },
  "consents": [
    { "kind": "data_sharing", "given": true },
    { "kind": "marketing", "given": false }
  ]
}
```

---

### 3.5 Emergency Unknown Patient Registration
- **Title:** Register Unconscious Unknown Trauma Patient
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients/unknown`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "gender": "male",
  "approxAgeYears": 35,
  "broughtByName": "108 Ambulance EMT Ramesh",
  "broughtByContact": "+91-9988776655",
  "remarks": "Found unconscious near highway accident"
}
```

---

### 3.6 Newborn Patient Registration
- **Title:** Register Baby Linked to Mother
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients/newborn`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "motherPatientId": "{{patientId}}",
  "gender": "male",
  "birthWeightKg": 3.2,
  "dateOfBirth": "2026-10-10T08:30:00.000Z"
}
```

---

### 3.7 Merge Duplicate Records (Rule 15)
- **Title:** Merge Unknown Emergency Record into Primary Patient Record
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients/merge`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "primaryPatientId": "{{patientId}}",
  "duplicatePatientId": "<UNKNOWN_PATIENT_UUID>",
  "reason": "Patient regained consciousness and verified Aadhaar ID"
}
```

---

### 3.8 Generate Printable Patient Identification Card
- **Title:** Download Formatted Patient Card
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/patients/{{patientId}}/card`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

# 4. Module 3: Doctor Schedules & Appointments

### 4.1 Lookup Doctor Available Time Slots
- **Title:** Get Computed OPD Slots for Target Date
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/appointments/doctors/{{doctorId}}/slots?date=2026-10-12`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 4.2 Book OPD Consultation Appointment
- **Title:** Schedule Patient Appointment
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/appointments`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "patientId": "{{patientId}}",
  "departmentId": "{{departmentId}}",
  "doctorUserId": "{{doctorId}}",
  "scheduledAt": "2026-10-12T10:30:00.000Z",
  "slotMinutes": 15,
  "channel": "phone",
  "visitKind": "new",
  "notes": "Complaints of persistent chest pain and breathlessness"
}
```
*Save returned `data.id` to `appointmentId`.*

---

### 4.3 Reschedule Appointment
- **Title:** Move Appointment to New Slot
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/appointments/{{appointmentId}}`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "scheduledAt": "2026-10-12T11:00:00.000Z",
  "slotMinutes": 15,
  "reason": "Patient requested later slot due to travel delay"
}
```

---

### 4.4 Mark Patient Arrived at Front Desk
- **Title:** Check-in Arrived Appointment and Issue Token
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/appointments/{{appointmentId}}/arrive`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 4.5 Book Recurring Day-Care Series
- **Title:** Schedule Dialysis / Chemotherapy Recurring Sessions
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/appointments/series`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "patientId": "{{patientId}}",
  "departmentId": "{{departmentId}}",
  "doctorUserId": "{{doctorId}}",
  "startDate": "2026-10-15",
  "totalSessions": 6,
  "frequency": "alternate_days",
  "slotTime": "09:00:00"
}
```

---

# 5. Module 4: Queue & Token Engine

### 5.1 Register Walk-in OPD Visit
- **Title:** Create Walk-in Visit and Generate Token
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/queue/visits`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "patientId": "{{patientId}}",
  "departmentId": "{{departmentId}}",
  "doctorUserId": "{{doctorId}}",
  "visitKind": "new",
  "priority": "senior"
}
```
*Save returned `data.id` to `encounterId`.*

---

### 5.2 Fetch Live Queue for Doctor
- **Title:** View Active Waiting Queue
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/queue?doctorUserId={{doctorId}}`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 5.3 Queue Action: Call Next Patient
- **Title:** Call Next Waiting Patient into Doctor Chamber
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/queue/visits/{{encounterId}}/call-next`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 5.4 Queue Action: Move Patient to Another Doctor
- **Title:** Transfer Waiting Patient with Reason
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/queue/visits/{{encounterId}}/move`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "targetDoctorUserId": "<ANOTHER_DOCTOR_UUID>",
  "reason": "Original consultant called for emergency surgery in OT"
}
```

---

### 5.5 Public Waiting Area TV Screen Feed (Rule 2)
- **Title:** Fetch TV Screen Feed with Masked Patient Names
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/queue/public-display?departmentId={{departmentId}}`
*Public endpoint returning token numbers, room numbers, and masked names (`S***** S*****`) without diagnosis.*

---

# 6. Module 6: Counter Cash Ledger & Shift Drawer Operations

*(Note: Module 6 is operated prior to billing to establish an active cash drawer for Rule 6)*

### 6.1 Open Shift Cash Ledger
- **Title:** Start Shift Counter Drawer with Denominations
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/cash-ledgers/open`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "counterId": "{{counterId}}",
  "shiftName": "Morning Shift",
  "openingBalance": 2000,
  "openingDenoms": {
    "500": 2,
    "200": 3,
    "100": 4
  }
}
```
*Save returned `data.id` to `ledgerId`.*

---

### 6.2 Record Petty Cash Expenditure
- **Title:** Record Counter Minor Expense (e.g. Courier / Cleaning)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/cash-ledgers/{{ledgerId}}/expenditures`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "amount": 150,
  "categoryCode": "courier",
  "reason": "Urgent patient histopathology biopsy sample dispatch to reference lab",
  "paidTo": "DTDC Express Courier"
}
```

---

### 6.3 Inspect Live Shift Cash Drawer Status
- **Title:** Get Real-time Expected Cash in Hand
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/cash-ledgers/{{ledgerId}}`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 6.4 Close Shift Cash Ledger
- **Title:** Reconcile Physical Cash and Close Shift Drawer
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/cash-ledgers/{{ledgerId}}/close`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "countedClosing": 2850,
  "closingDenoms": {
    "500": 4,
    "200": 3,
    "100": 2,
    "50": 1
  },
  "differenceReason": "Exact count matches drawer transactions"
}
```

---

### 6.5 Generate Printable Shift Handover Register
- **Title:** Print Physical Shift Closing Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/cash-ledgers/{{ledgerId}}/print`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

# 7. Module 5: Counter Billing (OPD, Lab/Rad Orders, IPD)

### 7.1 Bill OPD Consultation with Free Follow-Up Check
- **Title:** Generate OPD Consultation Bill
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/opd-consultation`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "counterId": "{{counterId}}",
  "ledgerId": "{{ledgerId}}",
  "payment": {
    "splits": [
      { "mode": "cash", "amount": 500 }
    ]
  }
}
```
*Save returned `data.bill.id` to `billId`.*

---

### 7.2 Bill Diagnostic Orders & Release to Worklist (Rule 11)
- **Title:** Pay for Unpaid Diagnostic Orders and Release to Lab
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/order-services`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "counterId": "{{counterId}}",
  "ledgerId": "{{ledgerId}}",
  "orderIds": ["{{orderId}}"],
  "payment": {
    "splits": [
      { "mode": "upi", "amount": 800, "reference": "UPI/2026/994821" }
    ]
  }
}
```

---

### 7.3 IPD Admission Financial Estimate
- **Title:** Generate Printable IPD Cost Estimate
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/ipd/estimate`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "procedureName": "Laparoscopic Cholecystectomy",
  "expectedLosDays": 3,
  "roomCategory": "Private Room",
  "inclusions": "Surgeon fee, OT charges, 3 days room rent, basic nursing",
  "exclusions": "Extra pharmacy, high-end antibiotics, blood transfusion"
}
```

---

### 7.4 Collect Inpatient Advance Deposit
- **Title:** Record IPD Admission Advance Deposit
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/ipd/deposit`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "counterId": "{{counterId}}",
  "ledgerId": "{{ledgerId}}",
  "amount": 10000,
  "splits": [
    { "mode": "card", "amount": 10000, "reference": "HDFC-POS-88912" }
  ],
  "remarks": "Admission advance deposit collected as per policy"
}
```

---

### 7.5 Inspect Running IPD Bill & Deposit Balance
- **Title:** View Accumulated Stay Charges & Net Due
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/ipd/deposit-balance/{{encounterId}}`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 7.6 Settle Inpatient Final Bill at Discharge
- **Title:** Settle Inpatient Bill with Deposit Adjustment & Payer Split
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/ipd/final`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "counterId": "{{counterId}}",
  "ledgerId": "{{ledgerId}}",
  "applyDeposits": true,
  "payerApprovedAmount": 25000,
  "payment": {
    "splits": [
      { "mode": "upi", "amount": 3500, "reference": "UPI/2026/88123" }
    ]
  }
}
```

---

### 7.7 Generate Formatted Printable Invoice PDF / HTML
- **Title:** Download Final Bill Print Layout
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/billing/bills/{{billId}}/print?format=html`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

# 8. Module 7: Coupons & Referral Promotions

### 8.1 Validate Coupon Code Against Bill
- **Title:** Verify Coupon Eligibility & Discount Rate
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/coupons/validate`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "code": "{{couponCode}}",
  "patientId": "{{patientId}}",
  "service": "consultation",
  "billAmount": 1000
}
```

---

# 9. Module 8: Admissions, Live Bed Board & Discharge Desk

### 9.1 Live Visual Bed Board
- **Title:** Fetch Interactive Bed Board with Statuses
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/admissions/bed-board`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
*Returns:* All beds categorized by ward, occupancy status (`available`, `reserved`, `occupied`, `cleaning`, `blocked`), and bed features.

---

### 9.2 Inpatient Admission Intake
- **Title:** Admit Patient & Reserve Bed (available -> reserved)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/admissions`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "patientId": "{{patientId}}",
  "bedId": "{{bedId}}",
  "admissionType": "planned",
  "primaryConsultantUserId": "{{doctorId}}",
  "treatingDoctorUserId": "{{doctorId}}",
  "departmentId": "{{departmentId}}",
  "attendant": {
    "name": "Kishore Sharma",
    "relation": "Spouse",
    "mobile": "+91-9876500112"
  },
  "mlc": false
}
```

---

### 9.3 Ward Nurse Confirms Reception (reserved -> occupied)
- **Title:** Check-in Patient to Bed & Start Bed-Day Clock
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/admissions/beds/{{bedId}}/receive`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 9.4 Inpatient Ward / ICU Transfer
- **Title:** Execute Bed Transfer with Time-pro-rated Tariffs
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/admissions/transfers`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "targetBedId": "<NEW_ICU_BED_UUID>",
  "reason": "Post-operative monitoring requirement in Intensive Care Unit"
}
```

---

### 9.5 Release Bed at Discharge Desk (Rule 8 & 9)
- **Title:** Complete Discharge and Release Bed (occupied -> cleaning)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/admissions/discharges/{{encounterId}}/release-bed`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
*Requires bill to be settled or approved credit discharge. Transitions bed status to `cleaning` and automatically generates a terminal cleaning task.*

---

# 10. Module 9: Emergency Desk, Pre-Alerts & Police MLC

### 10.1 Log Incoming Ambulance Pre-Alert
- **Title:** Record Incoming Emergency Pre-Alert
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/emergency/pre-alerts`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "expectedAt": "2026-10-10T16:00:00.000Z",
  "caller": "108 Ambulance EMT",
  "ageGender": "Male ~45 years",
  "reason": "Severe head injury and multiple blunt trauma fractures"
}
```

---

### 10.2 Emergency Intake with Red Triage & Medico-Legal Case (MLC)
- **Title:** Rapid Emergency Registration (Treatment Never Waits)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/emergency/arrivals`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
- **Body (raw JSON):**
```json
{
  "triageLevel": "red",
  "mlc": true,
  "policeStation": "Banjara Hills Police Station",
  "pcNo": "PC-4412",
  "broughtByName": "Constable V. Rao",
  "broughtByContact": "+91-9440123456",
  "unknownPatient": {
    "gender": "male",
    "approxAgeYears": 45,
    "remarks": "Unconscious vehicular accident trauma"
  }
}
```

---

### 10.3 Generate Printable MLC Police Intimation Report
- **Title:** Print Statutory Police Intimation Notice
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/emergency/{{encounterId}}/mlc-print`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

# 11. Module 10: Operational Reports & Excel Export

### 11.1 Daily Counter Collection Register
- **Title:** Fetch Shift Collections Grouped by Mode
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/reports/collections`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 11.2 Export Daily Collection Register to Excel (.xlsx)
- **Title:** Download Financial Collections Spreadsheet
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/reports/collections/export`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 11.3 Hospital Bed Occupancy Census Snapshot
- **Title:** Get Real-time Occupancy Breakdown
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/reports/occupancy`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`

---

### 11.4 Discount & Concession Audit Register
- **Title:** Front-Desk Discount Audit Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reception/reports/discounts`
- **Headers:** `Authorization: Bearer {{receptionistToken}}`
