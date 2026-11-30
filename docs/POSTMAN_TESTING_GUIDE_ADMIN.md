# Hospital Admin Portal — Complete Postman Testing Guide

This comprehensive Postman guide covers **every module and operational endpoint** of the Multi-Tenant Hospital Management System (HMS) Hospital Admin Backend API. It includes normal workflows, permission checks, edge cases, and negative test cases.

---

## 1. Postman Environment Setup

Create an environment in Postman named `HMS Hospital Admin` with the following variables:

| Variable | Initial / Current Value | Description |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | Host and Port of the HMS Backend Server |
| `hospitalAdminToken` | *(Auto-saved after Admin Login)* | JWT Access Token for Hospital Administrator |
| `doctorToken` | *(Auto-saved after Doctor Login)* | JWT Access Token for Doctor |
| `receptionistToken`| *(Auto-saved after Staff Login)* | JWT Access Token for Receptionist / Front Desk |
| `branchId` | *(UUID from location branch)* | Active branch location ID |
| `wardId` | *(UUID from location ward)* | Active ward location ID |
| `bedId` | *(UUID from location bed)* | Active bed location ID |
| `departmentId` | *(UUID from departments)* | Active department ID |
| `doctorId` | *(UUID from doctor user)* | Doctor user ID |
| `receptionistId`| *(UUID from staff user)* | Receptionist user ID |
| `roleId` | *(UUID from roles)* | Role ID |
| `priceItemId` | *(UUID from price items)* | Price item ID |
| `approvalId` | *(UUID from approvals)* | Approval request ID |
| `couponId` | *(UUID from coupons)* | Coupon ID |
| `couponCode` | *(Generated coupon code)* | Coupon code |
| `complianceId` | *(UUID from compliance)* | Compliance record ID |
| `taskId` | *(UUID from tasks)* | Housekeeping / CAPA task ID |
| `mrdId` | *(UUID from mrd entries)* | MRD entry ID |
| `itemId` | *(UUID from store items)* | Store catalog item ID |
| `supplierId` | *(UUID from parties supplier)* | Supplier party ID |
| `poId` | *(UUID from purchase orders)* | Purchase Order document ID |
| `ticketId` | *(UUID from support tickets)* | Support ticket ID |

### Standard Request Headers
For all JSON requests:
```http
Authorization: Bearer {{hospitalAdminToken}}
Content-Type: application/json
```

---

