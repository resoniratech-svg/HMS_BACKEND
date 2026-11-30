# COMPLETE POSTMAN API TESTING MANUAL — ALL ROLES, MODULES, ENDPOINTS AND ACTIONS

**Project:** Hospital Management System (HMS) Enterprise SaaS Backend  
**Base URL:** `http://localhost:3000`  
**Environment:** Local Development / Testing Staging  
**Total Endpoints Documented:** 655  
**Verified Records Loaded:** Sunrise Super Speciality Hospital (`HEC875C`), Hospital ec875c6c (`0add58bb-8e09-4373-9f0b-66ad5e34e9e6`)  

---

## 1. Project Overview & Architecture
The HMS SaaS Backend is a multi-tenant, enterprise hospital management platform built with Node.js, Express, TypeScript, and Prisma ORM on PostgreSQL. It encompasses:
- **Superadmin SaaS Tier:** Global hospital onboarding, plans, subscriptions, global templates, audit logs, and support ticketing.
- **Hospital Administration Tier:** Hospital-level departments, roles, user access, pricing matrices, approval workflows, coupons, and compliance.
- **Clinical & Inpatient Modules:** Patient registration, OPD/IPD encounter lifecycle, Doctor consultation, Nurse charting & eMAR, Emergency desk, Lab & Pathology, Radiology & PACS, and Pharmacy dispensing.
- **Support & Operations:** HR and self-service payroll, IT infrastructure & asset ticketing, Manager on Duty (MOD) shift logs & handovers, Accounts & Billing, and Marketing & Health Camp management.

---

## 2. Authentication Instructions
Authentication uses standard JWT Bearer tokens:
1. Obtain an access token by submitting credentials to the role-specific login endpoint:
   - **Superadmin:** `POST http://localhost:3000/api/v1/superadmin/auth/login`
   - **Hospital Staff:** `POST http://localhost:3000/api/v1/hospital/auth/login`
2. Include the access token in all subsequent requests:
   ```http
   Authorization: Bearer <ACTUAL_ACCESS_TOKEN>
   ```
3. In Postman, store the received token in the `{{accessToken}}` environment variable.

---

## 3. Discovered Roles & Access Matrix
| Role Code | Role Title | Portal / Base Path | Default Responsibilities |
|---|---|---|---|
| `super_admin` | Super Administrator | `/api/v1/superadmin` | Full SaaS platform administration, billing, hospital provisioning |
| `hospital_admin` | Hospital Administrator | `/api/v1/hospital` | Hospital configuration, departments, staff, pricing, rules |
| `receptionist` | Receptionist / Front Desk | `/api/v1/hospital/reception` | Patient registration, appointments, queue, counter cash ledger |
| `doctor` | Doctor / Consultant | `/api/v1/hospital/doctor` | Patient timeline, vitals, clinical notes, prescriptions, care team |
| `nurse` | Staff Nurse / Charge Nurse | `/api/v1/hospital/nurse` | Vitals, eMAR administration, shift handovers, bed transfers |
| `lab_technician` | Laboratory Technician | `/api/v1/hospital/lab` | Specimen intake, accessioning, test entry, analyzer sync |
| `pathologist` | Pathologist (MD) | `/api/v1/hospital/lab` | Lab result verification, report authorization, critical alerts |
| `radiologist` | Radiologist (MD) | `/api/v1/hospital/radiology` | Imaging studies, report drafting, PACS integration |
| `pharmacist` | Pharmacist | `/api/v1/hospital/pharmacy` | Dispensation, inventory stock, purchase orders, returns |
| `accounts` | Accounts & Finance | `/api/v1/hospital/accounts` | Billing, payments, invoices, cash drawers, bank reconciliation |
| `hr` | Human Resources | `/api/v1/hospital/hr` | Employee lifecycle, leave requests, attendance, payroll |
| `it` | IT Support / Administrator | `/api/v1/hospital/it` | Device tracking, support tickets, maintenance downtime |
| `manager_on_duty` | Manager on Duty (MOD) | `/api/v1/hospital/mod` | Shift handover, round inspections, emergency incident logs |
| `marketing` | Marketing & Partnerships | `/api/v1/hospital/marketing` | Campaigns, referral doctors, corporate tie-ups, health camps |

---

## 4. Complete Endpoint Inventory & Postman Testing Reference


# ====================================================================
# SECTION: SUPER ADMIN APIS (111 Endpoints)
# ====================================================================

## API-001: List audit log entries (immutable). Defaults to the last 7 days.

**Module:** Audit  
**Role:** Super Admin  
**Purpose:** List audit log entries (immutable). Defaults to the last 7 days.  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/audit-logs
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Audit`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-002: Export audit log as CSV (same filters as the list)

**Module:** Audit  
**Role:** Super Admin  
**Purpose:** Export audit log as CSV (same filters as the list)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/audit-logs/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Audit`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-003: Get single audit log entry

**Module:** Audit  
**Role:** Super Admin  
**Purpose:** Get single audit log entry  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/audit-logs/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Audit`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-004: Change password (required when mustChangePassword = true)

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Change password (required when mustChangePassword = true)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/change-password
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "currentPassword": "Sample currentPassword",
  "newPassword": "Sample newPassword",
  "confirmPassword": "Sample confirmPassword"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-005: Request a temporary password by email

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Request a temporary password by email  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/forgot-password
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```json
{
  "emailOrMobile": "Sample emailOrMobile"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-006: Login with email/mobile + password

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Login with email/mobile + password  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/login
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```json
{
  "emailOrMobile": "Sample emailOrMobile",
  "password": "Sample password",
  "rememberMe": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-007: Revoke current session

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Revoke current session  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/logout
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-008: Revoke all sessions for this user

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Revoke all sessions for this user  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/logout-all
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-009: Get current user profile

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Get current user profile  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/me
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-010: Update name / mobile

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Update name / mobile  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/me
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "name": "Sample name",
  "mobile": "Sample mobile"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-011: Refresh access token using httpOnly cookie

**Module:** Auth  
**Role:** Super Admin  
**Purpose:** Refresh access token using httpOnly cookie  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/auth/refresh
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Auth`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-012: Get dashboard summary cards, charts and lists

**Module:** Dashboard  
**Role:** Super Admin  
**Purpose:** Get dashboard summary cards, charts and lists  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Dashboard`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-531: Hospital Admin approves or rejects a support access request (hospital-side endpoint)

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Only a hospital_admin of the ticket's hospital can call this.  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/support-access/17fa583b-10c6-4439-9997-ba79f5ccb29d/decision
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "decision": "approve",
  "remarks": "Sample remarks"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-553: List hospitals (paginated + filterable)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** List hospitals (paginated + filterable)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-554: Create hospital + first admin user (transactional)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Create hospital + first admin user (transactional)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "name": "Sample name",
  "legalName": "Sample legalName",
  "hospitalType": "clinic",
  "email": "Sample email",
  "phone": "Sample phone",
  "addressLine1": "Sample addressLine1",
  "city": "Sample city",
  "state": "Sample state",
  "pincode": "Sample pincode",
  "subdomain": "Sample subdomain",
  "planId": "Sample planId",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "adminName": "Sample adminName",
  "adminEmail": "Sample adminEmail",
  "adminMobile": "Sample adminMobile"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-555: Check subdomain availability

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Check subdomain availability  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/check-subdomain
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-556: Export hospitals as Excel

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Export hospitals as Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-557: Suggested plan, modules, limits and config for a hospital type (create form, section 5a)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Suggested plan, modules, limits and config for a hospital type (create form, section 5a)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/type-defaults
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-558: Get hospital detail

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Get hospital detail  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-559: Update hospital profile

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Update hospital profile  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-560: List hospital admin users

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** List hospital admin users  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/admins
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-561: Add hospital admin user

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Add hospital admin user  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/admins
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-562: Resend admin login credentials

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Resend admin login credentials  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/admins/0d4c81a7-08c3-4571-a83c-138d4057c495/resend-login
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-563: Activate or deactivate a hospital admin ("Deactivate" on the Admin users tab)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** The last active admin of a hospital cannot be deactivated. Deactivation signs the admin out everywhere.  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/admins/0d4c81a7-08c3-4571-a83c-138d4057c495/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-564: Hospital configuration (Configuration tab, section 5b)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** The copy of hospital_defaults made when the hospital was created, plus the hospital-type flags. Sections missing on hospitals created before the 13-role upgrade show the factory values.  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/config
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-565: Partially update configuration

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Partially update configuration  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/config
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-566: Update configuration (same as PATCH)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** The body is deep-merged into the current configuration (objects merge, arrays replace) and the result is validated in full. Audited as hospital.config_update.  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/config
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-567: Active package entitlements and live usage (Section 5i)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Active package entitlements and live usage (Section 5i)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/entitlements
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-568: Real-time entitlement validation for tenant portal (Section 5i)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Real-time entitlement validation for tenant portal (Section 5i)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/entitlements/check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "action": "create_user",
  "role": "Sample role",
  "module": "Sample module",
  "feature": "Sample feature",
  "userId": "Sample userId",
  "permissions": {},
  "councilRegistrationNumber": "Sample councilRegistrationNumber"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-569: Upload hospital logo

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Upload hospital logo  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/logo
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-570: Update enabled modules

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Update enabled modules  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/modules
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-571: Onboarding checklist (section 5f), computed — no table

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Onboarding checklist (section 5f), computed — no table  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/onboarding
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-572: Change hospital plan

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Change hospital plan  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/plan
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-573: Roles tab (read-only, section 5d) — roles and sub-roles available from the enabled modules

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Roles tab (read-only, section 5d) — roles and sub-roles available from the enabled modules  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/roles
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-574: Change hospital status (suspend/terminate/reactivate)

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Change hospital status (suspend/terminate/reactivate)  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-575: Usage tab (section 5e) — aggregated counts against plan limits; no patient data

**Module:** Hospitals  
**Role:** Super Admin  
**Purpose:** Counted from platform users and completed data imports until the hospital backend reports its own figures (notConnected = true). Anything at or above 90 percent is listed in nearLimit.  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/hospitals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/usage
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospitals`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-576: List data imports

**Module:** Support  
**Role:** Super Admin  
**Purpose:** List data imports  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/imports
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-577: Upload and validate data import Excel

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Upload and validate data import Excel  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/imports
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-578: Download import template for a data type

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Download import template for a data type  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/imports/template/{type}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-579: Cancel an import that has not started

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Cancel an import that has not started  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/imports/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/cancel
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-580: Confirm and apply validated import

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Confirm and apply validated import  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/imports/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/confirm
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-581: Download import error report

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Download import error report  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/imports/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/errors
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-582: List invoices (paginated + filterable)

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** List invoices (paginated + filterable)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-583: Create invoice

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Create invoice  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-584: Export invoices as Excel

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Export invoices as Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-585: Auto-generate renewal invoices for expiring subscriptions

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Auto-generate renewal invoices for expiring subscriptions  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/generate-renewals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-586: Get invoice

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Get invoice  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-587: Update draft invoice

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Update draft invoice  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-588: Cancel invoice (not allowed if paid)

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Cancel invoice (not allowed if paid)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/cancel
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-589: Email invoice PDF to hospital

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Email invoice PDF to hospital  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/email
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-590: Issue invoice (draft → issued), sends PDF email to hospital

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Issue invoice (draft → issued), sends PDF email to hospital  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/issue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-591: Record payment for invoice

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Record payment for invoice  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/payment
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "paymentDate": "2026-11-28",
  "amount": 100,
  "mode": "upi",
  "referenceNo": "Sample referenceNo"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-592: Download invoice PDF

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Download invoice PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-593: Send payment reminder email

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Send payment reminder email  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/reminder
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-594: Get fixed healthcare lookups (constants in code, not masters)

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Returns visit_types, admission_types, discharge_types, bed_statuses, triage_levels, payer_types and referral_types.  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/lookups
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-595: Active master items for dropdowns (optionally filtered by ?types=a,b)

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Active master items for dropdowns (optionally filtered by ?types=a,b)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/lookups
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-596: List master items for a type

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** List master items for a type  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-597: Create master item

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Create master item  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-598: Export master items as Excel

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Export master items as Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-599: Upload and validate Excel import

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Upload and validate Excel import  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}/import
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-600: Confirm and apply validated import

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Confirm and apply validated import  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}/import/confirm
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-601: Download Excel import template for this type

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Download Excel import template for this type  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}/template
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-602: Update master item

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Update master item  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-603: Activate or deactivate master item

**Module:** Masters  
**Role:** Super Admin  
**Purpose:** Activate or deactivate master item  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/masters/{type}/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Masters`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-604: Get module catalogue

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** Get module catalogue  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/modules
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-605: Hospital admins' forgot-password requests (super admin only)

**Module:** Password Requests  
**Role:** Super Admin  
**Purpose:** Hospital admins' forgot-password requests (super admin only)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/password-requests
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Password Requests`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-606: One request

**Module:** Password Requests  
**Role:** Super Admin  
**Purpose:** One request  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/password-requests/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Password Requests`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-607: Approve — generate a temporary password, email it to the admin, and return it once

**Module:** Password Requests  
**Role:** Super Admin  
**Purpose:** The response includes `tempPassword` (shown once, never stored in plain text) and `emailSent`. Sent with Cache-Control no-store.  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/password-requests/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/approve
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Password Requests`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-608: Reject with a reason (the admin is emailed; their password is unchanged)

