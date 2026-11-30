# Hospital Admin Flow — Multi-Tenant Hospital Administration & Daily Operations

A comprehensive end-to-end operational guide for Hospital Administrators, Medical Superintendents, Operations Directors, and Branch Admins operating the Multi-Tenant Hospital Management System (HMS) backend.

Base Path: `/api/v1/hospital`  
All protected endpoints require: `Authorization: Bearer <access_token>`

Standard Response Envelope:
```json
{
  "success": true,
  "data": { ... }
}
```

Standard Error Envelope:
```json
{
  "success": false,
  "code": "ERROR_CODE",
  "message": "Human readable description",
  "details": {}
}
```

---

## Table of Contents
1. [Architecture & Multi-Tenancy Overview](#1-architecture--multi-tenancy-overview)
2. [Phase A: Initial Hospital Onboarding & Setup Wizard](#2-phase-a-initial-hospital-onboarding--setup-wizard)
3. [Phase B: Facility Infrastructure & Departments](#3-phase-b-facility-infrastructure--departments)
4. [Phase C: Staff Management, Roles & Dynamic Access](#4-phase-c-staff-management-roles--dynamic-access)
5. [Phase D: Tariffs, Price Lists & Doctor Targets](#5-phase-d-tariffs-price-lists--doctor-targets)
6. [Phase E: Multi-Level Financial & Operational Approvals](#6-phase-e-multi-level-financial--operational-approvals)
7. [Phase F: Marketing, Discounts & Referral Tracking](#7-phase-f-marketing-discounts--referral-tracking)
8. [Phase G: Quality Audits, Inspections & Statutory Compliance](#8-phase-g-quality-audits-inspections--statutory-compliance)
9. [Phase H: Housekeeping & Bed Turnaround Management](#9-phase-h-housekeeping--bed-turnaround-management)
10. [Phase I: Medical Records Department (MRD) Operations](#10-phase-i-medical-records-department-mrd-operations)
11. [Phase J: Store, Procurement & Inventory Management](#11-phase-j-store-procurement--inventory-management)
12. [Phase K: Executive Dashboard & Analytics Reports](#12-phase-k-executive-dashboard--analytics-reports)
13. [Phase L: Audit Trails, Subscription & Platform Support](#13-phase-l-audit-trails-subscription--platform-support)
14. [Phase M: Automated Background Scheduled Jobs](#14-phase-m-automated-background-scheduled-jobs)

---

## 1. Architecture & Multi-Tenancy Overview

The Hospital Admin backend enforces strict multi-tenancy, defense-in-depth authorization, and package limits:

1. **Row-Level Security (RLS):**
   * PostgreSQL RLS is enabled and forced (`FORCE ROW LEVEL SECURITY`) on all 16 hospital tables.
   * On every HTTP request, tenant middleware extracts `hospitalId` from the verified JWT access token and sets the database session variables:
     ```sql
     SET LOCAL app.hospital_id = '<hospital_uuid>';
     SET LOCAL app.user_id = '<user_uuid>';
     ```
   * Any query executed during the request lifecycle is automatically constrained by PostgreSQL policies to `hospital_id = current_setting('app.hospital_id')::uuid`.

2. **Branch Scoping:**
   * If a user possesses the `branch_admin` sub-role or has an explicit `branch_id` assigned, all location-sensitive queries automatically append `branch_id = user.branchId`.

3. **Effective Permissions Matrix:**
   $$\text{Effective Permissions} = (\text{Role.permissions} \cup \text{User.extra\_access}) \cap \text{Hospital.enabled\_modules}$$
   * Request authorization verifies `(moduleKey, action)` against this computed intersection.

4. **Entitlements & Package Guard:**
   * User creation, branch provisioning, bed allocation, and module activation call the central entitlement service (`resolveHospitalPackage`).
   * Breaching limits returns `409 PACKAGE_LIMIT` with `{ limit, used, upgradeHint }`.

---

## 2. Phase A: Initial Hospital Onboarding & Setup Wizard

When Super Admin creates a hospital tenant, an initial `hospital_admin` user account is provisioned with a temporary password and `must_change_password = true`.

### Step 1: Authentication & Forced Password Reset
```http
POST /api/v1/hospital/auth/login
Content-Type: application/json

{
  "email": "admin@cityhospital.com",
  "password": "TempPassword!2026"
}
```
*Returns `403 PASSWORD_CHANGE_REQUIRED` or returns access token with `mustChangePassword: true`.*

Hospital Admin must immediately set a permanent password:
```http
PATCH /api/v1/hospital/auth/change-password
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "currentPassword": "TempPassword!2026",
  "newPassword": "Secure#Hospital2026!"
}
```

### Step 2: Running the 8-Step Setup Wizard
Hospital configuration is divided into 14 distinct sections in `hospital_settings`. The setup wizard tracks completion progress:

1. **Check Wizard Status:**
   ```http
   GET /api/v1/hospital/setup/wizard
   ```
   *Response includes `stepsCompleted` and `currentStep`.*

2. **Configure Hospital Profile:**
   ```http
   PATCH /api/v1/hospital/setup/sections/profile
   {
     "name": "City Care Multispeciality Hospital",
     "tagline": "Compassionate Healthcare Excellence",
     "registrationNo": "HOSP/MH/2026/8941",
     "taxId": "27AABCC1234F1Z5",
     "contact": { "phone": "+91-22-25550100", "emergency": "1066", "email": "info@citycare.org" },
     "address": { "line1": "100 Healthcare Blvd", "city": "Mumbai", "state": "Maharashtra", "pincode": "400001" }
   }
   ```

3. **Configure Shift Timings & Handover Policies:**
   ```http
   PATCH /api/v1/hospital/setup/sections/shifts
   {
     "shifts": [
       { "code": "MORN", "name": "Morning Shift", "startTime": "07:00", "endTime": "15:00" },
       { "code": "EVNG", "name": "Evening Shift", "startTime": "15:00", "endTime": "23:00" },
       { "code": "NIGHT", "name": "Night Shift", "startTime": "23:00", "endTime": "07:00" }
     ],
     "handoverWindowMinutes": 30
   }
   ```

4. **Configure Billing & Counter Controls:**
   ```http
   PATCH /api/v1/hospital/setup/sections/billing
   {
     "defaultCurrency": "INR",
     "cashDiscountLimit": 500,
     "counterRefundLimit": 1000,
     "requireDoctorOnBill": true,
     "autoApplyTax": true
   }
   ```

5. **Configure Document Auto-Numbering Prefixes:**
   ```http
   PATCH /api/v1/hospital/setup/sections/numbering
   {
     "prefixes": {
       "bill": "INV-",
       "receipt": "REC-",
       "requisition": "REQ-",
       "purchase_order": "PO-",
       "grn": "GRN-",
       "mrd": "MRD-",
       "task": "TSK-"
     }
   }
   ```

6. **Finalize Setup Wizard:**
   ```http
   POST /api/v1/hospital/setup/wizard/complete
   ```
   *Marks `setup_wizard.status = 'completed'` and unlocks all clinical/administrative features.*

---

## 3. Phase B: Facility Infrastructure & Departments

The hospital layout is modeled using a single, hierarchical table: `locations`.

### 1. The 10-Level Hierarchy
Supported `location_type` values:
`branch` $\rightarrow$ `building` $\rightarrow$ `floor` $\rightarrow$ `ward` $\rightarrow$ `room` $\rightarrow$ `bed`  
Auxiliary points: `counter`, `store`, `ot`, `queue_screen`.

```mermaid
graph TD
    B[Branch: Main Campus] --> BLDG[Building: Surgical Wing]
    BLDG --> F[Floor: 2nd Floor]
    F --> W[Ward: Male Surgical Ward]
    W --> R[Room: Room 201 Semi-Private]
    R --> BED1[Bed: BED-201-A]
    R --> BED2[Bed: BED-201-B]
    B --> STR[Store: Main Central Pharmacy]
    B --> CTR[Counter: OPD Reception 1]
    B --> OT[OT: Major Operation Theatre 1]
```

### 2. Creating Locations
```http
POST /api/v1/hospital/setup/locations
{
  "locationType": "ward",
  "code": "MSW-01",
  "name": "Male Surgical Ward",
  "parentId": "<floor_uuid>",
  "branchId": "<branch_uuid>",
  "attributes": {
    "wardType": "general",
    "gender": "male",
    "nurseRatio": "1:5",
    "nursingStation": "NS-02"
  }
}
```

### 3. Provisioning Beds with Lifecycle Status
When creating a bed, `bedStatus` is mandatory and defaults to `available`:
```http
POST /api/v1/hospital/setup/locations
{
  "locationType": "bed",
  "code": "BED-201-A",
  "name": "Bed 201A",
  "parentId": "<room_uuid>",
  "branchId": "<branch_uuid>",
  "bedStatus": "available",
  "attributes": {
    "bedTypeCode": "ICU_VENTILATOR",
    "features": ["oxygen_port", "cardiac_monitor", "motorized_elevation"]
  }
}
```
*Checked against package limit `maxBeds`. Returns `409 PACKAGE_LIMIT` if cap is exceeded.*

### 4. Creating Hospital Departments
```http
POST /api/v1/hospital/setup/departments
{
  "code": "CARDIO",
  "name": "Cardiology & Cardiac Surgery",
  "departmentType": "clinical",
  "headOfDepartment": "<doctor_user_uuid>",
  "status": "active"
}
```

---

## 4. Phase C: Staff Management, Roles & Dynamic Access

### 1. Managing Custom Hospital Roles
Each hospital inherits standard role templates cloned from platform defaults, but can customize permissions:
```http
POST /api/v1/hospital/users/roles
{
  "code": "SENIOR_NURSE",
  "name": "Senior Staff Nurse",
  "permissions": {
    "housekeeping": ["view", "create", "edit"],
    "inspections": ["view", "create"],
    "mrd": ["view"],
    "store": ["view", "create"]
  }
}
```

### 2. Staff Onboarding (Users)
Staff accounts are provisioned under the hospital with rich role-specific metadata:

```http
POST /api/v1/hospital/users
{
  "name": "Dr. Aarav Mehta",
  "email": "aarav.mehta@citycare.org",
  "mobile": "+91-9820012345",
  "role": "doctor",
  "subRole": "specialist_doctor",
  "departmentId": "<cardiology_uuid>",
  "branchId": "<main_campus_uuid>",
  "employeeCode": "DOC-CARD-008",
  "profile": {
    "gender": "male",
    "designation": "Consultant Interventional Cardiologist",
    "joiningDate": "2026-01-15",
    "clinical": {
      "qualifications": "MBBS, MD (Med), DM (Cardio)",
      "council": "Maharashtra Medical Council",
      "registrationNo": "MMC-2015-08-1234",
      "registrationExpiry": "2029-08-31",
      "specialities": ["Cardiology", "Angioplasty", "Echocardiography"]
    },
    "doctor": {
      "onLetterhead": true,
      "opdSchedule": [
        { "day": "Monday", "start": "09:00", "end": "13:00", "slotMinutes": 15, "room": "OPD-102" },
        { "day": "Wednesday", "start": "09:00", "end": "13:00", "slotMinutes": 15, "room": "OPD-102" },
        { "day": "Friday", "start": "14:00", "end": "18:00", "slotMinutes": 15, "room": "OPD-102" }
      ],
      "discountLimits": { "opd": 20, "ipd": 10, "surgery": 5 }
    }
  },
  "loginChannels": ["web", "doctor_app"]
}
```
*Enforces: total staff user caps, role caps for doctors/receptionists, and `login_channels` features (`doctor_app`).*

### 3. Granting Role Overrides (`extra_access`)
Admin can grant fine-grained extra privileges to trusted users without changing their global role:
```http
POST /api/v1/hospital/access/users/<user_uuid>/extra-access
{
  "extraAccess": {
    "store": ["approve"],
    "reports": ["view", "export"]
  }
}
```

---

## 5. Phase D: Tariffs, Price Lists & Doctor Targets

### 1. Service Items & Master Tariffs (`price_items`)
Defines base prices for consultations, procedures, lab investigations, room rents, and nursing:
```http
POST /api/v1/hospital/pricing/items
{
  "code": "CARD-ECG-12",
  "name": "12-Lead Electrocardiogram (ECG)",
  "category": "cardiology",
  "serviceType": "procedure",
  "departmentId": "<cardio_dept_uuid>",
  "basePrice": 450.00,
  "hsnCode": "999312",
  "gstPercent": 0,
  "status": "active"
}
```

### 2. Multi-Tier Rate Cards (Walk-In, Corporate, Insurance)
Rate cards define pricing multipliers or fixed overrides for corporate tie-ups (CGHS, ECHS, TPA):
```http
POST /api/v1/hospital/pricing/rate-cards
{
  "code": "TPA-STAR-2026",
  "name": "Star Health Insurance Tariff 2026",
  "rateCardType": "insurance",
  "markupPercent": -10.0,
  "status": "active"
}
```

### 3. Doctor Revenue Share Rules
Configures revenue share percentages for OPD consultations, IPD visits, and surgeries:
```http
POST /api/v1/hospital/pricing/doctor-shares
{
  "doctorId": "<doctor_uuid>",
  "serviceType": "opd_consultation",
  "shareType": "percentage",
  "shareValue": 70.0,
  "effectiveFrom": "2026-01-01"
}
```

### 4. Monthly Doctor Performance Targets
Admins set targets across clinical and financial metrics:
```http
POST /api/v1/hospital/targets/bulk
{
  "month": "2026-10",
  "targets": [
    {
      "doctorId": "<doctor_uuid>",
      "opdVisits": 350,
      "ipdAdmissions": 25,
      "proceduresCount": 15,
      "revenueInr": 500000
    }
  ]
}
```
*Progress is tracked dynamically in `GET /targets/performance` and rolled over monthly by background jobs.*

---

## 6. Phase E: Multi-Level Financial & Operational Approvals

### 1. Approval Matrix Rules
Rules route approval requests based on document type and financial thresholds:
* Purchases $\le$ ₹25,000 $\rightarrow$ Store Incharge
* Purchases ₹25,001 - ₹100,000 $\rightarrow$ Finance Manager
* Purchases $>$ ₹100,000 $\rightarrow$ Medical Superintendent / Hospital Admin

```http
POST /api/v1/hospital/approvals/rules
{
  "ruleType": "approval_matrix",
  "sourceType": "purchase_order",
  "minAmount": 25000.01,
  "maxAmount": 100000.00,
  "approverRole": "finance_manager"
}
```

### 2. Submitting an Approval Request
```http
POST /api/v1/hospital/approvals
{
  "approvalType": "po_approval",
  "sourceType": "purchase_order",
  "sourceId": "<po_uuid>",
  "amount": 75000.00,
  "reason": "Bi-monthly emergency cardiac medication re-order"
}
```
*Generates unique sequence `APP-XXXXX` and triggers alerts to designated approvers.*

### 3. Delegation of Approval Authority
When an approver goes on leave, authority is securely delegated with automatic expiration:
```http
POST /api/v1/hospital/approvals/delegation
{
  "delegateToUserId": "<vice_superintendent_uuid>",
  "until": "2026-10-25T18:00:00Z",
  "reason": "Attending International Cardiology Summit"
}
```

### 4. Decisioning
```http
POST /api/v1/hospital/approvals/<approval_uuid>/decide
{
  "decision": "approved",
  "comment": "Verified against quarterly consumable budget. Approved."
}
```

---

## 7. Phase F: Marketing, Discounts & Referral Tracking

### 1. Promotional Discount Coupons
```http
POST /api/v1/hospital/coupons
{
  "code": "SENIORCITIZEN10",
  "couponType": "general",
  "discountType": "percentage",
  "discountValue": 10,
  "minBillAmount": 500,
  "maxDiscountAmount": 250,
  "validFrom": "2026-01-01T00:00:00Z",
  "validUntil": "2026-12-31T23:59:59Z",
  "usesAllowed": 1000
}
```

### 2. Doctor & Partner Referral Tracking
Tracks patient referrals from diagnostic centers, clinics, and partner physicians:
```http
POST /api/v1/hospital/coupons
{
  "code": "REF-DR-SHAH",
  "couponType": "referral",
  "discountType": "flat",
  "discountValue": 100,
  "referrerPartyId": "<partner_doctor_party_uuid>",
  "usesAllowed": 500
}
```
*Every billing transaction using `REF-DR-SHAH` credits the referral audit ledger.*

---

## 8. Phase G: Quality Audits, Inspections & Statutory Compliance

### 1. Statutory Licenses Management
Hospital Admin tracks regulatory approvals to prevent legal lapses (Fire NOC, Pollution Board, AERB, Pharmacy License):
```http
POST /api/v1/hospital/inspections/licences
{
  "licenceName": "Hospital Biomedical Waste Authorization",
  "licenceNo": "MPCB/BMW/2024/771",
  "issuingAuthority": "State Pollution Control Board",
  "validFrom": "2024-11-01",
  "validUntil": "2026-10-31",
  "reminderDays": [60, 30, 7]
}
```
*Daily background jobs inspect expiries within 30 days and alert admin.*

### 2. Conducting Quality & Infection Control Audits
Supports NABH, JCI, Fire Safety, and OT Sterility checklists:
```http
POST /api/v1/hospital/inspections/records
{
  "checklistCode": "NABH_INFECTION_CONTROL",
  "title": "Monthly ICU & OT Sterility Audit - Oct 2026",
  "locationId": "<icu_ward_uuid>",
  "auditorName": "Dr. Sunita Rao (Infection Control Officer)",
  "scoring": {
    "hand_hygiene_compliance": { "score": 9, "max": 10, "pass": true },
    "biomedical_waste_color_segregation": { "score": 10, "max": 10, "pass": true },
    "air_handling_unit_hepa_filter_check": { "score": 5, "max": 10, "pass": false, "notes": "Filter due for replacement" }
  },
  "overallScore": 80,
  "passingScore": 85,
  "status": "failed"
}
```

### 3. Automatic Corrective Action Tasks (CAPA)
When an audit item fails, remediation tasks are created in `tasks`:
```http
POST /api/v1/hospital/inspections/records/<record_uuid>/actions
{
  "title": "Replace HEPA Filters in Surgical ICU AHU",
  "assignedTo": "<biomedical_engineer_uuid>",
  "dueAt": "2026-10-12T18:00:00Z",
  "priority": "high"
}
```

---

## 9. Phase H: Housekeeping & Bed Turnaround Management

### 1. Live Bed Occupancy Matrix
Admin and nursing supervisors monitor real-time bed states:
* `available` (ready for admission)
* `occupied` (inpatient admitted)
* `cleaning` (under terminal sanitization)
* `blocked` (maintenance / isolation quarantine)

```http
GET /api/v1/hospital/housekeeping/beds
```

### 2. Patient Discharge & Automated Cleaning Trigger
When an inpatient is discharged:
```http
POST /api/v1/hospital/housekeeping/bed-released
{
  "bedId": "<bed_uuid>",
  "dischargedPatientName": "Rajesh Sharma",
  "ipdNumber": "IPD-2026-0982",
  "urgency": "high"
}
```
**System Actions Executed Atomically:**
1. Bed status is set to `cleaning`, timestamping `bed_status_at`.
2. A housekeeping task is created (`task_type = 'housekeeping'`) with code `TSK-XXXXXX`.
3. Housekeeping roster receives an immediate in-app broadcast alert.

### 3. Cleaning Execution & Photo Proof Upload
The housekeeper claims and completes the task:
```http
POST /api/v1/hospital/housekeeping/tasks/<task_uuid>/proof
Content-Type: multipart/form-data

file: <sanitized_bed_photo.jpg>
notes: "UV sanitization and linen replacement completed."
```

### 4. Verification & Bed Return to Available
```http
POST /api/v1/hospital/housekeeping/tasks/<task_uuid>/verify
{
  "verifiedBy": "<nursing_supervisor_uuid>",
  "rating": 5,
  "remarks": "Inspected. Room is clean and ready for admission."
}
```
*Bed status automatically transitions from `cleaning` $\rightarrow$ `available`.*

---

## 10. Phase I: Medical Records Department (MRD) Operations

### 1. Discharged Patient File Indexing
Upon IPD discharge, physical charts are dispatched to MRD and registered:
```http
POST /api/v1/hospital/mrd/entries
{
  "ipdNo": "IPD-2026-0982",
  "patientName": "Sunil Varma",
  "uhid": "UHID-10892",
  "admissionDate": "2026-10-01",
  "dischargeDate": "2026-10-06",
  "primaryDoctorId": "<doctor_uuid>",
  "shelfLocation": "RACK-B4-SHELF-02",
  "fileStatus": "received",
  "restricted": false
}
```
*Generates unique registry code `MRD-XXXXX`.*

### 2. Discharge File Deficiency Chasing
MRD officers audit the physical file against the completeness checklist:
```http
POST /api/v1/hospital/mrd/entries/<mrd_uuid>/deficiency
{
  "deficiencies": [
    "Operative Notes signature missing from Dr. Mehta",
    "Discharge Summary blood sugar chart not attached"
  ],
  "responsibleDoctorId": "<doctor_uuid>",
  "chaseDeadline": "2026-10-10"
}
```
*Marks file as `incomplete` and generates a deficiency task in `tasks` assigned to Dr. Mehta.*

### 3. Restricted Case Guard (MLC, VIP Cases)
Files marked with `restricted = true` (Medico-Legal cases, VIP charts) mask confidential clinical text. Viewing requires legal/audit justification:
```http
POST /api/v1/hospital/mrd/entries/<mrd_uuid>/open
{
  "accessReason": "Summoned by Sessions Court, Order No. CRL/2026/89",
  "courtOfficerName": "Inspector K. Patil"
}
```
*Permanently logs the access justification, timestamp, and officer details in `audit_logs`.*

### 4. Statutory Registers & Legal Certificates
* Medical Fitness Certificate: `GET /mrd/certificates/fitness/:id/print` (Generates PDF)
* Cause of Death Certificate (MCCD Form 4/4A): `POST /mrd/certificates/death`
* Export Medico-Legal Case (MLC) Register to Excel: `GET /mrd/registers/mlc/export`
* Export Birth & Death Register to Excel: `GET /mrd/registers/vital/export`

---

## 11. Phase J: Store, Procurement & Inventory Management

### 1. Item Master Catalog (`items`)
Consumables, surgical supplies, reagents, and equipment spares:
```http
POST /api/v1/hospital/store/items
{
  "code": "CNS-GLV-75",
  "name": "Surgical Latex Gloves Size 7.5 (Sterile)",
  "category": "consumables",
  "itemType": "store",
  "unit": "pair",
  "pack": { "unit": "box", "factor": 50 },
  "hsnCode": "40151100",
  "gstPercent": 12,
  "reorderLevel": 200,
  "minStock": 100,
  "maxStock": 2000,
  "trackBatch": true,
  "trackExpiry": true
}
```

### 2. Procurement Workflow: Requisition $\rightarrow$ PO $\rightarrow$ GRN

```mermaid
sequenceDiagram
    participant Ward as Ward Nurse / Incharge
    participant Store as Store Incharge
    participant Admin as Approver / Admin
    participant Vendor as Medical Supplier

    Ward->>Store: 1. POST /store/requisitions (REQ-001)
    Store->>Admin: 2. POST /store/purchase-orders (PO-001)
    Admin->>Store: 3. POST /approvals/:id/decide (Approved)
    Store->>Vendor: 4. GET /store/purchase-orders/:id/pdf (Emailed)
    Vendor-->>Store: 5. Physical Delivery with Invoice
    Store->>Store: 6. POST /store/grn (Stock Movements + Batches Auto-Created)
```

1. **Creating Purchase Order:**
   ```http
   POST /api/v1/hospital/store/purchase-orders
   {
     "supplierId": "<supplier_party_uuid>",
     "storeLocationId": "<central_store_uuid>",
     "paymentTerms": "30 days net",
     "items": [
       {
         "itemId": "<item_uuid>",
         "quantity": 100,
         "unitPrice": 1200.00,
         "gstPercent": 12
       }
     ]
   }
   ```
   *Computes subtotal ₹1,20,000, GST ₹14,400, Total ₹1,34,400. Automatically generates `PO-XXXXX`.*

2. **Goods Received Note (GRN):**
   ```http
   POST /api/v1/hospital/store/grn
   {
     "purchaseOrderId": "<po_uuid>",
     "supplierInvoiceNo": "INV-MED-8812",
     "supplierInvoiceDate": "2026-10-07",
     "receivedLocationId": "<central_store_uuid>",
     "items": [
       {
         "itemId": "<item_uuid>",
         "batchNo": "GLV-B26-09",
         "expiryDate": "2028-09-30",
         "receivedQty": 100,
         "freeQty": 5,
         "unitPrice": 1200.00,
         "taxAmount": 144.00
       }
     ]
   }
   ```
   *System Action:* Automatically posts an immutable positive entry in `stock_movements` (+105 units) and marks PO as `received`.

3. **Issuing Stock to Departments (With Stock Guard):**
   ```http
   POST /api/v1/hospital/store/issues
   {
     "issueType": "department_issue",
     "fromLocationId": "<central_store_uuid>",
     "toLocationId": "<male_surgical_ward_uuid>",
     "items": [
       {
         "itemId": "<item_uuid>",
         "batchNo": "GLV-B26-09",
         "quantity": 20
       }
     ]
   }
   ```
   *Verifies available batch balance in `stock_balances`. If `quantity > available`, aborts with `400 INSUFFICIENT_STOCK`.*

4. **Near-Expiry & Reorder Stock Alerts:**
   * List batches expiring within $N$ days: `GET /store/near-expiry?days=90`
   * List items at or below reorder level: `GET /store/reorder-alerts`
   * Inventory Valuation: `GET /store/valuation`

---

## 12. Phase K: Executive Dashboard & Analytics Reports

### 1. Executive Dashboard Aggregations
A single low-latency call providing an executive snapshot of hospital operations:
```http
GET /api/v1/hospital/dashboard
```
**Sample Payload:**
```json
{
  "success": true,
  "data": {
    "bedOccupancy": {
      "totalBeds": 120,
      "available": 45,
      "occupied": 65,
      "cleaning": 8,
      "blocked": 2,
      "occupancyPercent": 54
    },
    "cleaningBacklog": {
      "bedsWaiting": 8,
      "details": [
        { "bedCode": "BED-201-A", "ward": "Male Surgical Ward", "elapsedMinutes": 42 }
      ]
    },
    "pendingApprovals": {
      "total": 5,
      "byType": { "po_approval": 3, "discount": 2 }
    },
    "overdueTasks": 4,
    "packageUsage": {
      "users": { "used": 42, "limit": 100 },
      "beds": { "used": 120, "limit": 150 },
      "branches": { "used": 1, "limit": 2 }
    },
    "telemetry": {
      "dailyOpd": { "notConnected": true },
      "dailyRevenueInr": { "notConnected": true }
    }
  }
}
```

### 2. 11 Comprehensive Report Categories
Available at `GET /api/v1/hospital/reports/:category`:

| Category | Data Provided |
|---|---|
| `hospital` | Bed occupancy by ward, census history, turn-around times. |
| `financial` | Revenue by department, outstanding balances, discount write-offs. |
| `doctors` | Doctor OPD load, admissions generated, surgery counts, target achievement %. |
| `clinical_quality` | Infection control scores, audit results, hygiene benchmarks. |
| `pharmacy` | Drug dispense volume, H1/X register compliance summary. |
| `lab_radiology` | Diagnostic test volume, turnaround time distribution. |
| `inspections` | Regulatory compliance scores, open CAPA task count. |
| `store` | Inventory valuation in INR, consumption by ward, near-expiry count. |
| `hr` | Active headcount by role, upcoming staff departures (next 30 days). |
| `marketing` | Coupon usage, referral patient volume, doctor commissions. |
| `package_usage` | Subscription quota limits vs active utilization. |

* **Export to Excel:** `GET /api/v1/hospital/reports/:category/export`
* **Print PDF:** `GET /api/v1/hospital/reports/:category/print`

---

## 13. Phase L: Audit Trails, Subscription & Platform Support

### 1. Tenant Audit Trail Viewer
Every administrative, financial, and clinical action generates an immutable row in `audit_logs`:
```http
GET /api/v1/hospital/audit?action=UPDATE&userId=<user_uuid>&page=1&limit=50
```
* **Export to Excel:** `GET /api/v1/hospital/audit/export`

### 2. Package Entitlements & Upgrade Requests
Hospital Admin can inspect package consumption and request plan upgrades:
```http
GET /api/v1/hospital/subscription/package
```
To request an upgrade:
```http
POST /api/v1/hospital/subscription/upgrade-request
{
  "requestedPlanId": "<enterprise_plan_uuid>",
  "extraBeds": 50,
  "extraUsers": 25,
  "notes": "Commissioning new Oncology Wing next month."
}
```

### 3. Invoices & Billing Receipts
```http
GET /api/v1/hospital/subscription/invoices
GET /api/v1/hospital/subscription/invoices/<invoice_uuid>/pdf
```

### 4. Technical Support Tickets
Admins can raise support tickets directly to Super Admin / Platform Engineers:
```http
POST /api/v1/hospital/support/tickets
{
  "subject": "Need guidance configuring HL7 Lab Interface",
  "description": "Connecting our Sysmex Hematology Analyzer over TCP/IP.",
  "category": "technical",
  "priority": "high"
}
```
*Calculates automated SLA target (`critical`: 4 hrs, `high`: 8 hrs, `medium`: 24 hrs).*

---

## 14. Phase M: Automated Background Scheduled Jobs

The system runs 7 background jobs (configured in `src/jobs/hospital/` using `node-cron` with timezone `Asia/Kolkata`):

```mermaid
flowchart TD
    J1["hospital-sla-housekeeping<br/>(Every 15 min)"] --> D1["Reminds approvers of tickets > 2h<br/>Flags cleaning beds exceeding turnaround SLA"]
    J2["hospital-statutory-expiries<br/>(Daily 06:00)"] --> D2["Checks licenses & doctor registration expiries<br/>Sends alerts 60/30/7 days prior"]
    J3["hospital-reorder-expiry-stock<br/>(Daily 07:00)"] --> D3["Scans stock balances for reorder levels<br/>Flags batches expiring within 30 days"]
    J4["hospital-daily-census-revenue<br/>(Daily 23:55)"] --> D4["Takes midnight bed census snapshot<br/>Stores 30-day historical trend"]
    J5["hospital-daily-bed-charges<br/>(Daily 00:00)"] --> D5["Evaluates midnight retention for IPD beds<br/>Posts daily room rent telemetry"]
    J6["hospital-doctor-target-rollover<br/>(Monthly 1st 00:01)"] --> D6["Archives previous month achievement<br/>Rolls over doctor targets"]
    J7["hospital-hr-exit-deactivation<br/>(Daily 00:30)"] --> D7["Detects staff reaching exit_date<br/>Deactivates accounts & revokes sessions"]
```

---

## 15. Summary of Standard Endpoints

| Area | Method | Endpoint | Description |
|---|---|---|---|
| **Auth** | POST | `/auth/login` | Staff authentication with JWT & refresh cookie |
| | POST | `/auth/refresh` | Rotate JWT access token |
| | PATCH | `/auth/change-password` | Change password / forced reset |
| | GET | `/auth/me` | Fetch active user profile and permissions |
| **Setup** | GET/PATCH | `/setup/wizard` | Wizard progress & completion |
| | GET/POST | `/setup/locations` | 10-level location hierarchy CRUD |
| | GET/POST | `/setup/departments` | Department CRUD |
| **Users** | GET/POST | `/users` | Staff management and profiles |
| | GET/POST | `/users/roles` | Hospital custom roles and permissions |
| **Access** | POST | `/access/users/:id/extra-access` | Granular permission overrides |
| **Pricing** | GET/POST | `/pricing/items` | Service items and tariffs |
| | GET/POST | `/pricing/rate-cards` | Multi-tier rate cards |
| | GET/POST | `/pricing/doctor-shares` | Doctor revenue share rules |
| **Targets** | GET/POST | `/targets/bulk` | Monthly doctor performance targets |
| **Approvals**| GET/POST | `/approvals` | Approval requests and routing |
| | POST | `/approvals/:id/decide` | Approve / reject document |
| **Coupons** | GET/POST | `/coupons` | Discounts and referral tracking |
| **Quality** | GET/POST | `/inspections/records` | Audits, checklists, and CAPA tasks |
| | GET/POST | `/inspections/licences` | Statutory license registry |
| **Beds** | GET/POST | `/housekeeping/bed-released` | Discharge trigger & cleaning tasks |
| | POST | `/housekeeping/tasks/:id/verify`| Inspect cleaning & release bed |
| **MRD** | GET/POST | `/mrd/entries` | Discharged file index and deficiency |
| | POST | `/mrd/entries/:id/open` | Legal / audit unlock for MLC & VIP |
| **Store** | GET/POST | `/store/items` | Item catalog and pack units |
| | GET/POST | `/store/purchase-orders` | PO management with GST and PDF |
| | POST | `/store/grn` | Goods Receipt with auto movements |
| | POST | `/store/issues` | Stock issue with balance verification |
| **Reports** | GET | `/reports/:category` | 11 reporting categories |
| | GET | `/reports/:category/export` | Excel export (`exceljs`) |
| | GET | `/reports/:category/print` | Printable PDF (`pdfkit`) |
| **Dashboard**| GET | `/dashboard` | Operational bed, task & approval metrics |
| **Audit** | GET | `/audit` | Read-only tenant audit viewer |
| | GET | `/audit/export` | Export audit trail to Excel |
| **Sub/Supp**| GET | `/subscription/package` | Entitlements and utilization |
| | GET/POST | `/support/tickets` | Support tickets with SLA calculation |