## Table of Contents
1. [Authentication, Sessions & Forced Password Change](#1-authentication-sessions--forced-password-change)
2. [Setup Wizard & Hospital Settings (14 Sections)](#2-setup-wizard--hospital-settings-14-sections)
3. [Physical Layout & Locations (10-Level Hierarchy)](#3-physical-layout--locations-10-level-hierarchy)
4. [Departments Management](#4-departments-management)
5. [Users & Staff Administration (Doctors, Nurses, Receptionists)](#5-users--staff-administration-doctors-nurses-receptionists)
6. [Module Access, Roles & Per-User Extra Access](#6-module-access-roles--per-user-extra-access)
7. [Charges, Price Lists, Tariffs & Doctor Shares](#7-charges-price-lists-tariffs--doctor-shares)
8. [Doctor Targets & Monthly Performance](#8-doctor-targets--monthly-performance)
9. [Multi-Level Approvals & Delegations](#9-multi-level-approvals--delegations)
10. [Coupons, Discounts & Referral Tracking](#10-coupons-discounts--referral-tracking)
11. [Quality Inspections & Statutory Licenses](#11-quality-inspections--statutory-licenses)
12. [Housekeeping & Bed Turnaround SLA](#12-housekeeping--bed-turnaround-sla)
13. [Medical Records Department (MRD) & MLC Protection](#13-medical-records-department-mrd--mlc-protection)
14. [Central Store, Purchase, GRN & Inventory Movements](#14-central-store-purchase-grn--inventory-movements)
15. [Executive Dashboard & Operational Metrics](#15-executive-dashboard--operational-metrics)
16. [11 Comprehensive Reporting Suites & Exports](#16-11-comprehensive-reporting-suites--exports)
17. [Tenant Audit Trail](#17-tenant-audit-trail)
18. [Subscription Entitlements, Invoices & Platform Support](#18-subscription-entitlements-invoices--platform-support)
19. [In-App Notifications & Alert Preferences](#19-in-app-notifications--alert-preferences)

---

# 1. Authentication, Sessions & Forced Password Change

### 1.1 First-Time Hospital Admin Login (Temporary Password)
- **Title:** Admin Login with Temporary Credentials
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "admin@cityhospital.com",
  "password": "TempPassword!2026"
}
```
*Note: In the Postman **Tests** tab, auto-save the access token:*
```js
if (pm.response.code === 200) {
  var jsonData = pm.response.json();
  pm.environment.set("hospitalAdminToken", jsonData.data.accessToken);
}
```

---

### 1.2 Mandatory Password Change (First Login Guard)
- **Title:** Set Permanent Password
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/change-password`
- **Headers:**
  ```http
  Authorization: Bearer {{hospitalAdminToken}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "currentPassword": "TempPassword!2026",
  "newPassword": "PermanentSecurePass#2026"
}
```

---

### 1.3 Normal Admin Login
- **Title:** Login with Permanent Password
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "admin@cityhospital.com",
  "password": "PermanentSecurePass#2026"
}
```

---

### 1.4 Rotate Access Token via Refresh Token
- **Title:** Refresh JWT Access Session
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/refresh`
- **Headers:** *(Cookie with `refresh_token` sent automatically by Postman)*

---

### 1.5 Get Active Profile & Permissions (`/auth/me`)
- **Title:** Fetch Current User Profile & Effective Permissions
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/me`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 1.6 Account Lockout Test (Negative Edge Case)
- **Title:** Trigger Account Lockout after 5 Failed Attempts
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "admin@cityhospital.com",
  "password": "WrongPasswordAttempt"
}
```
*Expected: After 5 attempts, returns 401 with `ACCOUNT_LOCKED` message.*

---

# 2. Setup Wizard & Hospital Settings (14 Sections)

### 2.1 Check Onboarding Setup Wizard Progress
- **Title:** Get Wizard Checklist Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/setup/wizard`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 2.2 Configure Hospital Profile Section (2a)
- **Title:** Update Hospital Profile & Identification
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/settings/profile`
- **Headers:**
  ```http
  Authorization: Bearer {{hospitalAdminToken}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "displayName": "City Care Super Speciality Hospital",
  "tagline": "Advanced Compassionate Healthcare",
  "registrationNo": "MH/HOSP/2026/8941",
  "taxId": "27AABCC1234F1Z5",
  "pan": "AABCC1234F",
  "emergencyPhone": "1066",
  "phones": ["+91-22-25550100", "+91-22-25550101"],
  "emails": ["info@citycare.org", "billing@citycare.org"],
  "address": {
    "line1": "100 Health Avenue, Bandra West",
    "city": "Mumbai",
    "state": "Maharashtra",
    "pincode": "400050"
  },
  "opdTimingsText": "Monday to Saturday: 08:00 AM – 08:00 PM",
  "bankDetails": {
    "bankName": "HDFC Bank Ltd",
    "accountNo": "50200012345678",
    "ifsc": "HDFC0000123",
    "branch": "Bandra West, Mumbai"
  }
}
```

---

### 2.3 Configure Hospital Shifts & Handover Rules (2d)
- **Title:** Update Shift Timings and Handover Windows
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/settings/shifts`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "shifts": [
    { "code": "MORN", "name": "Morning Shift", "startTime": "07:00", "endTime": "15:00" },
    { "code": "EVNG", "name": "Evening Shift", "startTime": "15:00", "endTime": "23:00" },
    { "code": "NIGHT", "name": "Night Shift", "startTime": "23:00", "endTime": "07:00" }
  ],
  "handoverOverlapMinutes": 30,
  "ackTimeoutMinutes": 15,
  "sbarRequired": true
}
```

---

### 2.4 Configure Billing & Counter Policies (2g)
- **Title:** Set Follow-Up Windows and Discount Thresholds
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/settings/billing`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "freeFollowUpDays": 7,
  "dischargeFreeFollowUpDays": 7,
  "sameDayOpdTestsToIpd": true,
  "consultationStaysOnOpd": true,
  "depositAlertPercent": 80,
  "interimBillAllowed": true,
  "splitPaymentsAllowed": true,
  "paymentModes": ["cash", "card", "upi", "cheque", "bank_transfer"],
  "receptionistRefundLimit": 1000,
  "cancellationNeedsApproval": true
}
```

---

### 2.5 Configure Document Numbering Schemes (2j)
- **Title:** Configure Prefixes for Invoices, Beds & POs
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/settings/numbering`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "patientPrefix": "UHID-",
  "ipdPrefix": "IPD-",
  "billPrefix": "INV-",
  "receiptPrefix": "REC-",
  "poPrefix": "PO-",
  "grnPrefix": "GRN-",
  "mrdPrefix": "MRD-",
  "taskPrefix": "TSK-"
}
```

---

### 2.6 Preview Next Number in Sequence
- **Title:** Preview Sequence for Purchase Orders
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/settings/numbering/preview?type=purchase_order`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 3. Physical Layout & Locations (10-Level Hierarchy)

### 3.1 Create Hospital Branch (Root Location)
- **Title:** Provision Main Campus Branch
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "locationType": "branch",
  "code": "BR-MUMBAI-MAIN",
  "name": "City Care Main Campus",
  "attributes": {
    "phone": "+91-22-25550100",
    "address": "100 Health Avenue, Mumbai 400050",
    "opdTimings": "08:00 - 20:00"
  }
}
```
*Save returned `id` to `branchId`.*

---

### 3.2 Create Building under Branch
- **Title:** Provision Surgical Block
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "locationType": "building",
  "code": "BLDG-SURG",
  "name": "Surgical Block Wing A",
  "parentId": "{{branchId}}",
  "branchId": "{{branchId}}"
}
```

---

### 3.3 Create Ward under Floor
- **Title:** Provision ICU Ward
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "locationType": "ward",
  "code": "WARD-ICU-01",
  "name": "Intensive Care Unit 1",
  "branchId": "{{branchId}}",
  "attributes": {
    "wardType": "icu",
    "gender": "mixed",
    "nurseRatio": "1:1",
    "nursingStation": "NS-ICU-MAIN"
  }
}
```
*Save returned `id` to `wardId`.*

---

### 3.4 Create Room under Ward
- **Title:** Provision ICU Cubicle Room
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "locationType": "room",
  "code": "ROOM-ICU-101",
  "name": "ICU Isolation Cubicle 101",
  "parentId": "{{wardId}}",
  "branchId": "{{branchId}}"
}
```

---

### 3.5 Create Hospital Bed with Status Available
- **Title:** Provision ICU Bed 1
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "locationType": "bed",
  "code": "BED-ICU-101-A",
  "name": "ICU Ventilator Bed 101-A",
  "parentId": "{{wardId}}",
  "branchId": "{{branchId}}",
  "bedStatus": "available",
  "attributes": {
    "bedTypeCode": "ICU_VENTILATOR",
    "features": ["ventilator_ready", "multipara_monitor", "oxygen_suction_panel"]
  }
}
```
*Save returned `id` to `bedId`.*

---

### 3.6 Block an Available Bed
- **Title:** Block Bed for Bio-Cleaning / Maintenance
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations/beds/{{bedId}}/block`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "blockReason": "Annual ventilator calibration",
  "blockUntil": "2026-11-01"
}
```

---

### 3.7 Unblock the Bed
- **Title:** Restore Bed to Available Status
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/locations/beds/{{bedId}}/unblock`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 3.8 Live Bed Board Matrix
- **Title:** Fetch Real-Time Bed Board
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/bed-board`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 4. Departments Management

### 4.1 Create Clinical Department
- **Title:** Provision Cardiology Department
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/departments`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "code": "DEP-CARDIO",
  "name": "Cardiology & Interventional Sciences",
  "deptType": "clinical",
  "branchId": "{{branchId}}",
  "vitalsRequired": true
}
```
*Save returned `id` to `departmentId`.*

---

### 4.2 List Departments
- **Title:** List All Active Departments
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/departments?deptType=clinical`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 5. Users & Staff Administration (Doctors, Nurses, Receptionists)

### 5.1 Onboard a Specialist Doctor
- **Title:** Create Doctor Staff with OPD Timings & Registration
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/users`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "name": "Dr. Aarav Mehta",
  "email": "dr.mehta@citycare.org",
  "mobile": "9820012345",
  "role": "doctor",
  "subRole": "specialist_doctor",
  "departmentId": "{{departmentId}}",
  "branchId": "{{branchId}}",
  "employeeCode": "DOC-CARD-008",
  "profile": {
    "gender": "male",
    "designation": "Consultant Cardiologist",
    "clinical": {
      "council": "Maharashtra Medical Council",
      "registrationNo": "MMC-2015-08-1234",
      "registrationExpiry": "2030-12-31"
    },
    "doctor": {
      "onLetterhead": true,
      "opdSchedule": [
        { "day": "Monday", "start": "09:00", "end": "13:00", "slotMinutes": 15, "room": "OPD-102" },
        { "day": "Wednesday", "start": "09:00", "end": "13:00", "slotMinutes": 15, "room": "OPD-102" }
      ],
      "discountLimits": { "opd": 20, "ipd": 10, "surgery": 5 }
    }
  },
  "loginChannels": ["web", "doctor_app"],
  "password": "DoctorSecurePass#2026"
}
```
*Save returned `id` to `doctorId`.*

---

### 5.2 Onboard a Billing Receptionist
- **Title:** Create Receptionist with Counter Limits
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/users`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "name": "Sunita Rao",
  "email": "sunita.reception@citycare.org",
  "mobile": "9820098765",
  "role": "receptionist",
  "branchId": "{{branchId}}",
  "employeeCode": "REC-012",
  "profile": {
    "counter": {
      "countersAllowed": ["CTR-OPD-01", "CTR-EMERG-01"],
      "refundLimit": 500,
      "discountLimit": 250
    }
  },
  "loginChannels": ["web"],
  "password": "StaffSecurePass#2026"
}
```
*Save returned `id` to `receptionistId`.*

---

### 5.3 Login as the Doctor (Verify Credentials)
- **Title:** Doctor User Login
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "dr.mehta@citycare.org",
  "password": "DoctorSecurePass#2026"
}
```
*Save returned token to `doctorToken`.*

---

### 5.4 Check Package User Limits & Utilization
- **Title:** Get User Counts vs Package Limits
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/users/limits`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 6. Module Access, Roles & Per-User Extra Access

### 6.1 View Global Permissions Grid
- **Title:** Fetch Modules in Package × Roles Grid
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/access/grid`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 6.2 Grant Extra Access to ONLY One Specific Doctor
- **Title:** Grant Store & Procurement Access to Dr. Mehta Only
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/users/{{doctorId}}/extra-access`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "extraAccess": {
    "store": ["view", "create", "approve"],
    "mrd": ["view"]
  },
  "reason": "Appointed as Central Medical Store In-Charge"
}
```

---

### 6.3 Grant Extra Access to ONLY One Specific Receptionist
- **Title:** Grant Coupon & Bed Release Access to Receptionist Sunita
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/users/{{receptionistId}}/extra-access`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "extraAccess": {
    "coupons": ["view", "create"],
    "housekeeping": ["view", "create"]
  },
  "reason": "Assigned to Foundation Day discount vouchers and discharge bed release"
}
```

---

### 6.4 Preview Sidebar for a Specific Role
- **Title:** Preview Sidebar Menu for Doctor Role
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/roles/preview-sidebar?role=doctor`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 7. Charges, Price Lists, Tariffs & Doctor Shares

### 7.1 Add Service to Master Tariff (Cash Rate)
- **Title:** Create 12-Lead ECG Price Item
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/prices`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "priceType": "procedure",
  "itemCode": "CARD-ECG-12",
  "name": "12-Lead Electrocardiogram (ECG)",
  "departmentId": "{{departmentId}}",
  "amount": 450.00,
  "gstPercent": 0,
  "effectiveFrom": "2026-01-01"
}
```
*Save returned `id` to `priceItemId`.*

---

### 7.2 Version a Price Item (New Version closes old version)
- **Title:** Increase ECG Price to ₹500 with Effective Date
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/prices/{{priceItemId}}/new-version`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "amount": 500.00,
  "effectiveFrom": "2026-11-01"
}
```

---

### 7.3 Create Corporate / TPA Insurance Tariff Party
- **Title:** Add Star Health Insurance Party
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/parties`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "partyType": "tpa",
  "code": "TPA-STAR-01",
  "name": "Star Health & Allied Insurance",
  "gstin": "27AABCS9988G1Z1",
  "attributes": {
    "paymentTerms": "30 days net",
    "creditLimit": 1000000
  }
}
```

---

### 7.4 Copy Tariff with 10% Markup/Discount for Insurance
- **Title:** Copy Cash Tariff to Star Health with -10% Adjustment
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/prices/copy-tariff`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "fromPartyId": null,
  "toPartyId": "{{partyId}}",
  "adjustmentPercent": -10,
  "effectiveFrom": "2026-10-01"
}
```

---

### 7.5 Set Doctor Revenue Share Rule
- **Title:** Set 70% OPD Consultation Share for Dr. Mehta
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/rules`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "ruleType": "doctor_payout",
  "subjectType": "user",
  "subjectId": "{{doctorId}}",
  "params": {
    "serviceType": "consultation",
    "shareType": "percentage",
    "sharePercent": 70
  },
  "effectiveFrom": "2026-01-01"
}
```

---

# 8. Doctor Targets & Monthly Performance

### 8.1 Set Monthly Performance Target for Doctor
- **Title:** Set October 2026 Targets for Dr. Mehta
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/hospital/targets/{{doctorId}}/2026-10`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "opdVisits": 350,
  "ipdAdmissions": 25,
  "surgeries": 12,
  "revenue": 500000
}
```

---

### 8.2 Track Doctor Target Progress
- **Title:** Get Target Achievement Progress
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/targets/{{doctorId}}/2026-10/progress`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 9. Multi-Level Approvals & Delegations

### 9.1 Submit Approval Request (as Staff / Doctor)
- **Title:** Submit Patient Discount Concession Approval
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/approvals`
- **Headers:** `Authorization: Bearer {{doctorToken}}`
- **Body (raw JSON):**
```json
{
  "approvalType": "discount",
  "sourceType": "bill",
  "amount": 2500,
  "reason": "BPL Cardholder compassionate discount request",
  "payload": {
    "patientUhid": "UHID-10892",
    "billTotal": 12500
  }
}
```
*Save returned `id` to `approvalId`.*

---

### 9.2 Attempt Self-Approval (Negative Edge Case)
- **Title:** Doctor Attempting to Approve Own Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/approvals/{{approvalId}}/decide`
- **Headers:** `Authorization: Bearer {{doctorToken}}`
- **Body (raw JSON):**
```json
{
  "decision": "approve",
  "comment": "Self approving"
}
```
*Expected: 400 Bad Request (`CANNOT_SELF_APPROVE`).*

---

### 9.3 Admin Approves Request
- **Title:** Administrator Approves Discount Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/approvals/{{approvalId}}/decide`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "decision": "approve",
  "comment": "Approved under Hospital Charitable Trust Quota"
}
```

---

### 9.4 Delegate Approval Authority During Leave
- **Title:** Delegate Approval Authority for 5 Days
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/approvals/delegation`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "delegatedTo": "{{doctorId}}",
  "delegatedUntil": "2026-10-25T18:00:00Z"
}
```

---

# 10. Coupons, Discounts & Referral Tracking

### 10.1 Issue Single Goodwill / Promotional Coupon
- **Title:** Issue 15% OPD Foundation Day Coupon
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/coupons`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "couponType": "goodwill",
  "patientName": "Vikram Patel",
  "valueType": "percent",
  "value": 15,
  "maxValue": 300,
  "services": ["opd_consultation", "lab_test"],
  "validFrom": "2026-10-01",
  "validTill": "2026-12-31",
  "usesAllowed": 1,
  "issueReason": "Patient anniversary goodwill voucher"
}
```
*Save returned `code` to `couponCode` and `id` to `couponId`.*

---

### 10.2 Validate Coupon at Billing Desk
- **Title:** Validate Coupon for OPD Bill
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/coupons/validate?code={{couponCode}}&service=opd_consultation&billAmount=1000`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 10.3 Issue Twin Patient Referral Coupons
- **Title:** Issue Referral Twin Vouchers (Patient A refers Patient B)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/coupons/referral`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "referringPatientName": "Rajesh Kumar",
  "referredPatientName": "Suresh Kumar",
  "discountPercent": 20,
  "maxDiscountInr": 500,
  "validityDays": 30,
  "services": ["opd_consultation"]
}
```

---

# 11. Quality Inspections & Statutory Licenses

### 11.1 Register Statutory License (Fire / Pollution / AERB)
- **Title:** Register Hospital Bio-Medical Waste Authorization
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/compliance`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "recordType": "licence",
  "title": "State Pollution Control Board BMW Authorization",
  "authority": "State Pollution Control Board",
  "licenceNumber": "MPCB/BMW/2024/771",
  "eventDate": "2024-11-01",
  "expiryDate": "2027-10-31",
  "reminderDays": [60, 30, 7]
}
```

---

### 11.2 Record NABH / Infection Control Quality Audit
- **Title:** Submit Monthly ICU Sterility Audit Record
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/compliance`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "recordType": "inspection",
  "category": "internal",
  "title": "Monthly ICU Infection Control Inspection",
  "authority": "Hospital Quality Assurance Committee",
  "checklistCode": "NABH_ICU_STERILITY",
  "scorePercent": 82.5,
  "result": "passed_with_observations",
  "findings": [
    { "item": "Hand Hygiene Compliance", "status": "passed" },
    { "item": "HEPA Filter Replacement", "status": "due_for_maintenance" }
  ]
}
```
*Save returned `id` to `complianceId`.*

---

### 11.3 Create Remediation Task (CAPA) from Inspection
- **Title:** Create Corrective Action Task for Biomedical Engineering
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/compliance/{{complianceId}}/actions`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "title": "Replace Surgical ICU HEPA Filters",
  "priority": "high",
  "dueAt": "2026-10-20T18:00:00Z",
  "assignedUserId": "{{doctorId}}"
}
```

---

# 12. Housekeeping & Bed Turnaround SLA

### 12.1 Patient Discharge: Release Bed for Cleaning
- **Title:** Trigger Discharge & Automatic Housekeeping Task
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/housekeeping/bed-released`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "bedId": "{{bedId}}",
  "dischargedPatientName": "Anand Verma",
  "ipdNumber": "IPD-2026-0881"
}
```
*In the response, note the returned `taskId`.*

---

### 12.2 Housekeeper Claims & Starts Task
- **Title:** Start Cleaning Task
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/tasks/{{taskId}}/start`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 12.3 Complete Cleaning Task
- **Title:** Mark Cleaning Finished
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/tasks/{{taskId}}/done`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "comment": "Bed sanitized with sodium hypochlorite, fresh sterile linen dressed"
}
```

---

### 12.4 Nursing Supervisor Verifies & Restores Bed to Available
- **Title:** Verify Cleaning and Release Bed
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/tasks/{{taskId}}/verify`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "rating": 5,
  "remarks": "Room inspected. Clean and ready for patient admission."
}
```
*Bed status automatically switches from `cleaning` $\rightarrow$ `available`.*

---

# 13. Medical Records Department (MRD) & MLC Protection

### 13.1 Index Discharged Patient File
- **Title:** Register Inpatient File in MRD
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/mrd`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "entryType": "file_check",
  "data": {
    "ipdNo": "IPD-2026-0881",
    "uhid": "UHID-10892",
    "shelfLocation": "RACK-C2-ROW-04",
    "dischargeSummarySigned": true,
    "otNoteSigned": false
  },
  "status": "open"
}
```
*Save returned `id` to `mrdId`.*

---

### 13.2 Create Chart Deficiency Remediation Task
- **Title:** Chase Doctor for Missing OT Notes
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/mrd/{{mrdId}}/deficiency`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "description": "Missing surgeon post-op signature on anaesthesia chart",
  "assignedUserId": "{{doctorId}}",
  "missingItems": ["ot_note", "anaesthesia_recovery_chart"]
}
```

---

### 13.3 Register Restricted Medico-Legal Case (MLC)
- **Title:** Register MLC File with Legal Masking Enabled
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/mrd`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "entryType": "mlc",
  "restricted": true,
  "data": {
    "policeStation": "Bandra Police Station",
    "firNumber": "FIR/2026/8941",
    "confidentialFindings": "Deep laceration on right forearm caused by sharp weapon"
  }
}
```
*Save returned `id` to `restrictedMrdId`.*

---

### 13.4 Standard View of Restricted Record (Data is Masked)
- **Title:** Verify Legal Masking on Restricted Record
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/mrd/{{restrictedMrdId}}`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
*Expected: Returns `{ _restricted: true }` with confidential clinical findings masked.*

---

### 13.5 Unmask Restricted Record with Audited Justification
- **Title:** Legal Unlock of MLC Record with Court Subpoena
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/mrd/{{restrictedMrdId}}/open`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "reason": "Subpoena summons received from Metropolitan Magistrate Court No. 12"
}
```
*Expected: Unmasks full clinical notes and writes immutable entry to `audit_logs`.*

---

# 14. Central Store, Purchase, GRN & Inventory Movements

### 14.1 Create Item Master in Store Catalog
- **Title:** Add Sterile Surgical Gloves (Size 7.5)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/items`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "code": "CNS-GLV-75",
  "name": "Sterile Surgical Gloves 7.5",
  "category": "consumables",
  "itemType": "store",
  "unit": "pair",
  "hsn": "40151100",
  "gstPercent": 12,
  "reorderLevel": 200,
  "minStock": 50,
  "maxStock": 2000,
  "batchTracked": true,
  "expiryTracked": true
}
```
*Save returned `id` to `itemId`.*

---

### 14.2 Create Medical Goods Supplier Party
- **Title:** Provision Surgical Consumables Supplier
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/suppliers`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "name": "Apex Surgical & Healthcare Supplies",
  "code": "SUP-APEX-01",
  "gstin": "27AAACA1234H1Z8",
  "contact": {
    "phone": "+91-9820055443",
    "email": "orders@apexsurgical.com"
  },
  "attributes": {
    "paymentTerms": "30 days net",
    "rating": 5
  }
}
```
*Save returned `id` to `supplierId`.*

---

### 14.3 Create Purchase Order (PO)
- **Title:** Raise PO for 500 Pairs of Surgical Gloves
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/purchase-orders`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "partyId": "{{supplierId}}",
  "storeLocationId": "{{branchId}}",
  "lines": [
    {
      "itemId": "{{itemId}}",
      "qty": 500,
      "rate": 15,
      "gstPercent": 12
    }
  ]
}
```
*Save returned `id` to `poId`.*

---

### 14.4 Submit and Approve Purchase Order
- **Title:** Submit PO for Approval
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/purchase-orders/{{poId}}/submit`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

