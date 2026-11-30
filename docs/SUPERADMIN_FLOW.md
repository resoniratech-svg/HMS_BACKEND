# Super Admin Flow — 13-Role Hospital Model & Version 2 (V2) Package Entitlements

How the Super Admin sets up the platform, configures packages (plans), onboards hospitals, and operates them under the 13-role hospital model and V2 package entitlement architecture.

Paths are relative to `/api/v1/superadmin`; every call requires `Authorization: Bearer <access token>`. Errors follow the standard format:
```json
{
  "success": false,
  "code": "ERROR_CODE",
  "message": "Human readable description",
  "details": {}
}
```
Complete schema definitions are documented in [openapi.yaml](openapi.yaml) (Swagger UI at `/api/docs`).

---

## 1. Architecture Overview (13 Roles + V2 Model)

The Super Admin does **not** create hospital staff. It creates the hospital tenant and its initial Hospital Admin, and provisions what every hospital starts with:
1. **Package (Plan)**: Modules, total users, optional user caps per role, beds, branches, access features (`web_portal`, `doctor_app`, `patient_app`, `live_tracking`, `api_access`), storage, and SMS credits.
2. **Role Templates (57 total)**: 12 hospital roles with 45 sub-roles (+ 3 platform roles: `super_admin`, `support_engineer`, `platform_finance`).
3. **Module Catalogue (25 modules)**: Includes new `inspections` and `live_tracking` (`live_tracking` depends on `marketing`).
4. **Global Masters**: Standard diagnostic, clinical, and administrative lookup items.
5. **System Templates**: every print, notification and in-app code in section 7 of the brief (V2 codes included). Earlier `PRINT_*`, `NOTIF_*` and `ALERT_*` copies are kept for older clients, so the template list shows more rows than section 7 names.
6. **Factory Defaults (`hospital_defaults`)**: Pre-configured operational settings cloned into each hospital's `config`.

The Hospital Admin creates hospital staff and assigns modules to roles within package limits. The Super Admin backend strictly enforces package limits, role caps, modules, and access features.

---

## 2. Applying the Upgrade & Seed

```bash
# 1. Run database migrations (zero new tables created)
npm run db:migrate

# 2. Seed catalogue, masters, role templates, and system templates
npm run db:seed
```

### Invariants Maintained:
- **Zero new tables**: All changes run on the existing 11 tables (`users`, `refresh_tokens`, `plans`, `hospitals`, `invoices`, `master_items`, `templates`, `support_tickets`, `data_imports`, `platform_settings`, `audit_logs`).
- **Backward compatibility**: Existing hospitals, invoices, and plans are safely backfilled with default values.
- **Audit trail**: Every seed mutation and platform action is recorded in `audit_logs`.

---

## 3. Platform Setup & Configuration

### A. SMTP Verification
Run `POST /settings/smtp/test` before creating hospitals or users. Creating hospitals is blocked with `422 SMTP_NOT_CONFIGURED` until SMTP is tested and working.

### B. Global Masters
Supports 13 master types: `diagnosis`, `drug`, `lab_test`, `radiology`, `speciality`, `department`, `procedure`, `dosage_form`, `frequency`, `bed_type`, and the 3 new V2 types:
- **`inspection_checklist`**: Standard NABH, fire safety, pollution control, drug inspector checklists with passing scores.
- **`expenditure_category`**: Petty cash expense categories (`STATIONERY`, `COURIER`, `MINOR_REPAIR`, etc.) with approval thresholds.
- **`drug_schedule`**: Regulatory schedules (`H`, `H1`, `X`, `G`, `S`, `OTC`) with prescription and statutory register requirements.

```http
POST /masters/inspection_checklist
{
  "code": "NABH_HOSP_2026",
  "name": "NABH Hospital Compliance Checklist",
  "data": {
    "authority": "nabh",
    "area": "Whole Hospital",
    "pass_score": 80,
    "items": [
      { "question": "Emergency crash cart checked daily?", "expected": "Yes", "weight": 5 }
    ]
  }
}
```

Operational lookups are available via `GET /lookups`:
- `payment_modes`: `cash`, `card`, `upi`, `cheque`, `bank_transfer`, `split`
- `bill_types`: `opd`, `ipd`, `lab`, `radiology`, `pharmacy`, `otc`
- `cash_ledger_entry_types`: `opening`, `collection`, `refund`, `expenditure`, `handover`, `bank_deposit`, `closing`
- `inspection_types`: `external`, `internal`
- `pharmacy_stores`: `main`, `opd_counter`, `ward_store`