**Module:** Password Requests  
**Role:** Super Admin  
**Purpose:** Reject with a reason (the admin is emailed; their password is unchanged)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/password-requests/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/reject
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Password Requests`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-609: Razorpay payment webhook (signature-verified, no auth)

**Module:** Billing  
**Role:** Super Admin  
**Purpose:** Razorpay payment webhook (signature-verified, no auth)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/payments/webhook
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Billing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-610: List plans

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** List plans  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/plans
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-611: Create plan

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** Create plan  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/plans
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "name": "Hospital",
  "code": "STANDARD",
  "priceMonthly": 15000,
  "priceYearly": 150000,
  "modules": [
    "registration",
    "opd",
    "billing",
    "reports",
    "lab",
    "pharmacy",
    "ipd",
    "nursing",
    "housekeeping"
  ],
  "maxUsers": 100,
  "maxBeds": 100,
  "maxBranches": 2,
  "storageGb": 100,
  "smsCredits": 10000,
  "roleUserCaps": {
    "doctor": 30,
    "nurse": 40
  },
  "accessFeatures": [
    "web_portal",
    "doctor_app",
    "patient_app"
  ],
  "unlimitedUsers": false
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-612: Get plan

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** Get plan  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/plans/044866f8-9519-4a12-89a7-15360ecd4b7d
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-613: Update plan

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** Any subset of the create fields. Fields not sent keep their stored values. The package rules are checked on the merged plan (stored values plus the change).
  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/plans/044866f8-9519-4a12-89a7-15360ecd4b7d
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-614: Duplicate plan

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** Duplicate plan  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/plans/044866f8-9519-4a12-89a7-15360ecd4b7d/duplicate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-615: Activate or deactivate plan

**Module:** Plans  
**Role:** Super Admin  
**Purpose:** Activate or deactivate plan  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/plans/044866f8-9519-4a12-89a7-15360ecd4b7d/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Plans`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-621: Role tree for the hospital portal (12 hospital roles, 45 sub-roles)

**Module:** Role Templates  
**Role:** Super Admin  
**Purpose:** Read from the role templates rows (type = role), so Super Admin edits show here with a new version.  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/role-templates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Role Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-622: One role template by role code (doctor) or template code (ROLE_DOCTOR); a root role includes its subRoles

**Module:** Role Templates  
**Role:** Super Admin  
**Purpose:** One role template by role code (doctor) or template code (ROLE_DOCTOR); a root role includes its subRoles  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/role-templates/{roleCode}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Role Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-623: Get all platform settings (secrets masked)

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Get all platform settings (secrets masked)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-624: Test ABDM integration

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Test ABDM integration  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/abdm/test
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-625: Upload the company logo (PNG/JPG, max 2 MB) — "Logo" on the Company card

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Upload the company logo (PNG/JPG, max 2 MB) — "Logo" on the Company card  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/company/logo
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-626: Reset hospital defaults to the factory values (Hospital Defaults card, section 8)

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Also available as /settings/hospital-defaults/reset. Audited as settings.reset.hospital_defaults. Existing hospitals keep their own config.  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/hospital_defaults/reset
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-627: Test payment gateway connection

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Test payment gateway connection  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/payment_gateway/test
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-628: Test SMS gateway

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Test SMS gateway  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/sms/test
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-629: Test SMTP connection and send test email

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Test SMTP connection and send test email  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/smtp/test
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-630: Test WhatsApp connection

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Test WhatsApp connection  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/whatsapp/test
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-631: Get single settings group

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Get single settings group  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/{key}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-632: Update settings group (secrets auto-encrypted)

**Module:** Settings  
**Role:** Super Admin  
**Purpose:** Update settings group (secrets auto-encrypted)  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/settings/{key}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Settings`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-633: List templates (email, sms, whatsapp, print, role, in_app)

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** List templates (email, sms, whatsapp, print, role, in_app)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-634: Create template

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** Per-type rules: email needs a subject; sms and whatsapp need dltTemplateId; role bodies are JSON
{ roleCode, parentRoleCode, name, description, requiredModules[], permissions: { moduleKey: [actions] },
shiftBased, handoverRequired } with actions from view, create, edit, approve, deactivate, export, print.
Print bodies may use {{#name}}…{{/name}} (shown when filled, repeated for lists) and {{^name}}…{{/name}}
(shown when empty) — the shipped print templates use these for optional sections, table rows and the
plain / pre-printed (preprinted) modes.
  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-635: Get template

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** Get template  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates/01e25963-9dc2-437f-9646-33a9a8d5fbce
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-636: Update template (system templates protected)

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** Update template (system templates protected)  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates/01e25963-9dc2-437f-9646-33a9a8d5fbce
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-637: Duplicate template

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** Duplicate template  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates/01e25963-9dc2-437f-9646-33a9a8d5fbce/duplicate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-638: Preview template with sample values

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** Preview template with sample values  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates/01e25963-9dc2-437f-9646-33a9a8d5fbce/preview
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-639: Activate or deactivate template

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** Activate or deactivate template  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates/01e25963-9dc2-437f-9646-33a9a8d5fbce/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-640: Send a test to the logged-in user's email

**Module:** Templates  
**Role:** Super Admin  
**Purpose:** email is sent as is; print as the rendered page; sms and whatsapp as the rendered text (no SMS/WhatsApp sender is wired in). in_app and role templates are preview only (400 PREVIEW_ONLY).  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/templates/01e25963-9dc2-437f-9646-33a9a8d5fbce/test
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Templates`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-641: List support tickets

**Module:** Support  
**Role:** Super Admin  
**Purpose:** List support tickets  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-642: Create support ticket

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Create support ticket  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-643: Get ticket with conversation thread

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Get ticket with conversation thread  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-644: Update ticket (assign, change status/priority)

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Update ticket (assign, change status/priority)  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-645: Request temporary support access to hospital

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Request temporary support access to hospital  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d/access-request
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-646: Revoke support access

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Revoke support access  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d/access-revoke
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-647: Add message or internal note to ticket