- **Title:** Approve PO
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/purchase-orders/{{poId}}/approve`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 14.5 Generate Printable PO PDF
- **Title:** Download Formatted PO PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/purchase-orders/{{poId}}/print`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 14.6 Receive Goods (GRN) with Stock Ledger Updates
- **Title:** Post Goods Received Note (GRN)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/grn`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "partyId": "{{supplierId}}",
  "toLocationId": "{{branchId}}",
  "relatedDocId": "{{poId}}",
  "supplierInvoice": {
    "invoiceNo": "INV-APEX-8891",
    "invoiceDate": "2026-10-08",
    "invoiceAmount": 8400
  },
  "lines": [
    {
      "itemId": "{{itemId}}",
      "qty": 500,
      "freeQty": 25,
      "rate": 15,
      "batchNo": "GLV-B26-10",
      "expiryDate": "2028-10-31"
    }
  ]
}
```
*System Action: Posts +525 positive units into `stock_movements` and marks PO as received.*

---

### 14.7 Attempt Issue with Excessive Quantity (Negative Edge Case)
- **Title:** Issue 1000 Units when only 525 available
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/issues`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "fromLocationId": "{{branchId}}",
  "departmentId": "{{departmentId}}",
  "lines": [
    {
      "itemId": "{{itemId}}",
      "qty": 1000
    }
  ]
}
```
*Expected: 400 Bad Request (`INSUFFICIENT_STOCK`).*