### C. System Templates
- **Print Templates**: Plain paper and pre-printed letterhead modes. Includes 14 V2 templates: `LAB_BILL`, `RADIOLOGY_BILL`, `PHARMACY_BILL`, `OTC_BILL`, `REFUND_RECEIPT`, `COUNTER_CASH_LEDGER`, `MAIN_CASH_LEDGER`, `EXPENDITURE_VOUCHER`, `BANK_DEPOSIT_SLIP`, `RECEPTIONIST_BILLING_REPORT`, `INSPECTION_REPORT`, `STOCK_ENTRY_GRN`, `SCHEDULE_H1_X_REGISTER`, `FIELD_VISIT_REPORT`.
- **Notification Templates**: Email, SMS, WhatsApp. Includes 4 V2 notifications: `LIVE_TRACKING_CONSENT`, `INSPECTION_DUE`, `LICENCE_EXPIRY_REMINDER`, and `HOSPITAL_NEAR_LIMIT`.
- **In-App Alert Templates**: Real-time staff notifications for counter cash handover, stock expiry, role cap breaches, and tracking alerts.

### D. Hospital Defaults (`hospital_defaults`)
Configured in platform settings and cloned to `hospitals.config` on creation:
- `counter_billing`: Receptionist billing heads, refund approval thresholds, split payments.
- `cash_ledger`: Opening counter floats, shift closing reconciliation, allowed cash difference.
- `pharmacy`: Expiry alerts (90, 60, 30 days), blocking of expired stock sales, statutory registers for H1 and X.
- `inspections`: Audit reminders (30, 7, 1 days), overdue action alerts to Hospital Admin.
- `live_tracking`: Tracking strictly during shift hours, consent mandatory, 2-minute sync interval.

---

## 4. Packages (Plans) Management

Packages define tenant modules, user capacities, role caps, and access features:

```http
POST /plans
{
  "name": "Super Multi-Speciality Package",
  "code": "SMS_2026",
  "priceMonthly": 12999,
  "priceYearly": 129990,
  "trialDays": 14,
  "modules": [
    "registration", "opd", "ipd", "nursing", "housekeeping", "billing",
    "reports", "pharmacy", "lab", "radiology", "inspections", "marketing", "live_tracking"
  ],
  "maxUsers": 150,
  "roleUserCaps": { "doctor": 40, "nurse": 60 },
  "accessFeatures": ["web_portal", "doctor_app", "patient_app", "live_tracking"],
  "unlimitedUsers": false,
  "maxBeds": 100,
  "maxBranches": 2,
  "storageGb": 100,
  "smsCredits": 5000
}
```

`PATCH /plans/{id}` may send any subset of fields. Fields not sent keep their stored values (role caps and access features are not reset), and the package rules are checked on the plan as it will be after the change. For example, sending only `"accessFeatures": ["live_tracking"]` to a plan without the `live_tracking` module returns 400.

### Pre-configured Sample Packages:
1. **Clinic (`CLINIC` / `BASIC`)**: Core + lab, pharmacy, coupons; 15 users (`{ doctor: 5, receptionist: 3 }`); features: `['web_portal']`.
2. **Hospital (`HOSPITAL` / `STANDARD`)**: Clinic + ipd, nursing, emergency, radiology, insurance, aarogyasri, hr; 100 users (`{ doctor: 30, nurse: 40 }`); features: `['web_portal', 'doctor_app', 'patient_app']`.
3. **Premium (`PREMIUM`)**: Full hospital suite + icu_nicu, ot, mod, it, inspections, marketing, live_tracking; unlimited users (`unlimitedUsers: true`, `roleUserCaps: {}`); features: all 5 access features.

---

## 5. Hospital Onboarding & Lifecycle

### Step 1: Type Suggestions & Package Preview
```http
GET /hospitals/type-defaults?hospitalType=multi_speciality
```
Returns recommended plan, modules, role caps, access features, and starting configuration.

### Step 2: Create Hospital & Provision First Admin
```http
POST /hospitals
{
  "name": "Apollo City Hospital",
  "legalName": "Apollo City Health Services Pvt Ltd",
  "hospitalType": "multi_speciality",
  "email": "contact@apollocity.example",
  "phone": "9876543210",
  "addressLine1": "Plot 10, Medical Hub",
  "city": "Hyderabad",
  "state": "Telangana",
  "pincode": "500081",
  "subdomain": "apollocity",
  "planId": "<plan-uuid>",
  "billingCycle": "monthly",
  "adminName": "Dr. Ramesh Babu",
  "adminEmail": "admin@apollocity.example",
  "adminMobile": "9876543211"
}
```
Creates hospital record, clones `hospital_defaults` into `hospitals.config`, copies plan limits and role caps into `hospitals.limits`, creates first Hospital Admin, and sends welcome email with temporary password.