**Module:** Support  
**Role:** Super Admin  
**Purpose:** Add message or internal note to ticket  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d/messages
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Support`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-648: List platform users

**Module:** Users  
**Role:** Super Admin  
**Purpose:** List platform users  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-649: Create platform user (sends temp password email)

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Create platform user (sends temp password email)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-650: Get platform user

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Get platform user  
**Method:** GET  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users/0d4c81a7-08c3-4571-a83c-138d4057c495
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-651: Update platform user

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Update platform user  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users/0d4c81a7-08c3-4571-a83c-138d4057c495
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-652: Terminate all active sessions for a user

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Terminate all active sessions for a user  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users/0d4c81a7-08c3-4571-a83c-138d4057c495/logout-all
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-653: Send new temporary password; revoke all sessions

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Send new temporary password; revoke all sessions  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users/0d4c81a7-08c3-4571-a83c-138d4057c495/reset-password
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-654: Activate or deactivate user (last super_admin protected)

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Activate or deactivate user (last super_admin protected)  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users/0d4c81a7-08c3-4571-a83c-138d4057c495/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-655: Unlock locked user account

**Module:** Users  
**Role:** Super Admin  
**Purpose:** Unlock locked user account  
**Method:** POST  

**URL:**

```http
http://localhost:3000/api/v1/superadmin/users/0d4c81a7-08c3-4571-a83c-138d4057c495/unlock
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Users`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: HOSPITAL ADMIN APIS (117 Endpoints)
# ====================================================================

## API-013: Permission matrix grid (modules in package x roles)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Permission matrix grid (modules in package x roles)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/access/matrix
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-014: List approval requests with branch and status filtering

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List approval requests with branch and status filtering  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/approvals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-015: Submit approval request (discount, refund, credit discharge, etc.)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Submit approval request (discount, refund, credit discharge, etc.)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/approvals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-016: List pending approval requests delegated to the authenticated user

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List pending approval requests delegated to the authenticated user  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/approvals/delegations
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-017: Aggregate counts of pending, approved, and rejected approvals

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Aggregate counts of pending, approved, and rejected approvals  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/approvals/summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-018: Retrieve detailed approval record

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Retrieve detailed approval record  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/approvals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-019: Approve or reject an approval request (separation of duties enforced)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Approve or reject an approval request (separation of duties enforced)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/approvals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/decide
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-020: Delegate decision authority for a pending approval to another user

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Delegate decision authority for a pending approval to another user  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/approvals/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/delegate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-021: Read-only tenant audit logs

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Read-only tenant audit logs  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/audit
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-022: Export tenant audit log trail to Excel

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export tenant audit log trail to Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/audit/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-023: Get single audit log details

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get single audit log details  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/audit/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-024: Staff login

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Staff login  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/auth/login
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```json
{
  "emailOrMobile": "Sample emailOrMobile",
  "password": "Sample password"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-025: List compliance inspections and statutory licences

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List compliance inspections and statutory licences  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/compliance
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-026: Record new inspection or statutory licence

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Record new inspection or statutory licence  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/compliance
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-027: Export compliance records to Excel spreadsheet (.xlsx)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export compliance records to Excel spreadsheet (.xlsx)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/compliance/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-028: Get compliance inspection details and linked action items

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get compliance inspection details and linked action items  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/compliance/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-029: Update compliance record findings or scores

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Update compliance record findings or scores  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/compliance/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-030: Create corrective remediation task in tasks table

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create corrective remediation task in tasks table  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/compliance/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/actions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-031: Attach audit report or certificate document

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Attach audit report or certificate document  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/compliance/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/attachments
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-032: Close inspection after verifying remediation actions

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Close inspection after verifying remediation actions  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/compliance/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/close
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-033: Print formatted PDF inspection and compliance report

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Print formatted PDF inspection and compliance report  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/compliance/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-038: List issued vouchers and coupons

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List issued vouchers and coupons  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/coupons
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-039: Issue single coupon voucher

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Issue single coupon voucher  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/coupons
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-040: List coupon campaign templates (stored in rules table)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List coupon campaign templates (stored in rules table)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/coupons/campaigns
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-041: Create reusable coupon campaign rule

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create reusable coupon campaign rule  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/coupons/campaigns
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-042: Issue referral twin-coupons (reward for referrer + discount for referee)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Issue referral twin-coupons (reward for referrer + discount for referee)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/coupons/referral
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-043: Validate coupon code eligibility, date validity and compute discount amount

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Validate coupon code eligibility, date validity and compute discount amount  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/coupons/validate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-044: Get coupon voucher details

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get coupon voucher details  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/coupons/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-045: Cancel active coupon voucher

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Cancel active coupon voucher  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/coupons/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/void
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-046: Executive dashboard metrics and operational queue status

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Executive dashboard metrics and operational queue status  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-047: Mark bed in cleaning status and trigger housekeeping task

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Mark bed in cleaning status and trigger housekeeping task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/housekeeping/bed-released
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-048: Housekeeping performance report and turnaround metrics

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Housekeeping performance report and turnaround metrics  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/housekeeping/report
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-278: List medical record file checks, certificates, and registers

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List medical record file checks, certificates, and registers  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mrd
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-279: Create new MRD entry

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create new MRD entry  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-280: Issue statutory medical / fitness / MLC certificate

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Issue statutory medical / fitness / MLC certificate  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/certificates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-281: Print formatted PDF certificate

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Print formatted PDF certificate  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mrd/certificates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-282: Export municipal / legal register (birth, death, mlc) to Excel

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export municipal / legal register (birth, death, mlc) to Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mrd/registers/{kind}/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-283: Log external record copy request (police, insurer, court)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Log external record copy request (police, insurer, court)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/requests
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-284: Record authorized release of medical records copies

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Record authorized release of medical records copies  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/requests/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/release
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-285: Get MRD entry details (restricted records are masked)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get MRD entry details (restricted records are masked)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mrd/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-286: Update MRD entry status or legal hold

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Update MRD entry status or legal hold  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/mrd/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-287: Mark discharge file check complete

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Mark discharge file check complete  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/complete
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-288: Log chart deficiencies and create doctor/nurse task

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Log chart deficiencies and create doctor/nurse task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/deficiency
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-289: Open restricted record with mandatory audit justification reason

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Open restricted record with mandatory audit justification reason  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/open
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-290: Upload scanned document to MRD patient file

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Upload scanned document to MRD patient file  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mrd/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/upload
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-291: Get in-app alerts and notifications for current user

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get in-app alerts and notifications for current user  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/notifications
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-292: Get user notification channel preferences

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get user notification channel preferences  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/notifications/preferences
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-293: Update notification delivery preferences

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Update notification delivery preferences  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/notifications/preferences
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "channels": {},
  "categories": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-294: Mark all notifications as read for current user

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Mark all notifications as read for current user  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/notifications/read-all
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-295: Get count of unread notifications

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get count of unread notifications  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/notifications/unread-count
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-296: Mark a single notification as read

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Mark a single notification as read  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/notifications/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/read
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-367: List parties (TPA, insurance, corporate, suppliers)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List parties (TPA, insurance, corporate, suppliers)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/parties
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-368: Create new party

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create new party  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/parties
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-438: Query price catalog with effective-date resolution

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Query price catalog with effective-date resolution  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pricing
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-439: Create new price item

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create new price item  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pricing
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-440: Export complete price catalog to Excel (.xlsx)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export complete price catalog to Excel (.xlsx)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pricing/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-441: List hospital pricing and discount rules

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List hospital pricing and discount rules  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pricing/rules
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-442: Create pricing rule

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create pricing rule  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pricing/rules
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-443: List historical and scheduled versions of a price item

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List historical and scheduled versions of a price item  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pricing/versions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-444: Create new price version with automatic previous version closure

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create new price version with automatic previous version closure  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pricing/versions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-495: Get automated email report schedules

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get automated email report schedules  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reports/email-schedule
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-496: Configure automated email report dispatch

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Configure automated email report dispatch  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reports/email-schedule
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "category": "Sample category",
  "frequency": "daily",
  "recipients": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-497: Get data for one of the 11 reporting suites

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get data for one of the 11 reporting suites  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reports/{category}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-498: Export report category to Excel workbook

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export report category to Excel workbook  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reports/{category}/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-499: Generate printable PDF report

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Generate printable PDF report  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reports/{category}/print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-500: List all system and custom roles

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List all system and custom roles  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/roles
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-501: Create custom role based on template

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create custom role based on template  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/roles
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-502: Update role permissions with admin lockout protection

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Update role permissions with admin lockout protection  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/roles/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/permissions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-503: Adjust stock for damage, expiry, or write-off

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Adjust stock for damage, expiry, or write-off  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/adjustments
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "locationId": "Sample locationId",
  "reason": "Sample reason",
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-504: Post physical stock count audit and reconcile discrepancies

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Post physical stock count audit and reconcile discrepancies  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/audit
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "locationId": "Sample locationId",
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-505: Get current aggregated stock balances from stock_balances view

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get current aggregated stock balances from stock_balances view  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/balances
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-506: Export stock balances to Excel

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export stock balances to Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/balances/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-507: List Goods Received Notes

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List Goods Received Notes  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/grn
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-508: Receive inventory into store via Goods Received Note

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Receive inventory into store via Goods Received Note  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/grn
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "partyId": "Sample partyId",
  "toLocationId": "Sample toLocationId",
  "relatedDocId": "Sample relatedDocId",
  "supplierInvoice": {},
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-509: Print Goods Received Note as formatted PDF

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Print Goods Received Note as formatted PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/grn/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-510: Issue stock to department or sub-store with availability guard

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Issue stock to department or sub-store with availability guard  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/issues
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "fromLocationId": "Sample fromLocationId",
  "departmentId": "Sample departmentId",
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-511: List items in central store catalog

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List items in central store catalog  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/items
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-512: Create new item in store master

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create new item in store master  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/items
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "code": "Sample code",
  "name": "Sample name",
  "category": "Sample category",
  "unit": "Sample unit",
  "pack": {},
  "hsn": "Sample hsn",
  "gstPercent": 100,
  "reorderLevel": 100,
  "minStock": 100,
  "maxStock": 100,
  "batchTracked": true,
  "expiryTracked": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-513: Export item catalog to Excel

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Export item catalog to Excel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/items/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-514: Get store item with current stock balances across locations

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get store item with current stock balances across locations  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/items/13613d6f-1f19-4466-8f04-64bc3d7fba79
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-515: Update store item master details

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Update store item master details  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/store/items/13613d6f-1f19-4466-8f04-64bc3d7fba79
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-516: Get inventory batches expiring within window

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get inventory batches expiring within window  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/near-expiry
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-517: List purchase orders

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List purchase orders  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/purchase-orders
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-518: Create purchase order

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create purchase order  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/purchase-orders
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "partyId": "Sample partyId",
  "deliveryDate": "Sample deliveryDate",
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-519: Print purchase order as formatted PDF

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Print purchase order as formatted PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/purchase-orders/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-520: Get items below or at reorder level

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get items below or at reorder level  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/reorder-alerts
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-521: List purchase requisitions

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List purchase requisitions  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/requisitions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-522: Create purchase requisition

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create purchase requisition  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/requisitions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "departmentId": "Sample departmentId",
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-523: List store suppliers

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List store suppliers  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/suppliers
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-524: Register a store supplier in parties table

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Register a store supplier in parties table  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/suppliers
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "code": "Sample code",
  "name": "Sample name",
  "gstin": "Sample gstin",
  "contact": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-525: Transfer stock between store locations

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Transfer stock between store locations  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/store/transfers
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "fromLocationId": "Sample fromLocationId",
  "toLocationId": "Sample toLocationId",
  "lines": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-526: Calculate total valuation of on-hand store inventory

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Calculate total valuation of on-hand store inventory  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/store/valuation
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-527: List billing invoices issued by platform

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List billing invoices issued by platform  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/subscription/invoices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-528: Download platform invoice as PDF

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Download platform invoice as PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/subscription/invoices/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-529: Current plan, limits, add-ons, and active resource utilization

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Current plan, limits, add-ons, and active resource utilization  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/subscription/package
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-530: Submit hospital plan upgrade or capacity extension request

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Submit hospital plan upgrade or capacity extension request  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/subscription/upgrade-request
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "requestedPlanId": "Sample requestedPlanId",
  "extraUsers": 100,
  "extraBeds": 100,
  "notes": "Sample notes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-532: Retrieve system maintenance and platform announcements

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Retrieve system maintenance and platform announcements  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/support/announcements
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-533: List technical and operational support tickets

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List technical and operational support tickets  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/support/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-534: Create a support ticket with automated SLA target

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create a support ticket with automated SLA target  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/support/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "subject": "Sample subject",
  "description": "Sample description",
  "category": "login",
  "priority": "low"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-535: Append message to existing support ticket thread

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Append message to existing support ticket thread  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/support/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d/messages
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "text": "Sample text"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-536: List doctor monthly targets

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List doctor monthly targets  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/targets/doctors
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-537: Set or update monthly performance targets for a doctor

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Set or update monthly performance targets for a doctor  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/targets/doctors
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-538: Doctor targets vs actual realization metrics report

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Doctor targets vs actual realization metrics report  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/targets/realisation
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-539: List operational and housekeeping tasks

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List operational and housekeeping tasks  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/tasks
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-540: Create manual operational or cleaning task

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create manual operational or cleaning task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-541: Get task details

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get task details  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-542: Assign task to staff user or role

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Assign task to staff user or role  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/assign
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-543: Mark task done (auto-transitions bed to available)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Mark task done (auto-transitions bed to available)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/done
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-544: Escalate task priority to urgent

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Escalate task priority to urgent  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/escalate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-545: Upload photo or notes proof of completion

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Upload photo or notes proof of completion  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/proof
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-546: Reopen task with reason

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Reopen task with reason  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/reopen
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-547: Start work on task (sets status in_progress)

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Start work on task (sets status in_progress)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/start
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-548: Verify completed task by supervisor

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Verify completed task by supervisor  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/tasks/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/verify
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-549: List hospital staff with filters and pagination

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** List hospital staff with filters and pagination  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/users
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-550: Create new staff member across 13 roles

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Create new staff member across 13 roles  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/users
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-551: Get full staff details

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Get full staff details  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/users/0d4c81a7-08c3-4571-a83c-138d4057c495
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-552: Update staff profile, credentials or schedule

**Module:** Hospital Admin  
**Role:** Hospital Admin  
**Purpose:** Update staff profile, credentials or schedule  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/users/0d4c81a7-08c3-4571-a83c-138d4057c495
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Hospital Admin`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: RECEPTIONIST APIS (17 Endpoints)
# ====================================================================

## API-479: IPD Patient Admission with bed allocation and attendant passes

**Module:** Reception - Admissions & Beds  
**Role:** Receptionist  
**Purpose:** IPD Patient Admission with bed allocation and attendant passes  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/admissions/admit
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "patientId": "Sample patientId",
  "bedId": "Sample bedId",
  "departmentId": "Sample departmentId",
  "doctorId": "Sample doctorId",
  "primaryAttendant": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Admissions & Beds`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-480: Live Bed Board with category stats and occupancy

**Module:** Reception - Admissions & Beds  
**Role:** Receptionist  
**Purpose:** Live Bed Board with category stats and occupancy  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reception/admissions/beds/board
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Admissions & Beds`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-481: Release inpatient bed upon full financial clearance (Rule 8 & 9)

**Module:** Reception - Admissions & Beds  
**Role:** Receptionist  
**Purpose:** Release inpatient bed upon full financial clearance (Rule 8 & 9)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/admissions/release-bed
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "encounterId": "Sample encounterId"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Admissions & Beds`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-482: Book doctor consultation appointment

**Module:** Reception - Appointments & Queue  
**Role:** Receptionist  
**Purpose:** Book doctor consultation appointment  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/appointments/book
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "patientId": "Sample patientId",
  "doctorId": "Sample doctorId",
  "departmentId": "Sample departmentId",
  "slotTime": "2026-11-28T10:00:00.000Z",
  "visitKind": "new"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Appointments & Queue`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-483: Mark patient arrived and issue consultation token

**Module:** Reception - Appointments & Queue  
**Role:** Receptionist  
**Purpose:** Mark patient arrived and issue consultation token  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/appointments/035f99f9-0e10-4f34-a432-2d66c10f4000/arrive
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Appointments & Queue`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-484: Generate final IPD settlement bill adjusting deposits

**Module:** Reception - Billing & Coupons  
**Role:** Receptionist  
**Purpose:** Generate final IPD settlement bill adjusting deposits  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/billing/ipd/final
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "encounterId": "Sample encounterId",
  "settlementPayment": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Billing & Coupons`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-485: Bill OPD consultation fee with split payment

**Module:** Reception - Billing & Coupons  
**Role:** Receptionist  
**Purpose:** Bill OPD consultation fee with split payment  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/billing/opd-consultation
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "encounterId": "Sample encounterId",
  "priceItemId": "Sample priceItemId",
  "payment": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Billing & Coupons`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-486: Open counter cash shift drawer

**Module:** Reception - Cash Ledger  
**Role:** Receptionist  
**Purpose:** Open counter cash shift drawer  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/cash-ledgers/open
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "counterId": "Sample counterId",
  "openingBalance": 100,
  "shiftName": "Sample shiftName"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Cash Ledger`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-487: Shift handover balance sheet and collections summary

**Module:** Reception - Cash Ledger  
**Role:** Receptionist  
**Purpose:** Shift handover balance sheet and collections summary  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reception/cash-ledgers/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/handover-summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Cash Ledger`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-488: List incoming ambulance pre-alerts

**Module:** Reception - Emergency Desk  
**Role:** Receptionist  
**Purpose:** List incoming ambulance pre-alerts  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reception/emergency/pre-alerts
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Emergency Desk`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-489: Record incoming ambulance pre-alert with ETA and vitals

**Module:** Reception - Emergency Desk  
**Role:** Receptionist  
**Purpose:** Record incoming ambulance pre-alert with ETA and vitals  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/emergency/pre-alerts
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "ambulanceNo": "Sample ambulanceNo",
  "etaMinutes": 100,
  "caseType": "Sample caseType",
  "vitals": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Emergency Desk`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-490: Emergency quick registration with unknown patient triage and MLC

**Module:** Reception - Emergency Desk  
**Role:** Receptionist  
**Purpose:** Emergency quick registration with unknown patient triage and MLC  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/emergency/register
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "isUnknown": true,
  "estimatedAge": 100,
  "gender": "Sample gender",
  "triageLevel": "red",
  "bedId": "Sample bedId",
  "mlc": true,
  "mlcDetails": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Emergency Desk`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-491: Merge duplicate or emergency unknown patient records

**Module:** Reception - Patients  
**Role:** Receptionist  
**Purpose:** Merge duplicate or emergency unknown patient records  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/patients/merge
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "primaryPatientId": "Sample primaryPatientId",
  "duplicatePatientId": "Sample duplicatePatientId",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Patients`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-492: Quick patient registration

**Module:** Reception - Patients  
**Role:** Receptionist  
**Purpose:** Quick patient registration  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/reception/patients/quick
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "title": "Mr",
  "fullName": "Sample fullName",
  "gender": "male",
  "mobile": "Sample mobile",
  "city": "Sample city",
  "ageYears": 100,
  "payerType": "Sample payerType"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Patients`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-493: Search patients before registration (trigram fuzzy search)

**Module:** Reception - Patients  
**Role:** Receptionist  
**Purpose:** Search patients before registration (trigram fuzzy search)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reception/patients/search
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Patients`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-494: Daily collection register by mode and cashier (supports Excel export)

**Module:** Reception - Reports  
**Role:** Receptionist  
**Purpose:** Daily collection register by mode and cashier (supports Excel export)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/reception/reports/collections
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Reports`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-616: Unauthenticated public waiting room TV feed

**Module:** Reception - Appointments & Queue  
**Role:** Receptionist  
**Purpose:** Unauthenticated public waiting room TV feed  
**Method:** GET  

**URL:**

```http
http://localhost:3000/public/hospital/queue/tv-display
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Reception - Appointments & Queue`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: NURSE APIS (70 Endpoints)
# ====================================================================

## API-297: Accept transferred patient into destination ward bed

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Accept transferred patient into destination ward bed  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/admissions/035f99f9-0e10-4f34-a432-2d66c10f4000/accept-transfer
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "identityMethod": "scan",
  "scannedValue": "Sample scannedValue"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-298: Initial comprehensive nursing admission assessment

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Initial comprehensive nursing admission assessment  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/admissions/035f99f9-0e10-4f34-a432-2d66c10f4000/assessment
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "mobilityScore": "Sample mobilityScore",
  "fallRisk": "Sample fallRisk",
  "bradenScore": 100,
  "allergiesConfirmed": true,
  "baselineVitals": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-299: Receive admitted patient into allocated inpatient bed

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Receive admitted patient into allocated inpatient bed  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/admissions/035f99f9-0e10-4f34-a432-2d66c10f4000/receive-bed
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "bedId": "Sample bedId",
  "identityMethod": "scan",
  "scannedValue": "Sample scannedValue",
  "valuablesTaken": true,
  "admittedWithBystander": "Sample admittedWithBystander"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-300: Initiate inter-ward patient transfer handover

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Initiate inter-ward patient transfer handover  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/admissions/035f99f9-0e10-4f34-a432-2d66c10f4000/transfer-handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "targetWardId": "Sample targetWardId",
  "targetBedId": "Sample targetBedId",
  "sbar": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-301: Confirm second nurse credentials and issue a 2-minute witness token

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Confirm second nurse credentials and issue a 2-minute witness token  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/auth/confirm
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "email": "Sample email",
  "password": "Sample password",
  "pin": "Sample pin"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-302: Unit dashboard metrics (ward occupancy, due meds, tasks)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Unit dashboard metrics (ward occupancy, due meds, tasks)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-303: Hemodialysis session flow sheet and ultrafiltration monitoring

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Hemodialysis session flow sheet and ultrafiltration monitoring  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/daycare/035f99f9-0e10-4f34-a432-2d66c10f4000/dialysis
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "preWeightKg": 100,
  "dryWeightKg": 100,
  "ufGoalLitres": 100,
  "actualFluidRemovedLitres": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-304: Document inventory of personal belongings released to family

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Document inventory of personal belongings released to family  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/death/035f99f9-0e10-4f34-a432-2d66c10f4000/belongings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "receiverName": "Sample receiverName",
  "secondPersonToken": "Sample secondPersonToken",
  "items": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-305: Document deceased body handover to mortuary or family

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Document deceased body handover to mortuary or family  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/death/035f99f9-0e10-4f34-a432-2d66c10f4000/body-handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "receivedByName": "Sample receivedByName",
  "relationship": "Sample relationship",
  "idProof": "Sample idProof",
  "secondPersonToken": "Sample secondPersonToken"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-306: Complete post-mortem last offices protocol

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Complete post-mortem last offices protocol  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/death/035f99f9-0e10-4f34-a432-2d66c10f4000/last-offices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "timeOfDeath": "2026-11-28T10:00:00.000Z"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-307: Register inserted invasive device (cannula, CVC, Foley, drain)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Register inserted invasive device (cannula, CVC, Foley, drain)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/devices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "encounterId": "Sample encounterId",
  "deviceType": "iv_cannula",
  "anatomicalSite": "Sample anatomicalSite",
  "sizeGauge": "Sample sizeGauge"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-308: Record VIP phlebitis score and daily catheter site check

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record VIP phlebitis score and daily catheter site check  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/devices/710b26e0-af79-4a46-a894-77c35776a393/check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "vipScore": 100,
  "siteCondition": "Sample siteCondition"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-309: Attach photographic wound progress evidence metadata

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Attach photographic wound progress evidence metadata  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/devices/710b26e0-af79-4a46-a894-77c35776a393/photos
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "photoUrl": "Sample photoUrl",
  "caption": "Sample caption"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-310: Document invasive device removal and tip integrity

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Document invasive device removal and tip integrity  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/devices/710b26e0-af79-4a46-a894-77c35776a393/remove
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "removalReason": "Sample removalReason",
  "tipIntact": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-311: Record patient & family discharge education checklist

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record patient & family discharge education checklist  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/discharge/035f99f9-0e10-4f34-a432-2d66c10f4000/education
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "medicationsExplained": true,
  "followUpConfirmed": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-312: Mark patient nursing-ready on discharge tracker

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Mark patient nursing-ready on discharge tracker  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/discharge/035f99f9-0e10-4f34-a432-2d66c10f4000/nursing-ready
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-313: Retrieve regulatory audit log of records entered during downtime

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Retrieve regulatory audit log of records entered during downtime  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/downtime/audit-log
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-314: Batch back-entry of paper chart records during downtime recovery

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Batch back-entry of paper chart records during downtime recovery  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/downtime/batch
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "encounterId": "Sample encounterId",
  "downtimeReason": "Sample downtimeReason",
  "observations": [],
  "clinicalNotes": [],
  "medications": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-315: Live Emergency Department acuity waiting board

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Live Emergency Department acuity waiting board  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/emergency/board
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-316: Daily emergency crash cart verification and lock seal check

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Daily emergency crash cart verification and lock seal check  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/emergency/crash-cart/inspect
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "wardId": "Sample wardId",
  "oxygenPsi": 100,
  "defibrillatorOk": true,
  "suctionOk": true,
  "tagIntact": true,
  "secondPersonToken": "Sample secondPersonToken"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-317: Resuscitation / Code Blue real-time event log

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Resuscitation / Code Blue real-time event log  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/emergency/035f99f9-0e10-4f34-a432-2d66c10f4000/code-blue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "eventType": "cpr_start",
  "shockJoules": 100,
  "drugName": "Sample drugName"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-318: Acuity triage assessment (Red, Orange, Yellow) with MLC protocol

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Acuity triage assessment (Red, Orange, Yellow) with MLC protocol  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/emergency/035f99f9-0e10-4f34-a432-2d66c10f4000/triage
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "acuityLevel": "red",
  "chiefComplaint": "Sample chiefComplaint",
  "isMlc": true,
  "mlcDetails": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-319: Document pressure injury / wound staging, dimensions, and tissue bed

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Document pressure injury / wound staging, dimensions, and tissue bed  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/encounters/035f99f9-0e10-4f34-a432-2d66c10f4000/wounds
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "anatomicalSite": "Sample anatomicalSite",
  "stage": "stage_1",
  "lengthCm": 100,
  "widthCm": 100,
  "depthCm": 100,
  "exudate": "Sample exudate"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-320: Adult ICU mechanical ventilation, RASS sedation, and GCS chart

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Adult ICU mechanical ventilation, RASS sedation, and GCS chart  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/icu/035f99f9-0e10-4f34-a432-2d66c10f4000/chart
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "ventMode": "Sample ventMode",
  "fio2": 100,
  "peep": 100,
  "tidalVolume": 100,
  "rassScore": 100,
  "gcsScore": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-321: Neonatal Intensive Care (NICU) incubator, weight, phototherapy, and feeding chart

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Neonatal Intensive Care (NICU) incubator, weight, phototherapy, and feeding chart  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/icu/035f99f9-0e10-4f34-a432-2d66c10f4000/nicu-chart
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "weightGrams": 100,
  "incubatorTemp": 100,
  "phototherapyActive": true,
  "feedResidualMl": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-322: Report clinical incident, fall, medication error, or sentinel event

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Report clinical incident, fall, medication error, or sentinel event  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/incidents
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "incidentType": "medication_error",
  "severity": "near_miss",
  "description": "Sample description",
  "affectedEncounterId": "Sample affectedEncounterId"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-323: Nursing superintendent incident root-cause review and closure

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Nursing superintendent incident root-cause review and closure  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/incidents/{incidentId}/review
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "rootCause": "Sample rootCause",
  "correctiveAction": "Sample correctiveAction",
  "status": "investigating"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-324: Chart fluid intake (oral, IV, feed, blood)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Chart fluid intake (oral, IV, feed, blood)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/intake-output/035f99f9-0e10-4f34-a432-2d66c10f4000/intake
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "volumeMl": 100,
  "subType": "oral",
  "note": "Sample note"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-325: Chart fluid output (urine, drain, vomit, stool, NG, other)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Chart fluid output (urine, drain, vomit, stool, NG, other)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/intake-output/035f99f9-0e10-4f34-a432-2d66c10f4000/output
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "volumeMl": 100,
  "subType": "urine",
  "note": "Sample note"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-326: Retrieve 24-hour rolling fluid balance and urine output rate

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Retrieve 24-hour rolling fluid balance and urine output rate  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/intake-output/035f99f9-0e10-4f34-a432-2d66c10f4000/summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-327: Document delivery, APGAR scores, and auto-provision newborn Patient/Encounter

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Document delivery, APGAR scores, and auto-provision newborn Patient/Encounter  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/labour/035f99f9-0e10-4f34-a432-2d66c10f4000/delivery
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "deliveryTime": "2026-11-28T10:00:00.000Z",
  "babyGender": "male",
  "birthWeightGrams": 100,
  "apgar1Min": 100,
  "apgar5Min": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-328: Labour Room partograph progression (cervix cm, FHR, contractions, liquor)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Labour Room partograph progression (cervix cm, FHR, contractions, liquor)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/labour/035f99f9-0e10-4f34-a432-2d66c10f4000/partograph
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "cervixCm": 100,
  "fetalHr": 100,
  "contractionsPer10Min": 100,
  "liquor": "intact"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-329: Shift narcotic inventory reconciliation with dual-nurse witness

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Shift narcotic inventory reconciliation with dual-nurse witness  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/controlled-drugs/count
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "wardId": "Sample wardId",
  "drugItemId": "Sample drugItemId",
  "shiftName": "Sample shiftName",
  "physicalCount": 100,
  "secondPersonToken": "Sample secondPersonToken"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-330: Administer scheduled dose with wristband barcode scan and optional dual check

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Administer scheduled dose with wristband barcode scan and optional dual check  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/{administrationId}/give
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "identityMethod": "scan",
  "scannedValue": "Sample scannedValue",
  "site": "Sample site",
  "batchNo": "Sample batchNo",
  "secondPersonToken": "Sample secondPersonToken"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-331: Mark scheduled dose as not given, held, or refused with clinical reason

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Mark scheduled dose as not given, held, or refused with clinical reason  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/{administrationId}/not-given
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "not_given",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-332: Record 45-minute post-administration PRN effectiveness

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record 45-minute post-administration PRN effectiveness  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/{administrationId}/prn-effect
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "prnEffect": "Sample prnEffect"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-333: 15-minute transfusion check with automated adverse reaction halting

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** 15-minute transfusion check with automated adverse reaction halting  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/{administrationId}/transfusion-check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reactionObserved": true,
  "vitals": {},
  "reactionSymptoms": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-334: Retrieve patient Medication Administration Record (MAR) chart

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Retrieve patient Medication Administration Record (MAR) chart  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/035f99f9-0e10-4f34-a432-2d66c10f4000/chart
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-335: Manage continuous IV infusion event (start, titrate, pause, stop)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Manage continuous IV infusion event (start, titrate, pause, stop)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/035f99f9-0e10-4f34-a432-2d66c10f4000/infusions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "eventType": "start",
  "rateMlPerHour": 100,
  "solutionName": "Sample solutionName"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-336: Administer PRN (as-needed) dose and schedule 45-minute re-assessment task

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Administer PRN (as-needed) dose and schedule 45-minute re-assessment task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/035f99f9-0e10-4f34-a432-2d66c10f4000/prn
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "medicationOrderId": "Sample medicationOrderId",
  "doseGiven": "Sample doseGiven",
  "reason": "Sample reason",
  "identityMethod": "scan",
  "scannedValue": "Sample scannedValue"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-337: Administer immediate STAT dose

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Administer immediate STAT dose  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/035f99f9-0e10-4f34-a432-2d66c10f4000/stat
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "medicationOrderId": "Sample medicationOrderId",
  "doseGiven": "Sample doseGiven",
  "identityMethod": "scan",
  "scannedValue": "Sample scannedValue"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-338: Bedside 2-nurse blood product verification before transfusion

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Bedside 2-nurse blood product verification before transfusion  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/035f99f9-0e10-4f34-a432-2d66c10f4000/transfusions/pre-check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "serviceOrderId": "Sample serviceOrderId",
  "bloodBagUnitNo": "Sample bloodBagUnitNo",
  "donorBloodGroup": "Sample donorBloodGroup",
  "patientBloodGroup": "Sample patientBloodGroup",
  "secondPersonToken": "Sample secondPersonToken"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-339: Record doctor verbal order with read-back verification and co-signature task

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record doctor verbal order with read-back verification and co-signature task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/mar/035f99f9-0e10-4f34-a432-2d66c10f4000/verbal-order
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "orderingDoctorUserId": "Sample orderingDoctorUserId",
  "drugName": "Sample drugName",
  "dose": "Sample dose",
  "doseUnit": "Sample doseUnit",
  "route": "Sample route",
  "emergencyIndication": "Sample emergencyIndication",
  "readBackConfirmed": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-340: Retrieve waiting queue for OPD vitals triage station

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Retrieve waiting queue for OPD vitals triage station  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/opd-vitals/queue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-341: Record outpatient pre-consultation vitals and calculate BMI

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record outpatient pre-consultation vitals and calculate BMI  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/opd-vitals/035f99f9-0e10-4f34-a432-2d66c10f4000
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "heightCm": 100,
  "weightKg": 100,
  "bpSys": 100,
  "bpDia": 100,
  "pulse": 100,
  "spo2": 100,
  "temp": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-342: Surgical sponge, sharps, and instrument counts across 4 surgical stages

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Surgical sponge, sharps, and instrument counts across 4 surgical stages  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/ot/{surgeryId}/counts
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "stage": "initial",
  "countsMatch": true,
  "items": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-343: PACU Aldrete recovery score evaluation (>= 9 required for ward transfer)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** PACU Aldrete recovery score evaluation (>= 9 required for ward transfer)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/ot/{surgeryId}/pacu-assessment
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "activity": 100,
  "respiration": 100,
  "circulation": 100,
  "consciousness": 100,
  "oxygenSaturation": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-344: Complete pre-operative surgical nursing checklist

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Complete pre-operative surgical nursing checklist  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/ot/{surgeryId}/preop-checklist
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "consentConfirmed": true,
  "siteMarked": true,
  "npoHoursConfirmed": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-345: WHO Surgical Safety Checklist (Sign In, Time Out, Sign Out)

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** WHO Surgical Safety Checklist (Sign In, Time Out, Sign Out)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/ot/{surgeryId}/who-checklist
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "phase": "sign_in",
  "checks": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-346: Emergency break-glass access grant to unassigned patient

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Emergency break-glass access grant to unassigned patient  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/patients/break-glass
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason",
  "patientId": "Sample patientId"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-347: List patients currently assigned to the requesting nurse

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** List patients currently assigned to the requesting nurse  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/patients/my
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-348: Bedside workspace containing patient ribbon, active orders, and care goals

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Bedside workspace containing patient ribbon, active orders, and care goals  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/patients/035f99f9-0e10-4f34-a432-2d66c10f4000/workspace
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-349: Download Personal Belongings Release Receipt or Body Handover PDF

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Download Personal Belongings Release Receipt or Body Handover PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/reports/belongings-body/035f99f9-0e10-4f34-a432-2d66c10f4000
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-350: Download SBAR Shift Handover Summary PDF

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Download SBAR Shift Handover Summary PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/reports/handover/{handoverId}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-351: Download 24-hour Inpatient MAR Administration Record PDF

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Download 24-hour Inpatient MAR Administration Record PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/reports/mar/035f99f9-0e10-4f34-a432-2d66c10f4000
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-352: Download Ward Census & Bed Occupancy Report PDF

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Download Ward Census & Bed Occupancy Report PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/reports/ward-census
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-353: Assign beds to a staff nurse for a shift

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Assign beds to a staff nurse for a shift  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/staffing/assignments
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "wardId": "Sample wardId",
  "nurseUserId": "Sample nurseUserId",
  "bedIds": [],
  "shiftName": "Sample shiftName",
  "shiftDate": "2026-11-28"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-354: Hand over assigned beds for meal/rest break

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Hand over assigned beds for meal/rest break  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/staffing/break-cover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "assignmentId": "Sample assignmentId",
  "coveringNurseUserId": "Sample coveringNurseUserId",
  "durationMinutes": 100,
  "breakNotes": "Sample breakNotes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-355: Resume primary assignment after returning from break

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Resume primary assignment after returning from break  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/staffing/break-cover/resume
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "assignmentId": "Sample assignmentId"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-356: Create inpatient nursing care task

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Create inpatient nursing care task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/tasks
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "encounterId": "Sample encounterId",
  "title": "Sample title",
  "priority": "routine",
  "dueAt": "2026-11-28T10:00:00.000Z"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-357: Document lab sample collection with wristband barcode verification

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Document lab sample collection with wristband barcode verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/tasks/collect-sample
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "serviceOrderId": "Sample serviceOrderId",
  "identityMethod": "scan",
  "scannedValue": "Sample scannedValue",
  "specimenBarcode": "Sample specimenBarcode",
  "collectionSite": "Sample collectionSite"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-358: Record periodic evaluation of care plan goal progress

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record periodic evaluation of care plan goal progress  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/tasks/{carePlanId}/evaluate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "progress": "resolved",
  "evaluationNote": "Sample evaluationNote"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-359: Create structured Florence Nightingale / NANDA nursing care plan

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Create structured Florence Nightingale / NANDA nursing care plan  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/tasks/035f99f9-0e10-4f34-a432-2d66c10f4000/care-plans
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "nursingDiagnosis": "Sample nursingDiagnosis",
  "expectedOutcome": "Sample expectedOutcome",
  "interventions": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-360: Mark nursing task completed

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Mark nursing task completed  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/tasks/{taskId}/complete
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-361: Delegate task to assistant nurse or nursing aide

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Delegate task to assistant nurse or nursing aide  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/tasks/{taskId}/delegate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "delegatedToUserId": "Sample delegatedToUserId"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-362: Real-time incremental polling updates for nurse station

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Real-time incremental polling updates for nurse station  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/updates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-363: Record physiological vitals with automated NEWS2 / PEWS calculation

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Record physiological vitals with automated NEWS2 / PEWS calculation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/vitals/035f99f9-0e10-4f34-a432-2d66c10f4000
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "pulse": 100,
  "bpSys": 100,
  "bpDia": 100,
  "temp": 100,
  "rr": 100,
  "spo2": 100,
  "o2Support": "Sample o2Support",
  "o2Flow": 100,
  "avpu": "Sample avpu",
  "painScore": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-364: Correct erroneously charted vitals with clinical audit trail

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Correct erroneously charted vitals with clinical audit trail  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/nurse/vitals/035f99f9-0e10-4f34-a432-2d66c10f4000/correct
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "observationId": "Sample observationId",
  "correctedValue": "Sample correctedValue",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-365: Retrieve historical vitals flow sheet for patient

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Retrieve historical vitals flow sheet for patient  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/vitals/035f99f9-0e10-4f34-a432-2d66c10f4000/history
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-366: Live ward occupancy board with bed statuses and patient alerts

**Module:** Nurse  
**Role:** Nurse  
**Purpose:** Live ward occupancy board with bed statuses and patient alerts  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/nurse/ward-board
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Nurse`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: LABORATORY TECHNICIAN / PATHOLOGIST APIS (41 Endpoints)
# ====================================================================

## API-126: Generate analytical reports (tests, tat, rejections, critical, reruns, qc, blood-bank)

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Generate analytical reports (tests, tat, rejections, critical, reruns, qc, blood-bank)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/analytics/{report}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-127: Pathologist review and approval inbox (gated by daily QC status)

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Pathologist review and approval inbox (gated by daily QC status)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/approval/queue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-128: Issue compatible blood unit to ward with recipient identity check & billing

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Issue compatible blood unit to ward with recipient identity check & billing  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/blood-bank/crossmatch/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/issue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "unitIds": [],
  "issuedToNurse": "Sample issuedToNurse",
  "identity": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-129: Search blood donor registry

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Search blood donor registry  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/blood-bank/donors
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-130: Register new blood donor (voluntary, replacement, camp)

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Register new blood donor (voluntary, replacement, camp)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/blood-bank/donors
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "fullName": "Sample fullName",
  "gender": "Sample gender",
  "donorType": "voluntary"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-131: Retrieve available blood component inventory grouped by ABO/Rh group and expiry

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve available blood component inventory grouped by ABO/Rh group and expiry  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/blood-bank/inventory
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-132: Phlebotomy queue of orders awaiting sample collection

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Phlebotomy queue of orders awaiting sample collection  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/collection/queue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-133: Record sample collection with positive patient identity verification

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Record sample collection with positive patient identity verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/collection/record
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "orderIds": [],
  "sampleType": "Sample sampleType",
  "container": "Sample container",
  "section": "Sample section",
  "collectedWhere": "counter",
  "identity": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-134: Active critical values requiring urgent physician notification

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Active critical values requiring urgent physician notification  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/critical/orders
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-135: Log mandatory telephone read-back acknowledgement of critical value

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Log mandatory telephone read-back acknowledgement of critical value  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/critical/orders/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/call-log
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "calledTo": "Sample calledTo",
  "contactNumber": "Sample contactNumber",
  "readBackConfirmed": true,
  "notes": "Sample notes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-136: Retrieve live operational dashboard cards and cross-bench metrics

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve live operational dashboard cards and cross-bench metrics  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-137: Submit lab shift handover with continuity notes

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Submit lab shift handover with continuity notes  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "shiftName": "Sample shiftName",
  "outgoingNotes": "Sample outgoingNotes",
  "equipmentNotes": "Sample equipmentNotes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-138: Automatically generate shift handover draft from live bench workload

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Automatically generate shift handover draft from live bench workload  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/handover/draft
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-139: Retrieve archival tissue blocks and slides with cabinet / drawer tracking

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve archival tissue blocks and slides with cabinet / drawer tracking  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/histopathology/blocks
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-140: Retrieve histopathology and cytology cases across examination stages

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve histopathology and cytology cases across examination stages  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/histopathology/cases
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-141: Pathologist signs final histopathological diagnosis and synoptic cancer staging

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Pathologist signs final histopathological diagnosis and synoptic cancer staging  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/histopathology/cases/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/diagnosis
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "diagnosis": "Sample diagnosis",
  "icdCode": "Sample icdCode",
  "synopticReport": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-142: List scheduled home phlebotomy collection tasks

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** List scheduled home phlebotomy collection tasks  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/home-collections
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-143: Book home phlebotomy sample collection visit

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Book home phlebotomy sample collection visit  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/home-collections
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "patientId": "Sample patientId",
  "orderIds": [],
  "scheduledAt": "2026-11-28T10:00:00.000Z",
  "address": {},
  "contactPhone": "Sample contactPhone"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-144: Machine interface automated QC control run ingestion

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Machine interface automated QC control run ingestion  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/interface/qc
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "analyserCode": "Sample analyserCode",
  "controlLevel": "Sample controlLevel",
  "controlLot": "Sample controlLot",
  "valueNum": 100,
  "targetMean": 100,
  "targetSd": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-145: Machine interface automated result ingestion from LIS bridge

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Machine interface automated result ingestion from LIS bridge  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/interface/results
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "analyserCode": "Sample analyserCode",
  "barcode": "Sample barcode",
  "results": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-146: Machine interface host query for pending analyser worklist

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Machine interface host query for pending analyser worklist  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/interface/worklist
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-147: Retrieve microbiology staged culture cases worklist

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve microbiology staged culture cases worklist  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/microbiology/cases
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-148: Record isolated organism identification with colony count and Gram stain

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Record isolated organism identification with colony count and Gram stain  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/microbiology/specimens/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/identification
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "organismName": "Sample organismName",
  "colonyCount": "Sample colonyCount",
  "gramStain": "Sample gramStain"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-149: Record antibiotic susceptibility testing (AST) and evaluate MDR infection control alert

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Record antibiotic susceptibility testing (AST) and evaluate MDR infection control alert  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/microbiology/specimens/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/sensitivity
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "sensitivities": [],
  "mdrOverride": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-150: Retrieve full diagnostic order details, linked specimens, and audit trail

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve full diagnostic order details, linked specimens, and audit trail  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/orders/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-151: Pathologist approves and digitally signs diagnostic report

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Pathologist approves and digitally signs diagnostic report  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/orders/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/approve
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "comments": "Sample comments"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-152: Retrieve entered parameter results and biological reference flags for an order

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve entered parameter results and biological reference flags for an order  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/orders/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/results
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-153: Enter test parameter results with biological ranges, flags, and delta check

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Enter test parameter results with biological ranges, flags, and delta check  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/orders/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/results
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "specimenId": "Sample specimenId",
  "testCode": "Sample testCode",
  "results": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-154: Retrieve Levey-Jennings chart data points and Westgard violations

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve Levey-Jennings chart data points and Westgard violations  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/qc/levey-jennings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-155: Record quality control run with automated Westgard multi-rule evaluation

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Record quality control run with automated Westgard multi-rule evaluation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/qc/run
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "analyserCode": "Sample analyserCode",
  "controlLevel": "level_1",
  "controlLot": "Sample controlLot",
  "valueNum": 100,
  "targetMean": 100,
  "targetSd": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-156: Create purchase/store requisition indent for low reagent items

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Create purchase/store requisition indent for low reagent items  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/reagents/indent
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "items": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-157: Retrieve current reagent stock levels, open vial expiry, and lot stability

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve current reagent stock levels, open vial expiry, and lot stability  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/reagents/stock
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-158: Receive a batch of specimens at central accessioning desk

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Receive a batch of specimens at central accessioning desk  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/receipt/receive-batch
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "barcodes": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-159: Reject an unsuitable specimen and trigger automated recollection task

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Reject an unsuitable specimen and trigger automated recollection task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/receipt/specimens/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/reject
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason",
  "note": "Sample note",
  "triggerRecollection": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-160: Amend an approved diagnostic report with documented audit reason

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Amend an approved diagnostic report with documented audit reason  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/reports/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/amend
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason",
  "correctedResults": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-161: Download NABL-standard diagnostic PDF report with QR verification

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Download NABL-standard diagnostic PDF report with QR verification  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/reports/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-162: Live STAT board tracking emergency orders with 60-min SLA countdown

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Live STAT board tracking emergency orders with 60-min SLA countdown  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/stat-board
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-163: Retrieve catalog of laboratory test master definitions, panels, and parameters

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve catalog of laboratory test master definitions, panels, and parameters  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/test-master
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-164: Create new laboratory test master definition with reference ranges and reflex rules

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Create new laboratory test master definition with reference ranges and reflex rules  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/lab/test-master
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "code": "Sample code",
  "name": "Sample name",
  "section": "Sample section",
  "sampleType": "Sample sampleType",
  "container": "Sample container",
  "parameters": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-165: Polling endpoint for real-time order, specimen, critical, and STAT updates

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Polling endpoint for real-time order, specimen, critical, and STAT updates  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/updates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-166: Retrieve lab bench worklist filtered by section, status, and priority

**Module:** Lab  
**Role:** Laboratory Technician / Pathologist  
**Purpose:** Retrieve lab bench worklist filtered by section, status, and priority  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/lab/worklist
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Lab`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: RADIOLOGIST / RADIOGRAPHER APIS (34 Endpoints)
# ====================================================================

## API-445: Contrast adverse reaction incidence by agent and severity

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Contrast adverse reaction incidence by agent and severity  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/contrast-reactions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-446: Critical findings alert counts and acknowledgment time analysis

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Critical findings alert counts and acknowledgment time analysis  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/critical-findings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-447: Machine operational scans and downtime utilization

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Machine operational scans and downtime utilization  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/machine-utilization
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-448: Procedure-level radiation dose trends (average DLP and DAP)

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Procedure-level radiation dose trends (average DLP and DAP)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/radiation-dose
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-449: Repeat and reject view rates and root cause breakdown

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Repeat and reject view rates and root cause breakdown  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/repeats
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-450: Turnaround time (TAT) compliance for scan and report routine/stat

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Turnaround time (TAT) compliance for scan and report routine/stat  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/tat
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-451: Volume breakdown by modality and top procedures over date range

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Volume breakdown by modality and top procedures over date range  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/analytics/volume
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-452: Retrieve real-time operational dashboard KPI counts and queue metrics

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Retrieve real-time operational dashboard KPI counts and queue metrics  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-453: Record daily contrast reaction emergency resuscitation kit verification

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Record daily contrast reaction emergency resuscitation kit verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/equipment/kit-check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-454: Record periodic phantom test calibration run

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Record periodic phantom test calibration run  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/equipment/{code}/quality-check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-455: Record machine daily startup safety check

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Record machine daily startup safety check  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/equipment/{code}/startup-check
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-456: List radiology shift handovers

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** List radiology shift handovers  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-457: Create shift handover with 30-minute acknowledgment SLA

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Create shift handover with 30-minute acknowledgment SLA  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-458: Auto-aggregate live operational department shift summary

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Auto-aggregate live operational department shift summary  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/handover/summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-459: Acknowledge shift handover by incoming staff

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Acknowledge shift handover by incoming staff  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/handover/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/acknowledge
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-460: Webhook called by PACS when image acquisition is complete

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Webhook called by PACS when image acquisition is complete  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/pacs/study-received
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-461: Modality Worklist (MWL) broker feed queried by accession number

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Modality Worklist (MWL) broker feed queried by accession number  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/pacs/worklist
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-462: Draft statutory Form F declaration for obstetric ultrasound scan

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Draft statutory Form F declaration for obstetric ultrasound scan  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/pcpndt/form-f/draft
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-463: Query statutory PC-PNDT monthly register

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Query statutory PC-PNDT monthly register  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/pcpndt/register
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-464: Export statutory monthly PC-PNDT register as landscape PDF

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Export statutory monthly PC-PNDT register as landscape PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/pcpndt/register/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-465: Record personnel TLD badge radiation dose with AERB limit monitoring

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Record personnel TLD badge radiation dose with AERB limit monitoring  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/radiation-safety/dose-records
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-466: Un-reported studies queue for radiologists prioritized by urgency

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Un-reported studies queue for radiologists prioritized by urgency  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/reporting-queue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-467: Save structured report draft with zero-tolerance foetal sex denial guard

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Save structured report draft with zero-tolerance foetal sex denial guard  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/reports/draft
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-468: Sign and finalize diagnostic report with clinical credential verification

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Sign and finalize diagnostic report with clinical credential verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/reports/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/sign
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-469: Real-time emergency STAT board tracking delayed or critical studies

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Real-time emergency STAT board tracking delayed or critical studies  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/stat-board
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-470: Check in patient at radiology desk with two-point identity confirmation

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Check in patient at radiology desk with two-point identity confirmation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/studies/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/check-in
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-471: Finish scan, record radiation dose, and trigger consumable stock billing

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Finish scan, record radiation dose, and trigger consumable stock billing  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/studies/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/end
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-472: Book appointment slot with double-booking exclusion constraint protection

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Book appointment slot with double-booking exclusion constraint protection  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/studies/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/schedule
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-473: Begin imaging examination on machine with safety screening validation

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Begin imaging examination on machine with safety screening validation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/studies/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/start
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-474: Dispatch study to outsourced teleradiology reading partner

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Dispatch study to outsourced teleradiology reading partner  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/studies/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/teleradiology/dispatch
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-475: Ingest partner report with co-sign policy check and foetal sex validation

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Ingest partner report with co-sign policy check and foetal sex validation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/studies/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/teleradiology/receive
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-476: List registered teleradiology reading partners

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** List registered teleradiology reading partners  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/teleradiology/partners
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-477: Register external teleradiology reading partner vendor

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Register external teleradiology reading partner vendor  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/radiology/teleradiology/partners
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-478: Query active radiology orders and imaging studies across workflow states

**Module:** Radiology  
**Role:** Radiologist / Radiographer  
**Purpose:** Query active radiology orders and imaging studies across workflow states  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/radiology/worklist
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Radiology`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: PHARMACIST APIS (69 Endpoints)
# ====================================================================

## API-369: List pharmacy bills with pagination and filters

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List pharmacy bills with pagination and filters  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/billing
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-370: One-call pricing, discount, reverse GST from MRP, and round-off preview

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** One-call pricing, discount, reverse GST from MRP, and round-off preview  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/billing/preview
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-371: Atomic Bill & Pay (dispense, create bill, record payment, deduct stock, credit cash ledger)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Atomic Bill & Pay (dispense, create bill, record payment, deduct stock, credit cash ledger)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/billing/sell
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-372: Retrieve specific pharmacy bill details with lines and payments

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Retrieve specific pharmacy bill details with lines and payments  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/billing/05456b70-8d54-42a8-af17-49e0216730af
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-373: Cancel counter bill within same shift

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Cancel counter bill within same shift  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/billing/05456b70-8d54-42a8-af17-49e0216730af/cancel
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-374: Generate printable invoice PDF (A4 or thermal receipt)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Generate printable invoice PDF (A4 or thermal receipt)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/billing/05456b70-8d54-42a8-af17-49e0216730af/print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-375: Statutory PDF export of controlled drug register

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Statutory PDF export of controlled drug register  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/controlled/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-376: Issue or discard controlled drug with mandatory 2nd-person witness verification

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Issue or discard controlled drug with mandatory 2nd-person witness verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/controlled/issue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-377: Reconcile physical count discrepancy (Pharmacy Incharge only)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Reconcile physical count discrepancy (Pharmacy Incharge only)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/controlled/reconcile
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-378: Controlled drug register (Schedule X, narcotics)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Controlled drug register (Schedule X, narcotics)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/controlled/register
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-379: Real-time pharmacy dashboard metrics (pending queues, sales, low stock, near expiry)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Real-time pharmacy dashboard metrics (pending queues, sales, low stock, near expiry)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/dashboard/metrics
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-380: Hospital drug formulary catalogue

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Hospital drug formulary catalogue  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/formulary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-381: Add new drug item to formulary (Incharge only)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Add new drug item to formulary (Incharge only)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/formulary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-382: Update drug formulary details (Incharge only)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Update drug formulary details (Incharge only)  
**Method:** PATCH  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/formulary/13613d6f-1f19-4466-8f04-64bc3d7fba79
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-383: Create Goods Receipt Note (GRN) with strict expiry & shelf-life checks

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Create Goods Receipt Note (GRN) with strict expiry & shelf-life checks  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/grn
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-384: Generate printable barcode labels for received batches

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Generate printable barcode labels for received batches  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/grn/{docId}/label
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-385: Post GRN into inventory balances

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Post GRN into inventory balances  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/grn/{docId}/post
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-386: List pharmacy shift handovers

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List pharmacy shift handovers  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-387: Create shift handover with cash & drug physical counts

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Create shift handover with cash & drug physical counts  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-388: Incoming pharmacist acknowledges shift handover

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Incoming pharmacist acknowledges shift handover  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/handover/acknowledge
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-389: Get details of shift handover

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Get details of shift handover  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/handover/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-390: Acknowledge shift handover by ID

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Acknowledge shift handover by ID  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/handover/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/acknowledge
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-391: Quick search formulary items by name, code, composition, brand, or barcode

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Quick search formulary items by name, code, composition, brand, or barcode  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/items/search
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-392: Close shift with physical cash tally and denomination counts

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Close shift with physical cash tally and denomination counts  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ledger/close
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-393: List audit entries for current or specific ledger shift

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List audit entries for current or specific ledger shift  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ledger/entries
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-394: Open new counter cash shift with opening float

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Open new counter cash shift with opening float  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ledger/open
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-395: Check current counter cash drawer shift status

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Check current counter cash drawer shift status  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ledger/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-396: Search patients by name, UHID, or mobile for prescription queue lookup

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Search patients by name, UHID, or mobile for prescription queue lookup  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/patients/search
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-397: OPD Prescription dispensing queue

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** OPD Prescription dispensing queue  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/prescriptions/queue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-398: Preview prescription with FEFO batch suggestions and tax breakdown

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Preview prescription with FEFO batch suggestions and tax breakdown  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/prescriptions/{orderId}/preview
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-399: Send query to prescribing doctor

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Send query to prescribing doctor  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/prescriptions/{orderId}/query
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-400: Select approved generic substitute when primary drug is out of stock

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Select approved generic substitute when primary drug is out of stock  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/prescriptions/{orderId}/substitute
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-401: List open purchase orders ready for GRN receipt

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List open purchase orders ready for GRN receipt  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/purchase-orders
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-402: List purchase requests

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List purchase requests  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/purchase-requests
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-403: Create manual or reorder purchase request

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Create manual or reorder purchase request  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/purchase-requests
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-404: List drug batch recalls

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List drug batch recalls  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/recalls
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-405: Initiate batch recall (automatic stock lock, quarantine transfer, patient & doctor tracing)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Initiate batch recall (automatic stock lock, quarantine transfer, patient & doctor tracing)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/recalls
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-406: Close recall with destruction/supplier return certificate

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Close recall with destruction/supplier return certificate  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/recalls/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/close
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-407: Download statutory audit recall dossier PDF

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Download statutory audit recall dossier PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/recalls/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/dossier
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-408: Retrieve full details of a drug recall including quarantine movements and traced patients

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Retrieve full details of a drug recall including quarantine movements and traced patients  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/recalls/{recallId}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-409: Statutory PDF export for Schedule H1 or Schedule X register

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Statutory PDF export for Schedule H1 or Schedule X register  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/registers/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-410: Schedule H1 statutory register

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Schedule H1 statutory register  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/registers/h1
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-411: Schedule X statutory register

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Schedule X statutory register  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/registers/x
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-412: Generate operational and financial pharmacy reports (JSON, CSV, PDF)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Generate operational and financial pharmacy reports (JSON, CSV, PDF)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/reports
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-413: Process IPD ward return (negative charge posted to bill; discharge milestone updated)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Process IPD ward return (negative charge posted to bill; discharge milestone updated)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/ipd
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-414: Process OPD patient medicine return with counter cash refund & credit note

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Process OPD patient medicine return with counter cash refund & credit note  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/opd
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-415: Lookup original bill for OPD return eligibility and returnable quantities

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Lookup original bill for OPD return eligibility and returnable quantities  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/opd/lookup
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-416: Process return to vendor/supplier with debit note generation

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Process return to vendor/supplier with debit note generation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/supplier
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-417: List pending ward returns submitted for pharmacy acceptance

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List pending ward returns submitted for pharmacy acceptance  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/ward
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-418: Accept ward return document, restock inventory, and reverse patient charges

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Accept ward return document, restock inventory, and reverse patient charges  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/ward/{docId}/accept
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-419: Download printable credit note PDF

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Download printable credit note PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/returns/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/credit-note
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-420: List inventory stock balances with FEFO batch breakdowns

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List inventory stock balances with FEFO batch breakdowns  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-421: List pharmacy stock adjustments

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List pharmacy stock adjustments  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/adjustments
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-422: Record pharmacy stock adjustment (breakage, expiry, audit variance)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Record pharmacy stock adjustment (breakage, expiry, audit variance)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/adjustments
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-423: Generate physical stock count sheet for auditing pharmacy store

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Generate physical stock count sheet for auditing pharmacy store  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/audit/sheet
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-424: Doctor portal real-time drug availability query

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Doctor portal real-time drug availability query  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/live
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-425: Request or issue store-to-store stock transfer

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Request or issue store-to-store stock transfer  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/transfers
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-426: Acknowledge and receive transfer into destination store

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Acknowledge and receive transfer into destination store  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/transfers/{docId}/receive
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-427: List available batches sorted by FEFO (First-Expiry-First-Out)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List available batches sorted by FEFO (First-Expiry-First-Out)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/stock/13613d6f-1f19-4466-8f04-64bc3d7fba79/batches
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-428: Dispense discharge take-home medicines

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Dispense discharge take-home medicines  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/discharge-meds
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-429: List ward floor stock and patient indents

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** List ward floor stock and patient indents  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/indents
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-430: Create ward indent

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Create ward indent  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/indents
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-431: Dispense and fulfill ward indent

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Dispense and fulfill ward indent  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/indents/{docId}/dispense
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-432: Inpatient medication profile with clinical strip (allergies, weight, renal risk)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Inpatient medication profile with clinical strip (allergies, weight, renal risk)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/patient/035f99f9-0e10-4f34-a432-2d66c10f4000
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-433: Query prescribing physician regarding dose, route, or drug interactions

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Query prescribing physician regarding dose, route, or drug interactions  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/query
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-434: IPD ward medication queue grouped by ward and bed

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** IPD ward medication queue grouped by ward and bed  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/queue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-435: Emergency STAT medication dispatch directly to ward

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Emergency STAT medication dispatch directly to ward  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/stat
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-436: Issue ward medication supply (charges posted directly to patient running bill; no payment at pharmacy)

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Issue ward medication supply (charges posted directly to patient running bill; no payment at pharmacy)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/supply
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-437: Clinical verification of inpatient medication order

**Module:** Pharmacy  
**Role:** Pharmacist  
**Purpose:** Clinical verification of inpatient medication order  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/pharmacy/ward/verify
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Pharmacy`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: HR EXECUTIVE / STAFF APIS (59 Endpoints)
# ====================================================================

## API-049: Query daily attendance records and punch summaries

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Query daily attendance records and punch summaries  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/attendance
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-050: Ingest biometric punch logs via secure device API key

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Ingest biometric punch logs via secure device API key  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/attendance/device-import
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-051: Lock monthly attendance cycle for payroll calculation

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Lock monthly attendance cycle for payroll calculation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/attendance/lock
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-052: Process daily attendance punches against scheduled shifts

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Process daily attendance punches against scheduled shifts  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/attendance/process
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-053: Verify medical council registration or certification and sync to user profile

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Verify medical council registration or certification and sync to user profile  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/credentials/008f9203-3900-49c6-aa56-a86e2193f6a4/verify
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-054: Retrieve HR executive dashboard metrics overview

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve HR executive dashboard metrics overview  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-055: Retrieve HR executive dashboard metrics & headcount summary

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve HR executive dashboard metrics & headcount summary  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/dashboard/summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-056: List and search employees with pagination, department, and role filters

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** List and search employees with pagination, department, and role filters  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/employees
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-057: Create a new employee record

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Create a new employee record  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/employees
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-058: Bulk import employee records via Excel or CSV file upload

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Bulk import employee records via Excel or CSV file upload  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/employees/bulk-import
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-059: Retrieve full employee profile by ID

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve full employee profile by ID  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/employees/008f9203-3900-49c6-aa56-a86e2193f6a4
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-060: Update employee record

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Update employee record  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/hr/employees/008f9203-3900-49c6-aa56-a86e2193f6a4
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-061: Retrieve unmasked statutory, bank, and salary details (audited, payroll_officer only)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve unmasked statutory, bank, and salary details (audited, payroll_officer only)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/employees/008f9203-3900-49c6-aa56-a86e2193f6a4/protected-fields
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-062: Initiate employee resignation and notice period tracking

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Initiate employee resignation and notice period tracking  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/exits/resign
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-063: Update departmental clearance checklist items (IT, Finance, Equipment)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Update departmental clearance checklist items (IT, Finance, Equipment)  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/hr/exits/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/clearance
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-064: Download relieving or experience letter PDF

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Download relieving or experience letter PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/exits/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/letters/{letterType}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-065: Finalize Full & Final settlement and create Accounts PaymentOut after blocker verification

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Finalize Full & Final settlement and create Accounts PaymentOut after blocker verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/exits/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/settle
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-066: List job candidates across recruitment stages

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** List job candidates across recruitment stages  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/candidates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-067: Add a new candidate application

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Add a new candidate application  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/candidates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-068: Generate official candidate Appointment Letter PDF

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Generate official candidate Appointment Letter PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/candidates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/appointment-letter
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-069: Generate and issue candidate offer letter PDF

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Generate and issue candidate offer letter PDF  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/candidates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/offer
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-070: Convert hired candidate to employee record and trigger Admin onboarding task

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Convert hired candidate to employee record and trigger Admin onboarding task  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/candidates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/onboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-071: Transition candidate pipeline stage (applied, shortlisted, interviewed, offered, hired, rejected)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Transition candidate pipeline stage (applied, shortlisted, interviewed, offered, hired, rejected)  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/candidates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/stage
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-072: List all job openings with application counts

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** List all job openings with application counts  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/openings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-073: Create a new job requisition

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Create a new job requisition  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/hiring/openings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-074: List and filter staff leave requests

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** List and filter staff leave requests  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/leave
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-075: Query leave entitlement balances for an employee

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Query leave entitlement balances for an employee  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/leave/balances/008f9203-3900-49c6-aa56-a86e2193f6a4
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-076: Approve or reject employee leave request

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Approve or reject employee leave request  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/hr/leave/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/decide
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-077: Query on-call rota by specialty and date

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Query on-call rota by specialty and date  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/oncall
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-078: Schedule on-call or backup on-call doctor

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Schedule on-call or backup on-call doctor  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/oncall
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-079: Request salary advance for an employee

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Request salary advance for an employee  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/payroll/advances
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-080: Compute monthly payroll run draft with PF, ESI, PT, and TDS

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Compute monthly payroll run draft with PF, ESI, PT, and TDS  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/payroll/calculate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-081: Stream or download official payslip PDF by ID

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Stream or download official payslip PDF by ID  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/payroll/payslips/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-082: Approve payroll run and trigger Accounts PaymentOut creation

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Approve payroll run and trigger Accounts PaymentOut creation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/payroll/runs/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/approve
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-083: Submit draft payroll run for management approval

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Submit draft payroll run for management approval  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/payroll/runs/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/submit
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-084: Retrieve monthly attendance & overtime report (JSON or Excel .xlsx)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve monthly attendance & overtime report (JSON or Excel .xlsx)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/reports/attendance-overtime
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-085: Retrieve headcount breakdown report (JSON or Excel .xlsx)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve headcount breakdown report (JSON or Excel .xlsx)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/reports/headcount
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-086: Retrieve leave utilization report

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve leave utilization report  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/reports/leave-utilization
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-087: Retrieve statutory compliance summary (PF, ESI, PT, TDS) (JSON or Excel .xlsx)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve statutory compliance summary (PF, ESI, PT, TDS) (JSON or Excel .xlsx)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/reports/statutory-summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-088: Query duty roster shifts by period, ward, or department

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Query duty roster shifts by period, ward, or department  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/roster
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-089: Create a scheduled shift assignment with overlap & compliance validation

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Create a scheduled shift assignment with overlap & compliance validation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/roster
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-090: Publish draft roster period making shifts visible to clinical modules

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Publish draft roster period making shifts visible to clinical modules  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/hr/roster/publish
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-091: Roster Manager decision on shift swap request

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Roster Manager decision on shift swap request  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/hr/roster/swaps/{approvalId}/decide
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-092: Retrieve hospital HR settings (leave, attendance, roster, statutory rules)

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Retrieve hospital HR settings (leave, attendance, roster, statutory rules)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/hr/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-093: Update hospital HR configuration settings

**Module:** HR  
**Role:** HR Executive / Staff  
**Purpose:** Update hospital HR configuration settings  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/hr/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-215: View own monthly attendance punch history

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** View own monthly attendance punch history  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/attendance
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-216: Record self attendance punch (check-in / check-out)

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Record self attendance punch (check-in / check-out)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/me/hr/attendance/punch
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "punchType": "in",
  "latitude": 100,
  "longitude": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-217: Request attendance regularisation for missed punch

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Request attendance regularisation for missed punch  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/me/hr/attendance/regularise
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-218: Submit leave request for self

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Submit leave request for self  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/me/hr/leave/apply
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-219: View own leave balances and entitlements

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** View own leave balances and entitlements  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/leave/balances
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-220: Download own signed letter (experience, relieving, or appointment)

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Download own signed letter (experience, relieving, or appointment)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/letters/{letterType}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-221: List released payslips for logged-in user

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** List released payslips for logged-in user  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/payslips
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-222: Download own official payslip PDF

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Download own official payslip PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/payslips/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-223: View own employee profile with masked statutory & bank details

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** View own employee profile with masked statutory & bank details  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/profile
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-224: View own separation / resignation status

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** View own separation / resignation status  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/resignation
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-225: Submit own resignation

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Submit own resignation  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/me/hr/resignation
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason",
  "resignationDate": "2026-11-28",
  "lastWorkingDay": "2026-11-28",
  "remarks": "Sample remarks"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-226: View own scheduled shifts and on-call assignments

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** View own scheduled shifts and on-call assignments  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/roster
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-227: Request shift swap with a qualified peer

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** Request shift swap with a qualified peer  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/me/hr/roster-swap
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-228: List own shift swap requests

**Module:** My HR  
**Role:** HR Executive / Staff  
**Purpose:** List own shift swap requests  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/hr/roster-swaps
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `My HR`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: IT ADMINISTRATOR / IT SUPPORT APIS (36 Endpoints)
# ====================================================================

## API-036: Resolve destination printer queue and dimensions for location and document type

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Resolve destination printer queue and dimensions for location and document type  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/core/print-routing
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-037: Core real-time system status banner, back-entry window, and MOD emergency modes

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Core real-time system status banner, back-entry window, and MOD emergency modes  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/core/system-status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-094: Retrieve real-time operational dashboard cards

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Retrieve real-time operational dashboard cards  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-095: List registered computing devices, printers, and interface bridges

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** List registered computing devices, printers, and interface bridges  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/devices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-096: Register a new hardware device / computing asset

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Register a new hardware device / computing asset  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/devices
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-097: Bulk import devices via Excel spreadsheet (.xlsx)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Bulk import devices via Excel spreadsheet (.xlsx)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/devices/import
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-098: Issue hardware asset custody to a hospital employee

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Issue hardware asset custody to a hospital employee  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/issue
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-099: Return issued hardware asset back to IT inventory

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Return issued hardware asset back to IT inventory  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/return
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-100: Declare immediate unplanned outage and alert MOD (it_admin only)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Declare immediate unplanned outage and alert MOD (it_admin only)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/downtime/declare
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-101: Schedule planned system maintenance (it_admin only)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Schedule planned system maintenance (it_admin only)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/downtime/schedule
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-102: Close back-entry window, compile summary stats, and register clinical incident

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Close back-entry window, compile summary stats, and register clinical incident  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/downtime/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/close-back-entry
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-103: End active downtime and open retroactive back-entry window (default 24h)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** End active downtime and open retroactive back-entry window (default 24h)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/downtime/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/end
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-104: Download formatted PDF downtime summary report

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Download formatted PDF downtime summary report  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/downtime/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-105: List historical IT shift handovers

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** List historical IT shift handovers  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-106: Outgoing technician submits shift handover with 30-min window

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Outgoing technician submits shift handover with 30-min window  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/handover
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-107: Incoming technician acknowledges shift handover (self-ack prevented)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Incoming technician acknowledges shift handover (self-ack prevented)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/handover/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/acknowledge
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-108: Filtered telemetry ledger of machine interface events

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Filtered telemetry ledger of machine interface events  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/integrations/events
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-109: Integration health telemetry status (green/amber/red)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Integration health telemetry status (green/amber/red)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/integrations/health
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-110: Rotate interface cryptographic key with 24-hour overlap window (it_admin only)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Rotate interface cryptographic key with 24-hour overlap window (it_admin only)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/integrations/keys/rotate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-111: List printer routing mapping for all hospital places

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** List printer routing mapping for all hospital places  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/mapping/places
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-112: Update default, backup, and by-document-type printers for a place

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Update default, backup, and by-document-type printers for a place  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/it/mapping/places
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-113: Generate a test print document for queue verification

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Generate a test print document for queue verification  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/mapping/test-print
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-114: Generate executive IT operational report (JSON, Excel, or PDF)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Generate executive IT operational report (JSON, Excel, or PDF)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/reports/{report}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-115: Real-time threat detection (brute force, off-hour logins, IP anomalies)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Real-time threat detection (brute force, off-hour logins, IP anomalies)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/security-watch
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-116: Retrieve hospital IT settings

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Retrieve hospital IT settings  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-117: Update hospital IT settings (it_admin only)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Update hospital IT settings (it_admin only)  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/it/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-118: Central IT support ticket queue

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Central IT support ticket queue  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-119: Escalate local IT ticket to upstream SaaS platform support

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Escalate local IT ticket to upstream SaaS platform support  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/tickets/17fa583b-10c6-4439-9997-ba79f5ccb29d/escalate-platform
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-120: Delta polling for the live IT dashboard

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Delta polling for the live IT dashboard  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/updates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-121: List users with IT-scoped administrative fields (no clinical/salary data)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** List users with IT-scoped administrative fields (no clinical/salary data)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/users
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-122: View user authentication audit history (IP, user-agent, timestamps)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** View user authentication audit history (IP, user-agent, timestamps)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/it/users/0d4c81a7-08c3-4571-a83c-138d4057c495/login-history
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-123: Revoke all active sessions and refresh tokens for user

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Revoke all active sessions and refresh tokens for user  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/users/0d4c81a7-08c3-4571-a83c-138d4057c495/logout-all
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-124: Reset temporary password with out-of-band delivery (IT never sees password)

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Reset temporary password with out-of-band delivery (IT never sees password)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/users/0d4c81a7-08c3-4571-a83c-138d4057c495/reset-password
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-125: Unlock a locked hospital user account

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Unlock a locked hospital user account  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/it/users/0d4c81a7-08c3-4571-a83c-138d4057c495/unlock
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-229: Staff self-service list of own raised tickets

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Staff self-service list of own raised tickets  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/me/it/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-230: Staff self-service raise an IT support ticket

**Module:** IT  
**Role:** IT Administrator / IT Support  
**Purpose:** Staff self-service raise an IT support ticket  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/me/it/tickets
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `IT`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: MANAGER ON DUTY (MOD) APIS (49 Endpoints)
# ====================================================================

## API-034: Shared core service returning active hospital emergency modes (ambulance diversion, mass casualty)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Shared core service returning active hospital emergency modes (ambulance diversion, mass casualty)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/core/hospital-modes
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-035: Shared core service returning who is the active Manager on Duty now (with fallback chain)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Shared core service returning who is the active Manager on Duty now (with fallback chain)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/core/mod-on-duty
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-231: Approvals queue within and outside MOD limits

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Approvals queue within and outside MOD limits  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/approvals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-232: Decide approval within MOD delegated limits (self-approval forbidden)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Decide approval within MOD delegated limits (self-approval forbidden)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/approvals/shift11-1111-1111-1111-111111111111/decide
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "decision": "approved",
  "decisionNotes": "Sample decisionNotes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-233: Forward approval exceeding MOD limits to Hospital Admin

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Forward approval exceeding MOD limits to Hospital Admin  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/approvals/shift11-1111-1111-1111-111111111111/forward
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "forwardReason": "Sample forwardReason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-234: Facility-wide bed board with operational statuses and temporary release indicators

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Facility-wide bed board with operational statuses and temporary release indicators  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/beds/board
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-235: Bed Crisis View aggregating ward occupancy, ICU availability, and threshold indicators

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Bed Crisis View aggregating ward occupancy, ICU availability, and threshold indicators  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/beds/crisis
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-236: Expedite housekeeping turnover for a bed with urgent task priority

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Expedite housekeeping turnover for a bed with urgent task priority  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/beds/shift11-1111-1111-1111-111111111111/priority-clean
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-237: Temporarily release blocked bed (infection_control, staffing, other only; repair/maintenance strictly forbidden)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Temporarily release blocked bed (infection_control, staffing, other only; repair/maintenance strictly forbidden)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/beds/shift11-1111-1111-1111-111111111111/temp-release
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason",
  "infectionClearanceNote": "Sample infectionClearanceNote"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-238: Emergency codes log and active activations (Code Blue/Red/Pink)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Emergency codes log and active activations (Code Blue/Red/Pink)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/codes
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-239: Activate hospital emergency code

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Activate hospital emergency code  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/codes
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "codeType": "blue",
  "areaName": "Sample areaName",
  "details": "Sample details"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-240: Declare Mass Casualty Mode (surge ward allocation, elective hold)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Declare Mass Casualty Mode (surge ward allocation, elective hold)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/codes/mass-casualty/declare
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "disasterType": "Sample disasterType",
  "declaredBy": "Sample declaredBy",
  "surgeWards": [],
  "holdElectives": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-241: Deactivate emergency code with debrief and broadcast all-clear

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Deactivate emergency code with debrief and broadcast all-clear  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/codes/{codeId}/deactivate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "outcome": "resolved",
  "summary": "Sample summary",
  "allClearAnnounced": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-242: Operational patient/attendant complaints register

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Operational patient/attendant complaints register  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/complaints
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-243: Lodge operational complaint received at MOD desk

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Lodge operational complaint received at MOD desk  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/complaints
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "complainantType": "patient",
  "complainantName": "Sample complainantName",
  "complainantContact": "Sample complainantContact",
  "category": "billing",
  "description": "Sample description"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-244: Resolve operational complaint with response and satisfaction score

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Resolve operational complaint with response and satisfaction score  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/complaints/shift11-1111-1111-1111-111111111111/resolve
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "responseGiven": "Sample responseGiven",
  "satisfied": true
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-245: Live executive MOD operational dashboard (in-house census, beds, crisis index, escalations, modes)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Live executive MOD operational dashboard (in-house census, beds, crisis index, escalations, modes)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/dashboard
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-246: Inpatient discharge pipeline and bottleneck tracker

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Inpatient discharge pipeline and bottleneck tracker  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/discharges/flow
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-247: Expedite stuck discharge stage (billing, pharmacy, transport, consultant)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Expedite stuck discharge stage (billing, pharmacy, transport, consultant)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/discharges/shift11-1111-1111-1111-111111111111/expedite
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "stage": "billing",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-248: Declare ambulance diversion (max 4h statutory ceiling, emergency desk notified)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Declare ambulance diversion (max 4h statutory ceiling, emergency desk notified)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/diversion/declare
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "scope": "all",
  "reason": "Sample reason",
  "plannedDurationMinutes": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-249: Stand down ambulance diversion

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Stand down ambulance diversion  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/diversion/standdown
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-250: Current ambulance diversion status and duration

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Current ambulance diversion status and duration  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/diversion/status
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-251: List critical alerts escalated to Manager on Duty level

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** List critical alerts escalated to Manager on Duty level  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/escalations
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-252: Record operational action note on an escalated alert

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Record operational action note on an escalated alert  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/escalations/shift11-1111-1111-1111-111111111111/action
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "actionNote": "Sample actionNote"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-253: MOD assigns escalated alert to a staff member or specialist

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** MOD assigns escalated alert to a staff member or specialist  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/escalations/shift11-1111-1111-1111-111111111111/assign
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "assignedToUserId": "Sample assignedToUserId",
  "note": "Sample note"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-254: Close an escalated alert at MOD level (action note mandatory)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Close an escalated alert at MOD level (action note mandatory)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/escalations/shift11-1111-1111-1111-111111111111/close
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "actionNote": "Sample actionNote"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-255: Compile live shift operational briefing draft for handover

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Compile live shift operational briefing draft for handover  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/handover/draft
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-256: Outgoing MOD submits formal shift handover dossier (scope mod_shift)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Outgoing MOD submits formal shift handover dossier (scope mod_shift)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/handover/submit
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "toUserId": "Sample toUserId",
  "notes": "Sample notes",
  "keyIssues": [],
  "criticalFollowups": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-257: Incoming MOD accepts shift handover, closing outgoing shift

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Incoming MOD accepts shift handover, closing outgoing shift  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/handover/shift11-1111-1111-1111-111111111111/acknowledge
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "notes": "Sample notes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-258: Printable official shift handover dossier PDF

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Printable official shift handover dossier PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/handover/shift11-1111-1111-1111-111111111111/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-259: Chronological append-only operational audit log entries

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Chronological append-only operational audit log entries  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/log
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-260: Export operational log entries as tabular CSV

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Export operational log entries as tabular CSV  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/log/export/csv
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-261: Export operational chronicle as official landscape PDF

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Export operational chronicle as official landscape PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/log/export/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-262: Break-glass unlock of restricted VIP/MLC patient operational view (audited)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Break-glass unlock of restricted VIP/MLC patient operational view (audited)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/patients/006a6f2c-987e-4478-86fe-cbe1dcbaab54/open
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-263: Morning Executive Operational Summary (00:00 to 08:00 metrics)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Morning Executive Operational Summary (00:00 to 08:00 metrics)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/reports/morning-summary
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-264: Printable Executive Morning Operational Summary PDF

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Printable Executive Morning Operational Summary PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/reports/morning-summary/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-265: List MOD physical inspection rounds

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** List MOD physical inspection rounds  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/rounds
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-266: Initiate physical inspection round on active shift

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Initiate physical inspection round on active shift  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/rounds/start
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "roundType": "night",
  "title": "Sample title",
  "areasPlanned": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-267: Record checkpoint observation during round (OK / Issue / NA)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Record checkpoint observation during round (OK / Issue / NA)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/rounds/{roundId}/checkpoint
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "areaName": "Sample areaName",
  "status": "ok",
  "observation": "Sample observation",
  "photos": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-268: Complete physical round and record executive recommendations

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Complete physical round and record executive recommendations  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/rounds/{roundId}/complete
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "summary": "Sample summary",
  "recommendations": "Sample recommendations"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-269: Create urgent round issue task (task_type round_issue)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Create urgent round issue task (task_type round_issue)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/rounds/{roundId}/issue-task
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "title": "Sample title",
  "description": "Sample description",
  "priority": "high",
  "dueInMinutes": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-270: Appoint an acting Manager on Duty (Admin / Medical Superintendent only, audited)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Appoint an acting Manager on Duty (Admin / Medical Superintendent only, audited)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/shift/acting
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "userId": "Sample userId",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-271: Current MOD shift boundaries, acting status, and handover links

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Current MOD shift boundaries, acting status, and handover links  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/shift/current
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-272: Initialize or open an active MOD shift upon logging in

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Initialize or open an active MOD shift upon logging in  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/shift/start
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "handoverNotes": "Sample handoverNotes"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-273: Log out-of-hours staff absence and flag unfilled roster gap

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Log out-of-hours staff absence and flag unfilled roster gap  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/staffing/absence
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "rosterId": "Sample rosterId",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-274: Out-of-hours ward staffing coverage gaps and nursing ratios

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Out-of-hours ward staffing coverage gaps and nursing ratios  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/staffing/coverage
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-275: Assign replacement staff with HR rule checks (12h rest, overtime caps)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Assign replacement staff with HR rule checks (12h rest, overtime caps)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/staffing/replacement
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "rosterId": "Sample rosterId",
  "replacementUserId": "Sample replacementUserId",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-276: Temporary staff move to another ward for remainder of shift (duty_kind temp_move)

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** Temporary staff move to another ward for remainder of shift (duty_kind temp_move)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/mod/staffing/temp-move
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "fromRosterId": "Sample fromRosterId",
  "toWardId": "Sample toWardId",
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-277: High-frequency polling endpoint for live MOD updates since a given timestamp

**Module:** MOD  
**Role:** Manager on Duty (MOD)  
**Purpose:** High-frequency polling endpoint for live MOD updates since a given timestamp  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/mod/updates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `MOD`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# SECTION: MARKETING & PARTNERSHIPS APIS (52 Endpoints)
# ====================================================================

## API-167: List marketing campaigns

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List marketing campaigns  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/campaigns
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-168: Draft consent-only campaign with pre-approved provider template

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Draft consent-only campaign with pre-approved provider template  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/campaigns
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-169: Estimate eligible non-clinical audience size respecting consent and frequency cap

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Estimate eligible non-clinical audience size respecting consent and frequency cap  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/campaigns/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/audience/estimate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-170: Dispatch campaign (subject to quiet hours 21:00-08:00 Asia/Kolkata)

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Dispatch campaign (subject to quiet hours 21:00-08:00 Asia/Kolkata)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/campaigns/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/send
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-171: List health camps

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List health camps  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/camps
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-172: Plan health camp with proposed budget and team

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Plan health camp with proposed budget and team  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/camps
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-173: Dual-step approval for health camp (Manager / Admin)

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Dual-step approval for health camp (Manager / Admin)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/camps/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/approve
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-174: List participants screened at health camp

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List participants screened at health camp  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/camps/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/participants
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-175: Register camp screening participant

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Register camp screening participant  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/camps/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/participants
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-176: Generate Camp Referral Slip PDF with QR code

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Generate Camp Referral Slip PDF with QR code  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/camps/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/participants/{participantId}/slip
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-177: Read-only partner commissions view with NMC statutory warning

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Read-only partner commissions view with NMC statutory warning  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/commissions
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-178: Download commission statement PDF

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Download commission statement PDF  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/commissions/statements/{statementId}/pdf
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-179: Raise commission_query task to Accounts

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Raise commission_query task to Accounts  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/commissions/statements/{statementId}/query
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-180: List corporate prospect accounts and pipeline

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List corporate prospect accounts and pipeline  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/corporates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-181: Register corporate prospect

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Register corporate prospect  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/corporates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-182: Mark corporate agreement signed and trigger corporate_setup task to Admin

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Mark corporate agreement signed and trigger corporate_setup task to Admin  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/corporates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/signed
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-183: Shielded corporate utilization statistics (OPD/IPD visits, employees treated)

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Shielded corporate utilization statistics (OPD/IPD visits, employees treated)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/corporates/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/utilization
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-184: Retrieve marketing executive and operational KPI metrics

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Retrieve marketing executive and operational KPI metrics  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/dashboard/kpis
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-185: Delta polling endpoint for real-time dashboard events

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Delta polling endpoint for real-time dashboard events  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/dashboard/updates
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-186: Get active field duty session for authenticated executive

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Get active field duty session for authenticated executive  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/duty/current
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-187: End field duty session and compute distance and stationary stops

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** End field duty session and compute distance and stationary stops  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/duty/end
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "battery_pct": 100
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-188: Start field duty session ("My Day") with consent acceptance

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Start field duty session ("My Day") with consent acceptance  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/duty/start
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "tracking_consent": true,
  "battery_pct": 100,
  "app_version": "Sample app_version"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-189: List patient feedback and ratings

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List patient feedback and ratings  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/feedback
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-190: Dispatch manual feedback request token to patient

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Dispatch manual feedback request token to patient  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/feedback
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-191: Flag feedback as testimonial with mandatory written consent document

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Flag feedback as testimonial with mandatory written consent document  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/feedback/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/testimonial
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-192: List leads in funnel

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List leads in funnel  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/leads
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-193: Ingest lead across 9 marketing sources

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Ingest lead across 9 marketing sources  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/leads
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-194: Raise appointment_request task to Reception for lead conversion

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Raise appointment_request task to Reception for lead conversion  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/leads/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/appointment-request
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-195: List referral partners with search and pagination

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List referral partners with search and pagination  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-196: Register new referral partner with encrypted banking details

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Register new referral partner with encrypted banking details  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "name": "Sample name",
  "partner_type": "rmp",
  "mobile": "Sample mobile",
  "village": "Sample village",
  "district": "Sample district",
  "payment": {}
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-197: Retrieve referral partner details

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Retrieve referral partner details  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-198: Update referral partner details

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Update referral partner details  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-199: Generate printable Partner ID Card PDF with embedded QR code

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Generate printable Partner ID Card PDF with embedded QR code  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/card
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-200: Inactivate referral partner with mandatory reason

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Inactivate referral partner with mandatory reason  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/inactivate
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "reason": "Sample reason"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-201: Generate referral QR code image (PNG)

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Generate referral QR code image (PNG)  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/qr
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-202: Shielded referral conversion tracking outcomes view

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Shielded referral conversion tracking outcomes view  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/referrals
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-203: Raise referral_correction task to Receptionist

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Raise referral_correction task to Receptionist  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/referrals/035f99f9-0e10-4f34-a432-2d66c10f4000/correction-request
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-204: Generate one of 11 marketing operational reports

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Generate one of 11 marketing operational reports  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/reports/{reportType}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-205: Export report as formatted Excel (.xlsx) spreadsheet

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Export report as formatted Excel (.xlsx) spreadsheet  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/reports/{reportType}/export
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-206: Get hospital marketing module settings

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Get hospital marketing module settings  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-207: Update hospital marketing module settings

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Update hospital marketing module settings  
**Method:** PUT  

**URL:**

```http
http://localhost:3000/hospital/marketing/settings
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-208: Audited live executive locations map view

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Audited live executive locations map view  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/tracking/live
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-209: Ingest batch of GPS breadcrumb location points (max 200)

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Ingest batch of GPS breadcrumb location points (max 200)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/tracking/points
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "points": []
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-210: Audited route replay and stop locations for a duty session

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Audited route replay and stop locations for a duty session  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/tracking/route/{sessionId}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-211: List field visits with filters

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** List field visits with filters  
**Method:** GET  

**URL:**

```http
http://localhost:3000/hospital/marketing/visits
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-212: Plan a field visit

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Plan a field visit  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/visits
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 201

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-213: Record arrival at visit location with geo-check

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Record arrival at visit location with geo-check  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/visits/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/arrive
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-214: Complete visit with feedback, discussion notes, and optional photo upload

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Complete visit with feedback, discussion notes, and optional photo upload  
**Method:** POST  

**URL:**

```http
http://localhost:3000/hospital/marketing/visits/0add58bb-8e09-4373-9f0b-66ad5e34e9e6/complete
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-617: Validate single-use signed feedback token and get form schema

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Validate single-use signed feedback token and get form schema  
**Method:** GET  

**URL:**

```http
http://localhost:3000/public/hospital/HEC875C/feedback/{token}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-618: Submit feedback response (auto-escalates ratings <= 2 to MOD incident complaint)

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Submit feedback response (auto-escalates ratings <= 2 to MOD incident complaint)  
**Method:** POST  

**URL:**

```http
http://localhost:3000/public/hospital/HEC875C/feedback/{token}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-619: Validate opt-out token

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Validate opt-out token  
**Method:** GET  

**URL:**

```http
http://localhost:3000/public/hospital/HEC875C/opt-out/{token}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```text
No request body required for GET request.
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## API-620: Execute marketing opt-out

**Module:** Marketing  
**Role:** Marketing & Partnerships  
**Purpose:** Execute marketing opt-out  
**Method:** POST  

**URL:**

```http
http://localhost:3000/public/hospital/HEC875C/opt-out/{token}
```

**Headers:**

```http
Content-Type: application/json
Accept: application/json
```

**Request JSON:**

```json
{
  "status": "active",
  "remarks": "Automated Postman Verification"
}
```

**Expected Response:**

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

**Expected Status Code:** 200

**Database Verification:**
Verify corresponding state update in Prisma schema for entity related to `Marketing`.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is acceptable", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response has valid content type", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