---

### 14.8 Issue Stock to Department (Valid Balance)
- **Title:** Issue 50 Pairs of Gloves to Cardiology
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/issues`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "fromLocationId": "{{branchId}}",
  "departmentId": "{{departmentId}}",
  "lines": [
    {
      "itemId": "{{itemId}}",
      "qty": 50,
      "batchNo": "GLV-B26-10"
    }
  ]
}
```
*System Action: Deducts -50 from store balance and returns `ISS-XXXXX`.*

---

### 14.9 Query Real-Time Reorder Alerts & Balances
- **Title:** Check Items Below Reorder Level
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/reorder-alerts`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 14.10 Near-Expiry Stock Monitoring
- **Title:** List Batches Expiring Within 90 Days
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/store/near-expiry?days=90`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 15. Executive Dashboard & Operational Metrics

### 15.1 Get Executive Dashboard Payload
- **Title:** Executive Operational Overview
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/dashboard`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 16. 11 Comprehensive Reporting Suites & Exports

### 16.1 Bed Occupancy & Hospital Census Report
- **Title:** Hospital Occupancy Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reports/hospital`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 16.2 Store & Consumables Consumption Report
- **Title:** Store Valuation & Reorder Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reports/store`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 16.3 Human Resources & Departing Staff Report
- **Title:** HR Headcount & Upcoming Exits
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reports/hr`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 16.4 Export Report to Excel Workbook
- **Title:** Export Store Report to Excel (.xlsx)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reports/store/export`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 16.5 Generate Printable PDF Report
- **Title:** Generate Formatted Store PDF Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/reports/store/print`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 16.6 Configure Automated Email Report Schedule
- **Title:** Schedule Daily Hospital Occupancy Email at 07:00
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/reports/email-schedule`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "category": "hospital",
  "frequency": "daily",
  "recipients": ["admin@citycare.org", "medical.superintendent@citycare.org"]
}
```