---

## 6. Package Entitlements Engine (Tenant Integration)

The Super Admin backend exposes real-time endpoints for the hospital portal:

### A. Get Active Package Entitlements
```http
GET /hospitals/{id}/entitlements
```
**Response:**
```json
{
  "success": true,
  "data": {
    "hospitalId": "3f0c…",
    "hospitalCode": "HSP0001",
    "enabledModules": ["registration", "opd", "billing", "reports", "pharmacy", "nursing", "inspections"],
    "limits": {
      "maxUsers": 100,
      "maxBeds": 100,
      "maxBranches": 2,
      "storageGb": 100,
      "smsCredits": 10000,
      "roleUserCaps": { "doctor": 30, "nurse": 40 },
      "accessFeatures": ["web_portal", "doctor_app", "patient_app"],
      "unlimitedUsers": false
    },
    "roleUserCaps": { "doctor": 30, "nurse": 40 },
    "accessFeatures": ["web_portal", "doctor_app", "patient_app"],
    "unlimitedUsers": false,
    "currentUsage": {
      "totalUsers": 25,
      "maxUsers": 100,
      "usersByRole": { "hospital_admin": 1, "doctor": 10, "nurse": 14 },
      "totalBeds": 45,
      "maxBeds": 100,
      "nearLimit": []
    }
  }
}
```

### B. Real-Time Entitlement Validation
Used by the hospital portal before staff creation, module assignments, or feature toggling:

```http
POST /hospitals/{id}/entitlements/check
{
  "action": "create_user",
  "role": "doctor"
}
```

**Allowed Response:**
```json
{
  "success": true,
  "data": {
    "allowed": true,
    "currentUsage": 25,
    "limit": 100
  }
}
```

**Refused Response (Role Cap Breached):**
```json
{
  "success": true,
  "data": {
    "allowed": false,
    "reason": "ROLE_CAP_EXCEEDED",
    "message": "User cap reached for role doctor",
    "currentUsage": 30,
    "limit": 30
  }
}
```

**Other actions:**

