# Super Admin Backend — Complete Postman Testing Guide

This guide covers **every single action and endpoint** in the HMS Super Admin Backend API (including V2 Packages, 13 Roles, Entitlements Engine, Masters, Templates, Imports, Invoices, Settings, Support, and Audit Logs).

---

## Postman Environment Variables

Set up a Postman Environment with the following variables:

| Variable | Value | Description |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | Host and Port |
| `token` | *(auto-saved on login)* | Bearer Access Token |
| `hospitalId` | *(UUID from hospital creation)* | Target hospital ID |
| `planId` | *(UUID from plan creation)* | Target plan ID |
| `templateId` | *(UUID from templates list)* | Target template ID |
| `masterItemId`| *(UUID from masters list)* | Target master item ID |
| `ticketId` | *(UUID from support ticket create)* | Target ticket ID |
| `importId` | *(UUID from import upload)* | Target import ID |
| `invoiceId` | *(UUID from invoice create)* | Target invoice ID |

### Common Headers
For all authenticated JSON endpoints:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

---

# Table of Contents
1. [Authentication & Session](#1-authentication--session)
2. [Executive Dashboard & Analytics](#2-executive-dashboard--analytics)
3. [Global Lookups](#3-global-lookups)
4. [Plans & V2 Packages](#4-plans--v2-packages)
5. [Hospitals & V2 Entitlements Engine](#5-hospitals--v2-entitlements-engine)
6. [Role Templates & 13 Hospital Roles](#6-role-templates--13-hospital-roles)
7. [Global Masters & Drug Schedules](#7-global-masters--drug-schedules)
8. [Templates & System Prints](#8-templates--system-prints)
9. [Excel Data Imports](#9-excel-data-imports)
10. [Platform Settings & Defaults](#10-platform-settings--defaults)
11. [Subscription Billing & Invoices](#11-subscription-billing--invoices)
12. [Support Tickets & Diagnostics](#12-support-tickets--diagnostics)
13. [Audit Trail & Compliance](#13-audit-trail--compliance)
14. [Health & System Diagnostics](#14-health--system-diagnostics)

---

# 1. Authentication & Session

### 1.1 Super Admin Login
- **Title:** Login and Retrieve JWT Access Token
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/login`
- **Headers:**
  ```http
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "hospitalmgmentsys@gmail.com",
  "password": "Password@123"
}
```
- **Postman Tests Script (Auto-save token):**
```javascript
if (pm.response.code === 200) {
    const res = pm.response.json();
    pm.environment.set("token", res.data.accessToken);
    pm.environment.set("refreshToken", res.data.refreshToken);
    console.log("Token set successfully");
}
```
- **Expected Status:** `200 OK`

---

### 1.2 Get Current User Profile (Me)
- **Title:** Get Authenticated Admin Profile
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/me`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 1.3 Refresh Access Token
- **Title:** Refresh Expired JWT Token
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/refresh`
- **Headers:**
  ```http
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "refreshToken": "{{refreshToken}}"
}
```
- **Postman Tests Script:**
```javascript
if (pm.response.code === 200) {
    const res = pm.response.json();
    pm.environment.set("token", res.data.accessToken);
}
```
- **Expected Status:** `200 OK`

---

### 1.4 Change Admin Password
- **Title:** Change Password for Super Admin
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/change-password`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "currentPassword": "Password@123",
  "newPassword": "NewPassword@123"
}
```
- **Expected Status:** `200 OK`

---

### 1.5 Forgot Password Request
- **Title:** Initiate Password Reset Email
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/forgot-password`
- **Headers:**
  ```http
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "emailOrMobile": "hospitalmgmentsys@gmail.com"
}
```
- **Expected Status:** `200 OK`

---

### 1.6 Reset Password With Token
- **Title:** Complete Password Reset
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/reset-password`
- **Headers:**
  ```http
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "token": "RESET_TOKEN_RECEIVED_FROM_EMAIL",
  "newPassword": "Password@123"
}
```
- **Expected Status:** `200 OK`

---

### 1.7 Logout
- **Title:** Terminate Session and Invalidate Token
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/auth/logout`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

# 2. Executive Dashboard & Analytics

### 2.1 Get Executive Dashboard Overview
- **Title:** Super Admin Dashboard Metrics (Zero PHI)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/dashboard`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`
- **Sample Response:**
```json
{
  "success": true,
  "data": {
    "totalHospitals": 12,
    "activeHospitals": 10,
    "trialHospitals": 2,
    "monthlyRecurringRevenue": 180000,
    "totalStaffAcrossTenants": 450,
    "openTickets": 3,
    "expiringSubscriptions": 1
  }
}
```

---

# 3. Global Lookups

### 3.1 Fetch System Lookups
- **Title:** Fetch Master Lookups (Modules, Features, Roles, Indian States, Drug Schedules)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/lookups`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

# 4. Plans & V2 Packages

### 4.1 List All Subscription Plans
- **Title:** List Plans
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/plans?status=active`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 4.2 Create V2 Plan
- **Title:** Create Package with 25 Module Dependencies & Role Caps
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/plans`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "code": "ULTIMATE_CARE_V2",
  "name": "Ultimate Multi-Speciality V2",
  "description": "Enterprise package including counter cash ledger, inspections, and marketing tracking",
  "priceMonthly": 12000,
  "priceYearly": 120000,
  "maxUsers": 80,
  "maxBeds": 150,
  "maxBranches": 2,
  "storageGb": 50,
  "modules": [
    "registration", "opd", "ipd", "nursing", "billing", "reports",
    "pharmacy", "lab", "radiology", "hr_payroll", "it_management",
    "housekeeping", "mod_operations", "inspections",
    "marketing", "live_tracking"
  ],
  "roleUserCaps": {
    "doctor": 20,
    "nurse": 40,
    "marketing": 5
  },
  "accessFeatures": [
    "web_portal",
    "doctor_app",
    "patient_app",
    "live_tracking",
    "api_access"
  ],
  "status": "active"
}
```
- **Postman Tests Script:**
```javascript
if (pm.response.code === 201) {
    pm.environment.set("planId", pm.response.json().data.id);
}
```
- **Expected Status:** `201 Created`

---

### 4.3 Get Single Plan Details
- **Title:** Get Plan Details by ID
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/plans/{{planId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 4.4 Update Plan
- **Title:** Update Plan Limits and Caps
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/plans/{{planId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "name": "Ultimate Multi-Speciality V2 (Updated)",
  "priceMonthly": 13000,
  "maxBeds": 180,
  "roleUserCaps": {
    "doctor": 25,
    "nurse": 50
  }
}
```
- **Expected Status:** `200 OK`

---

### 4.5 Activate / Deactivate Plan
- **Title:** Toggle Plan Status
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/plans/{{planId}}/status`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "status": "inactive"
}
```
- **Expected Status:** `200 OK`

---

# 5. Hospitals & V2 Entitlements Engine

### 5.1 List Hospitals
- **Title:** Query Hospitals List with Pagination & Filters
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals?page=1&limit=10&status=active`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 5.2 Provision New Hospital & Hospital Admin
- **Title:** Create Hospital Tenant
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "name": "Sunshine City Hospital",
  "legalName": "Sunshine Healthcare Services Ltd",
  "hospitalType": "multi_speciality",
  "email": "info@sunshinehosp.org",
  "phone": "9876500001",
  "addressLine1": "12 Banjara Hills",
  "city": "Hyderabad",
  "state": "Telangana",
  "pincode": "500034",
  "subdomain": "sunshine",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "adminName": "Dr. Sunita Rao",
  "adminEmail": "admin@sunshinehosp.org",
  "adminMobile": "9876500002",
  "limits": {
    "max_users": 60,
    "max_beds": 100,
    "role_user_caps": {
      "doctor": 15,
      "nurse": 30
    },
    "access_features": [
      "web_portal",
      "doctor_app",
      "live_tracking"
    ]
  }
}
```
- **Postman Tests Script:**
```javascript
if (pm.response.code === 201) {
    pm.environment.set("hospitalId", pm.response.json().data.id);
}
```
- **Expected Status:** `201 Created`

---

### 5.3 Get Hospital Profile
- **Title:** Get Detailed Hospital Info
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals/{{hospitalId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 5.4 Update Hospital Details & Modules
- **Title:** Update Hospital Info
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals/{{hospitalId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "phone": "9876500099",
  "enabledModules": [
    "registration", "opd", "ipd", "nursing", "housekeeping", "billing", "reports",
    "pharmacy", "inspections", "marketing", "live_tracking"
  ]
}
```
- **Expected Status:** `200 OK`

---

### 5.5 Update Hospital Operational Status
- **Title:** Suspend / Reactivate Hospital
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals/{{hospitalId}}/status`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "status": "suspended",
  "reason": "Payment verification pending"
}
```
- **Expected Status:** `200 OK`

---

### 5.6 Request Emergency Support Access (Tied to Support Ticket)
- **Title:** Request Impersonation / Support Access for a Hospital Ticket
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/tickets/{{ticketId}}/access-request`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "hours": 2,
  "reason": "Investigating billing ledger difference issue"
}
```
- **Expected Status:** `200 OK`

---

### 5.7 Revoke Support Access
- **Title:** Immediately Revoke Active Support Access
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/tickets/{{ticketId}}/access-revoke`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`
- **Expected Status:** `200 OK`

---

### 5.8 Get Hospital Package Entitlements & Consumption
- **Title:** Read Entitlements Breakdown & Quota Usage
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals/{{hospitalId}}/entitlements`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`
- **Sample Response:**
```json
{
  "success": true,
  "data": {
    "hospitalId": "...",
    "plan": {
      "code": "ULTIMATE_CARE_V2",
      "name": "Ultimate Multi-Speciality V2"
    },
    "users": {
      "limit": 60,
      "used": 12,
      "remaining": 48
    },
    "roleCaps": {
      "doctor": { "cap": 15, "used": 5, "remaining": 10 },
      "nurse": { "cap": 30, "used": 7, "remaining": 23 }
    },
    "modules": {
      "packageAllowed": ["registration", "opd", "ipd", "nursing", "billing", "..."],
      "enabled": ["registration", "opd", "ipd", "nursing", "billing"]
    },
    "features": {
      "packageAllowed": ["web_portal", "doctor_app", "live_tracking"],
      "enabled": ["web_portal", "doctor_app"]
    }
  }
}
```

---

### 5.9 Pre-flight Check: Evaluate Candidate Action (Entitlements Engine)
- **Title:** Test If Action Is Allowed by Package
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/hospitals/{{hospitalId}}/entitlements/check`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body Case A (Check Adding Staff Role):**
```json
{
  "action": "create_user",
  "role": "doctor"
}
```
- **Body Case B (Check Enabling Feature):**
```json
{
  "action": "enable_feature",
  "feature": "api_access"
}
```
- **Body Case C (Check Enabling Module):**
```json
{
  "action": "assign_module",
  "module": "inspections"
}
```
- **Expected Status:** `200 OK`
- **Sample Refusal Response (When Exceeded or Not in Plan):**
```json
{
  "success": true,
  "data": {
    "allowed": false,
    "reason": "FEATURE_NOT_IN_PACKAGE",
    "message": "Feature api_access is not included in the hospital package"
  }
}
```

---

# 6. Role Templates & 13 Hospital Roles

### 6.1 Get 13-Role Hierarchy & Sub-Roles
- **Title:** Get Full Hospital Role Tree
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/role-templates/tree`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 6.2 List All Role Templates
- **Title:** List Role Templates
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/role-templates`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 6.3 Get Role Template by Code
- **Title:** Get Specific Role Template (e.g. nurse, doctor, receptionist, it, manager_on_duty)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/role-templates/nurse`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 6.4 Update Default Permissions on a Role Template
- **Title:** Update Role Permission Template
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/role-templates/nurse`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "permissions": {
    "nursing": ["view", "create", "edit", "print"],
    "ipd": ["view", "edit"],
    "reports": ["view", "print"]
  }
}
```
- **Expected Status:** `200 OK`

---

# 7. Global Masters & Drug Schedules

### 7.1 List Master Items by Type
- **Title:** List Master Records (drug, bed_type, department, service)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/masters?type=drug&page=1&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 7.2 Create Drug Master (With Schedule: H, H1, X, G, S, OTC)
- **Title:** Create Master Drug with Statutory Schedule
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/masters`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "type": "drug",
  "code": "PARACET-650",
  "name": "Paracetamol 650mg Tablets",
  "category": "Analgesic",
  "description": "Fever and mild to moderate pain relief",
  "meta": {
    "schedule": "OTC",
    "manufacturer": "Micro Labs",
    "brand": "Dolo 650",
    "strength": "650mg",
    "form": "Tablet",
    "hsnCode": "300490"
  },
  "status": "active"
}
```
- **Postman Tests Script:**
```javascript
if (pm.response.code === 201) {
    pm.environment.set("masterItemId", pm.response.json().data.id);
}
```
- **Expected Status:** `201 Created`

---

### 7.3 Create Bed Type Master
- **Title:** Create Bed Type Master Record
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/masters`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "type": "bed_type",
  "code": "NICU_LEVEL3",
  "name": "NICU Level 3 Incubator Bed",
  "category": "Critical Neonatal",
  "meta": {
    "baseCharge": 9500,
    "hasPhototherapy": true
  },
  "status": "active"
}
```
- **Expected Status:** `201 Created`

---

### 7.4 Update Master Item
- **Title:** Edit Master Item
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/masters/{{masterItemId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "name": "Dolo 650mg Tablet (Pack of 15)",
  "meta": {
    "schedule": "OTC",
    "manufacturer": "Micro Labs Ltd",
    "unitPerPack": 15
  }
}
```
- **Expected Status:** `200 OK`

---

### 7.5 Delete / Toggle Master Item
- **Title:** Remove or Deactivate Master Item
- **Method:** `DELETE`
- **URL:** `{{baseUrl}}/api/v1/superadmin/masters/{{masterItemId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

# 8. Templates & System Prints

### 8.1 List System & Custom Templates
- **Title:** Query Templates (email, print, role, in_app)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/templates?type=print`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 8.2 Get Single Template
- **Title:** Get Template by ID
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/templates/{{templateId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 8.3 Preview Template with Sample Data
- **Title:** Render Template Preview
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/templates/{{templateId}}/preview`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "sampleValues": {
    "hospitalName": "Sunshine City Hospital",
    "patientName": "K. Rajesh Kumar",
    "counterId": "COUNTER-OPD-01",
    "openingCash": "5000",
    "closingCash": "48500",
    "cashHandoverTo": "Accounts Department"
  }
}
```
- **Expected Status:** `200 OK`

---

### 8.4 Send Test Email for Template
- **Title:** Dispatch Test Email
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/templates/{{templateId}}/test`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "toEmail": "hospitalmgmentsys@gmail.com"
}
```
- **Expected Status:** `200 OK`

---

### 8.5 Duplicate Template
- **Title:** Clone Template for Customization
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/templates/{{templateId}}/duplicate`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `201 Created`

---

### 8.6 Update Template Status
- **Title:** Activate or Deactivate Template
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/templates/{{templateId}}/status`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "status": "inactive"
}
```
*(System templates return `422 SYSTEM_TEMPLATE` to prevent platform corruption)*

---

# 9. Excel Data Imports

### 9.1 Download Sample Import Template (XLSX)
- **Title:** Download Sample Template Spreadsheet
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/imports/templates/staff`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- *(Also supports: `drug_stock`, `bed_types`, `tariff_rates`, `doctors`)*

---

### 9.2 Upload Data File for Staging & Validation
- **Title:** Upload Spreadsheet
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/imports`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Body (`form-data`):**
  - `hospitalId` (Text): `{{hospitalId}}`
  - `importType` (Text): `staff`
  - `file` (File): *Select `.xlsx` file on disk*
- **Postman Tests Script:**
```javascript
if (pm.response.code === 201) {
    pm.environment.set("importId", pm.response.json().data.importId);
}
```
- **Expected Status:** `201 Created`

---

### 9.3 Confirm and Commit Validated Rows
- **Title:** Confirm Import Job
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/imports/{{importId}}/confirm`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 9.4 Get Import Job Progress and Error Rows
- **Title:** Check Import Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/imports/{{importId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

# 10. Platform Settings & Defaults

### 10.1 Get Company Profile
- **Title:** Read SaaS Company Identity & Support Contacts
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/company`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 10.2 Update Company Profile
- **Title:** Update SaaS Company Information
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/company`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON - camelCase or snake_case both accepted):**
```json
{
  "companyName": "HMS Global Cloud Solutions",
  "supportEmail": "support@yourhms.com",
  "supportPhone": "1800-123-4567",
  "billingAddress": "Tech Park, Hyderabad, India",
  "taxGstin": "36AABCH1234F1Z5"
}
```
*(Alternatively with standard snake_case keys: `company_name`, `email`, `phone`, `address`, `gstin`, `legal_name`, `pan`, `city`, `state`, `pincode`)*
- **Expected Status:** `200 OK`

---

### 10.3 Get Outgoing SMTP Configuration
- **Title:** Get SMTP Email Gateway Details
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/smtp`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 10.4 Update SMTP Configuration
- **Title:** Configure SMTP Settings
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/smtp`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "host": "smtp.gmail.com",
  "port": 587,
  "secure": false,
  "user": "hospitalmgmentsys@gmail.com",
  "pass": "rdlnxjkwvtbrkdxz",
  "fromName": "HMS Super Admin",
  "fromEmail": "hospitalmgmentsys@gmail.com"
}
```
- **Expected Status:** `200 OK`

---

### 10.5 Test Outgoing SMTP
- **Title:** Send Diagnostic Test Mail
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/smtp/test`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "toEmail": "hospitalmgmentsys@gmail.com"
}
```
- **Expected Status:** `200 OK`

---

### 10.6 Get Factory Hospital Defaults
- **Title:** Inspect Factory Defaults for New Hospitals
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/hospital_defaults`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 10.7 Update Factory Hospital Defaults
- **Title:** Update Defaults Cloned into New Hospitals
- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/v1/superadmin/settings/hospital_defaults`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "counter_billing": {
    "allow_discount_override": false,
    "require_shift_handover": true,
    "max_counter_cash_limit": 50000
  },
  "cash_ledger": {
    "require_accounts_verification": true,
    "auto_day_close_time": "23:59"
  },
  "pharmacy": {
    "allow_otc_without_patient": true,
    "enforce_schedule_h1_register": true
  },
  "inspections": {
    "default_checklist_type": "nabh",
    "action_item_grace_days": 7
  },
  "live_tracking": {
    "consent_required": true,
    "duty_hours_only": true,
    "ping_interval_seconds": 60
  }
}
```
*(Alternatively, you can also update core factory properties like `"counter_billing": { "receptionist_refund_limit": 3000, "split_payment_allowed": true }`, `"cash_ledger": { "opening_float_per_counter": 2500 }`, or `"live_tracking": { "update_interval_minutes": 5 }`)*
- **Expected Status:** `200 OK`

---

# 11. Subscription Billing & Invoices

### 11.1 List Subscription Invoices
- **Title:** List Invoices with Filter
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/invoices?page=1&limit=20`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 11.2 Generate Manual Invoice
- **Title:** Create Invoice for Hospital
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/invoices`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "hospitalId": "{{hospitalId}}",
  "amount": 12000,
  "dueDate": "2026-11-01T00:00:00.000Z",
  "description": "Monthly Subscription for November 2026"
}
```
- **Postman Tests Script:**
```javascript
if (pm.response.code === 201) {
    pm.environment.set("invoiceId", pm.response.json().data.id);
}
```
- **Expected Status:** `201 Created`

---

### 11.3 Record Offline Payment
- **Title:** Record Invoice Payment (NEFT/UPI/Cheque)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/invoices/{{invoiceId}}/payments`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "amount": 14160,
  "paymentMode": "neft",
  "referenceNumber": "NEFT20261006110022",
  "notes": "Direct bank transfer credited"
}
```
*(Note: `amount` must equal the total invoice amount including GST — ₹14,160 for a ₹12,000 base amount at 18% GST)*
- **Expected Status:** `200 OK`

---

### 11.4 Download Invoice PDF
- **Title:** Download Tax Invoice PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/invoices/{{invoiceId}}/pdf`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK` *(Content-Type: `application/pdf`)*

---

# 12. Support Tickets & Diagnostics

### 12.1 List Support Tickets
- **Title:** List All Support Tickets
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/support/tickets?status=open`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 12.2 Create Support Ticket
- **Title:** Log New Support Ticket
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/support/tickets`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "hospitalId": "{{hospitalId}}",
  "subject": "Printer driver configuration for OPD bill printing",
  "priority": "medium",
  "category": "printing",
  "description": "Need assistance formatting thermal receipt printer layout"
}
```
- **Postman Tests Script:**
```javascript
if (pm.response.code === 201) {
    pm.environment.set("ticketId", pm.response.json().data.id);
}
```
- **Expected Status:** `201 Created`

---

### 12.3 Update Support Ticket Status
- **Title:** Change Ticket Status or Priority
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/superadmin/support/tickets/{{ticketId}}`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "status": "in_progress",
  "priority": "high"
}
```
- **Expected Status:** `200 OK`

---

### 12.4 Post Reply Message on Ticket
- **Title:** Add Internal / Tenant Message to Ticket
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/superadmin/support/tickets/{{ticketId}}/messages`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  Content-Type: application/json
  ```
- **Body (raw JSON):**
```json
{
  "message": "Template adjusted to 80mm thermal receipt roll. Please test print."
}
```
*(Alternatively specify type explicitly: `{ "kind": "reply", "text": "..." }` for tenant reply or `{ "kind": "internal", "text": "..." }` for private team notes)*
- **Expected Status:** `200 OK`

---

# 13. Audit Trail & Compliance

### 13.1 Search & Filter Audit Logs
- **Title:** Query Immutable Audit Trail
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/audit-logs?page=1&limit=25&action=ENTITLEMENT_REFUSED`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK`

---

### 13.2 Export Audit Logs as CSV
- **Title:** Export Compliance Audit Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/superadmin/audit-logs/export?startDate=2026-10-01&endDate=2026-10-31`
- **Headers:**
  ```http
  Authorization: Bearer {{token}}
  ```
- **Expected Status:** `200 OK` *(Content-Type: `text/csv`)*

---

# 14. Health & System Diagnostics

### 14.1 Health Check (Public)
- **Title:** API Server Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/health`
- **Expected Status:** `200 OK`
- **Response:**
```json
{
  "status": "ok",
  "env": "development"
}
```

---

### 14.2 Swagger UI Documentation (Browser)
- **Interactive UI (Browser):** `{{baseUrl}}/docs` (or `http://localhost:3000/docs/`)
- **Raw OpenAPI Specification (JSON):** `{{baseUrl}}/docs/openapi.json`
- **Raw OpenAPI Specification (YAML):** `{{baseUrl}}/docs/openapi.yaml`
- **Alternative Routes:** `{{baseUrl}}/api/docs` and `{{baseUrl}}/swagger`
- **Method:** `GET`
- **Expected Status:** `200 OK` / `301 Redirect` to `/docs/`