---

# 17. Tenant Audit Trail

### 17.1 Query Tenant Audit Trail Logs
- **Title:** Search Audit Trail with Filters
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/audit?action=UPDATE&page=1&limit=50`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 17.2 Export Audit Trail to Excel
- **Title:** Export Complete Audit Trail to Excel
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/audit/export`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 18. Subscription Entitlements, Invoices & Platform Support

### 18.1 Inspect Active Subscription Package & Limits
- **Title:** View Plan Limits vs Current Active Utilization
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/subscription/package`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 18.2 Submit Plan Upgrade Request
- **Title:** Request Additional Bed & User Capacity
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/subscription/upgrade-request`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "extraBeds": 50,
  "extraUsers": 20,
  "notes": "Commissioning new Cardiac Intensive Care Unit next month"
}
```

---

### 18.3 View Platform Subscription Invoices
- **Title:** List Invoices Issued by SaaS Platform
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/subscription/invoices`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 18.4 Raise Support Ticket with Automated SLA
- **Title:** Submit Technical Support Ticket
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/support/tickets`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "subject": "Inquiry regarding PACS DICOM image integration gateway",
  "description": "Connecting our GE Healthcare MRI scanner to local hospital DICOM archive",
  "category": "billing",
  "priority": "medium"
}
```
*Save returned `id` to `ticketId`.*