| `action` | Body | Refusal reasons |
|---|---|---|
| `create_user` | `role` (optional for old clients) | `ROLE_NOT_AVAILABLE` (the role's modules are not enabled), `TOTAL_USER_LIMIT_EXCEEDED`, `ROLE_CAP_EXCEEDED` |
| `assign_module` | `module` (required), `role` | `MODULE_READ_ONLY` (removed by a downgrade), `MODULE_NOT_IN_PACKAGE`, `ROLE_NOT_AVAILABLE` |
| `enable_feature` | `feature` (required) | `FEATURE_NOT_IN_PACKAGE` |
| `grant_user_access` | `permissions` `{ moduleKey: [actions] }` (required), `userId`, `role`, `councilRegistrationNumber` | `MODULE_READ_ONLY` (write actions on a downgraded module; view/export/print allowed), `MODULE_NOT_IN_PACKAGE`, `COUNCIL_REGISTRATION_REQUIRED` |

Custom role codes (not one of the 12 hospital roles) are not checked against modules; the hospital side owns them.

```http
POST /hospitals/{id}/entitlements/check
{
  "action": "grant_user_access",
  "userId": "staff-uuid",
  "permissions": { "nursing": ["view", "create"] }
}
```
```json
{
  "success": true,
  "data": {
    "allowed": false,
    "reason": "COUNCIL_REGISTRATION_REQUIRED",
    "message": "Clinical writing permissions (create, edit, approve on OPD, IPD, Nursing, ICU/NICU, OT, Emergency) require a verified statutory council registration number"
  }
}
```

### Invariants Enforced:
- Every refusal is audited in `audit_logs` with action `ENTITLEMENT_REFUSED`.
- When an allowed `create_user` takes total users, or the role's cap, to 90 percent or more, `HOSPITAL_NEAR_LIMIT` is emailed to every active Super Admin. It goes out at most once a day per hospital and limit (`limit_type` is `users` or `role_cap:<role>`); each send writes a `hospital.near_limit_notified` audit row.
- Limits come from `hospitals.limits` (per-hospital overrides) and fall back to the plan. The staff import uses the same figures, and counts active users plus staff from earlier completed imports.
- Clinical writing as **extra** per-user access needs a council registration number (rule 15). Role templates carry `requiresCouncilRegistration` (doctor, nurse and pharmacist roles, pathologist, radiologist). Front-desk write actions on `ipd` and `emergency` (admissions, bed moves, emergency registration) are administrative and are not treated as clinical writing.
- Module assignments outside package are rejected with `MODULE_NOT_IN_PACKAGE`.
- Feature toggles outside package are rejected with `FEATURE_NOT_IN_PACKAGE`.

---

## 7. Plan Upgrades & Downgrades

```http
PATCH /hospitals/{id}/plan
{
  "planId": "<new-plan-uuid>",
  "billingCycle": "yearly"
}
```

### Operational Rules:
- **Changing the plan** applies the new plan's modules, limits, role caps and access features at once; `overrides` in the same call are applied on top. The audit row (`hospital.plan_change`) records `direction`: `upgrade`, `downgrade`, `mixed` or `unchanged`.
- **Saving the same plan** ("Plan & limits" tab) changes only the override fields sent; earlier overrides are kept.
- **Overrides are validated like a plan**: known role codes and access features, role caps within max users unless `unlimitedUsers`, and `live_tracking` only with the `live_tracking` module. `web_portal` is always added.
- **Downgrades**:
  - Existing users and historical data remain intact (no data deletion).
  - New user creation is refused by `POST /entitlements/check` until headcount falls within the new limits.
  - Modules removed by the change are stored in `hospitals.limits.read_only_modules` and returned as `readOnlyModules` on `GET /hospitals/{id}/entitlements` and the Usage tab. Their data stays readable; assigning them or granting write actions is refused with `MODULE_READ_ONLY`. A later upgrade, or switching the module back on in the Modules tab, makes it writable again.
- **Modules tab**: `live_tracking` cannot be switched off while the hospital's `live_tracking` access feature is on.

```http
PATCH /hospitals/{id}/plan
{
  "planId": "<same-plan-uuid>",
  "billingCycle": "monthly",
  "overrides": { "maxUsers": 120, "roleUserCaps": { "doctor": 35, "nurse": 40 }, "accessFeatures": ["doctor_app", "patient_app"] }
}
```

---

## 8. Data Import Specifications

Templates available via `GET /imports/template/:type`.

1. **`drug_stock` (20 Columns)**:
   - `generic_composition`, `brand`, `manufacturer`, `dosage_form`, `pack`, `batch`, `manufacturing_date`, `expiry_date` (**required**), `quantity`, `free_quantity`, `purchase_rate`, `mrp`, `selling_rate`, `hsn`, `gst_percent`, `schedule` (**optional**: `H`, `H1`, `X`, `G`, `S`, `OTC`, `none`), `supplier`, `invoice_no`, `rack`, `store` (`main`, `opd_counter`, `ward_store`).
   - Rejection Rule: Expired stock (`expiry_date < today`) is rejected with `EXPIRED_STOCK_REJECTED`.
   - Legacy header aliases supported (`drug_code`, `drug_name`, `batch_no`, `purchase_price`).

2. **`inspections_history` (8 Columns)**:
   - `authority`, `date`, `area`, `score` (0–100), `result`, `findings`, `licence_certificate_no`, `licence_certificate_expiry`.
   - Authority + date + area must be unique.

3. **`staff`**:
   - Total imported valid staff + existing active users validated against plan's `maxUsers` (`STAFF_USER_LIMIT_EXCEEDED`).
   - Role headcounts validated against `roleUserCaps` (`ROLE_CAP_EXCEEDED`).
   - Council registration number & expiry required for clinical roles (`doctor`, `nurse`, `pharmacist`).

---

## 9. Dashboard Analytics (Zero PHI Guarantee)

```http
GET /dashboard
```
Returns high-level business and operational intelligence:
- **`cards.hospitalsAtRoleCap`**: Number of tenants currently constrained by any role user cap.
- **`charts.moduleAdoption`**: Adoption statistics across all 25 modules, including `inspections` and `live_tracking`.
- **`charts.accessFeatureAdoption`**: Distribution of tenants utilizing `web_portal`, `doctor_app`, `patient_app`, `live_tracking`, and `api_access`.
- **`lists.nearCapacity`**: Actionable list of tenants at $\ge 90\%$ capacity with role cap details and `suggestUpgrade: true`.
- **Zero PHI Guarantee**: Absolutely zero patient identifiable information (PHI), clinical notes, or patient names are stored or computed in Super Admin dashboard queries.

---

## 10. Support Module & Context

### 5 New V2 Ticket Categories:
- `billing_cash_ledger`
- `pharmacy_stock`
- `inspections`
- `live_tracking`
- `package_limits`

### Enriched Ticket Detail:
```http
GET /support/tickets/{id}
```
Returns ticket details along with full tenant package context under `hospitalContext`:
- `enabledModules`: Hospital's active modules.
- `limits`: Limits configuration.
- `roleUserCaps`: Hospital's per-role staff caps.
- `accessFeatures`: Hospital's enabled access features.
- `unlockedRoles`: System roles currently unlocked by enabled modules.