---

### 18.5 Append Message to Support Ticket
- **Title:** Add Follow-up Note to Ticket
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/support/tickets/{{ticketId}}/messages`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "text": "Confirmed TCP Port 104 is open on our hospital local gateway."
}
```

---

### 18.6 View Platform Maintenance Announcements
- **Title:** Retrieve Scheduled Maintenance Announcements
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/support/announcements`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

# 19. In-App Notifications & Alert Preferences

### 19.1 Get User In-App Notifications Inbox
- **Title:** List Notifications for Current Staff Member
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/notifications`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 19.2 Get Unread Notification Badge Count
- **Title:** Get Unread Alerts Count
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/notifications/unread-count`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 19.3 Mark All Notifications as Read
- **Title:** Mark Entire Inbox as Read
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/notifications/read-all`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`

---

### 19.4 Update Notification Delivery Preferences
- **Title:** Configure Email & In-App Alert Channels
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/notifications/preferences`
- **Headers:** `Authorization: Bearer {{hospitalAdminToken}}`
- **Body (raw JSON):**
```json
{
  "channels": {
    "inApp": true,
    "email": true,
    "sms": false,
    "whatsapp": true
  },
  "categories": {
    "approvals": true,
    "statutoryExpiries": true,
    "housekeepingTurnaround": true,
    "stockReorders": true
  }
}
```
