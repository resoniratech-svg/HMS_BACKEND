# Change Plan: 13-Role Hospital Model & V2 Packages Upgrade

> **Document Version:** 2.0.0  
> **Status:** Pending Super Admin Engineering Review (Phase 0 Complete — No Code Changes)  
> **Target Release:** HMS Super Admin Backend v2.0  
> **Architectural Constraint:** Strict 11-table database rule (zero new tables; only backwards-compatible migrations, columns, CHECK values, JSON attributes, seed data, and indexes).

---

## Executive Summary & V2 Architecture

The HMS Super Admin Portal backend manages multi-tenant hospitals and their platform lifecycles. Following the initial transition to a 13-role operational architecture, this **Version 2 (V2)** specification elevates the platform to support comprehensive **Package Entitlements, Counter-Level Billing, Main Cash Ledgers, In-House & OTC Pharmacy with Drug Schedules, Inspections, and Marketing Live Tracking**.

### Core Tenets of V2:
1. **Packages (Plans) Enforce Entitlements:** Packages govern enabled modules, total staff users, optional per-role user caps, beds, branches, access features (`web_portal`, `doctor_app`, `patient_app`, `live_tracking`, `api_access`), storage, and SMS credits.
2. **Hospital Admin Autonomy Within Package Boundaries:** Hospital Admins can assign any module in their package to any role, create custom roles, grant per-user extra module access, and onboard staff up to the package limits. The Super Admin backend strictly enforces these boundaries and refuses unauthorized allocations.
3. **Clinical Governance:** Clinical charting, orders, and nursing charts remain strictly guarded; clinical writing permissions can only be granted to staff possessing an active statutory council registration number.
4. **Counter Cash Ledgers & Central Cash Controls:** Receptionists own counter billing across all service streams (OPD, IPD, Lab, Radiology) and maintain counter cash shift ledgers. Accounts maintains the main cash ledger, verifies receptionist bills, and manages bank deposits and third-party claims.
5. **Inspections & Governance Module:** Hospital Admins track internal and statutory audits, compliance scores, action item remediation, and institutional licence/certificate expiries.
6. **Field Marketing Live Tracking:** Real-time, consent-based duty tracking of marketing executives with geo-tagged check-ins and route histories.

---

## Section 0: Strict Database Rule & Migration Strategy

### What Exists Today
* Database schema currently contains 11 primary tables: `users`, `refresh_tokens`, `plans`, `hospitals`, `invoices`, `master_items`, `templates`, `support_tickets`, `data_imports`, `platform_settings`, `audit_logs` (along with `password_reset_requests`).
* Table `hospitals` contains columns `limits` (JSONB) and `config` (JSONB).
* Table `plans` currently has columns: `id`, `name`, `code`, `description`, `price_monthly`, `price_yearly`, `trial_days`, `modules`, `max_users`, `max_beds`, `max_branches`, `storage_gb`, `sms_credits`, `status`, `created_by`, `updated_by`, `created_at`, `updated_at`.
* Check constraints exist on `master_items.master_type`, `templates.type`, `support_tickets.category`, and `data_imports.import_type`.

### What Must Change
* [V2] **Strict Zero New Table Rule:** Absolutely NO new tables will be created in the database. All state is stored in existing tables via new columns, expanded CHECK constraints, JSON attributes, and rows.
* [V2] **New Columns on `plans` Table:**
  - `role_user_caps` (`JSONB NOT NULL DEFAULT '{}'`) — stores optional staff headcount caps per hospital role code.
  - `access_features` (`JSONB NOT NULL DEFAULT '["web_portal"]'`) — list of enabled software access interfaces (`web_portal`, `doctor_app`, `patient_app`, `live_tracking`, `api_access`).
  - `unlimited_users` (`BOOLEAN NOT NULL DEFAULT false`) — flag indicating whether the plan imposes no upper bound on users.
* [V2] **Expanded JSON Schema on `hospitals.limits`:**
  - `role_user_caps`: Copied from plan upon hospital creation, allowing per-hospital overrides in the Super Admin "Plan & limits" view.
  - `access_features`: Copied from plan upon hospital creation, allowing per-hospital overrides in the Super Admin "Plan & limits" view.
* [V2] **CHECK Constraint Expansions:**
  - `master_items.master_type`: Add `'inspection_checklist'`, `'expenditure_category'`, `'drug_schedule'`.
  - `support_tickets.category`: Add `'billing_cash_ledger'`, `'pharmacy_stock'`, `'inspections'`, `'live_tracking'`, `'package_limits'`.
  - `data_imports.import_type`: Add `'inspections_history'`.
* [V2] **Data Migration for Existing Rows:**
  - Existing `plans` receive `role_user_caps = '{}'`, `access_features = '["web_portal"]'`, `unlimited_users = false`.
  - Existing `hospitals` have their `limits` JSON updated to include `role_user_caps: {}` and `access_features: ["web_portal"]`.
  - Existing plans/hospitals with `ipd` already have `nursing` and `housekeeping` ensured.

### Which Files
* `prisma/schema.prisma`
* `prisma/migrations/20261006000000_v2_package_entitlements/migration.sql` (new migration)
* `src/db/prisma.ts`
* `prisma/seed.ts`

### Which Migrations
* New Migration: `20261006000000_v2_package_entitlements`
  - `ALTER TABLE plans ADD COLUMN IF NOT EXISTS role_user_caps JSONB NOT NULL DEFAULT '{}';`
  - `ALTER TABLE plans ADD COLUMN IF NOT EXISTS access_features JSONB NOT NULL DEFAULT '["web_portal"]';`
  - `ALTER TABLE plans ADD COLUMN IF NOT EXISTS unlimited_users BOOLEAN NOT NULL DEFAULT false;`
  - Update CHECK constraint on `master_items_master_type_check` to include `inspection_checklist`, `expenditure_category`, `drug_schedule`.
  - Update CHECK constraint on `support_tickets_category_check` to include `billing_cash_ledger`, `pharmacy_stock`, `inspections`, `live_tracking`, `package_limits`.
  - Update CHECK constraint on `data_imports_import_type_check` to include `inspections_history`.
  - Data backfill SQL to safely normalize `hospitals.limits` for existing rows.

### Which Endpoints Change
* None directly in Section 0; foundational for subsequent endpoints.

### Risk to Existing Data & Mitigations
* **Risk:** Schema migration locking tables or invalidating existing rows with NULL values.
* **Mitigation:** Use `ADD COLUMN IF NOT EXISTS` with explicit column defaults (`DEFAULT '{}'`, `DEFAULT '["web_portal"]'`, `DEFAULT false`). Use `DROP CONSTRAINT IF EXISTS` before adding constraints. Run backfill within transaction.

---

## Section 1: What Changed in the Hospital Model

### What Exists Today
* Baseline 10-role model was expanded into the 13-role model (Super Admin + 12 hospital roles: Hospital Admin, Receptionist, Doctor, Nurse, Lab Technician, Radiology, Pharmacist, Accounts, HR, IT, Manager on Duty, Marketing).
* Super Admin backend ships default templates and seeds; staff are created by Hospital Admin on the tenant side.

### What Must Change
* [V2] **Package-Governed Tenant Staffing:** The package strictly sets modules, total staff users, per-role user caps, and access features.
* [V2] **Hospital Admin Role Flexibility:** Hospital Admin can map any package module to any role, define custom tenant roles, and give individual users extra module permissions within package boundaries.
* [V2] **Super Admin Package Enforcement:** Super Admin backend enforces all package boundaries via entitlement verification APIs and blocks out-of-package assignments.
* [V2] **Receptionist Full Billing Ownership:** Receptionist executes all billing across OPD, IPD, lab, radiology, and maintains the shift counter cash ledger.
* [V2] **Accounts Verification & Central Treasury:** Accounts verifies every receptionist bill (mark verified / flag back), maintains the main cash ledger, and manages bank deposits and claims.
* [V2] **In-House & OTC Pharmacy:** Pharmacy operates internal ward dispensing and OTC counter sales with schedule-aware inventory controls (H, H1, X, G, S, OTC).
* [V2] **Hospital Admin Inspections:** Hospital Admin manages regulatory and internal inspections, findings, corrective action plans, and licence expiries.
* [V2] **Marketing Live Field Tracking:** Consent-based duty-hours live tracking of marketing field executives, geo-tagged check-ins, and route histories.

### Which Files
* `src/config/constants.ts`
* `src/config/roleTemplates.ts`
* `docs/SUPERADMIN_FLOW.md`

### Which Migrations
* None (conceptual model).

### Which Endpoints Change
* Reflected across `/role-templates`, `/hospitals/:id/entitlements`, and `/lookups`.

### Risk to Existing Data & Mitigations
* **Risk:** Mismatch between Super Admin role definitions and tenant-side expectations.
* **Mitigation:** Provide explicit backward-compatible defaults in all role templates.

---

## Section 2: The 13 Roles and Sub-Roles (Role Templates to Ship)

### What Exists Today
* Role templates stored in `templates` table (`type = 'role'`, `is_system = true`).
* 12 hospital parent roles and 35+ sub-roles seeded.
* Role template endpoints: `GET /role-templates` (tree) and `GET /role-templates/:roleCode`.
* Doctor templates have nursing actions removed; Hospital Admin templates have MOD and IT actions removed.

### What Must Change
* [V2] **Receptionist Role Templates Updated:**
  - `receptionist` and child sub-roles (`registration_clerk`, `call_centre_agent`, `admission_desk`) default permissions updated to include full patient billing (`billing`: `['view', 'create', 'edit', 'print']`) across OPD, IPD, lab, radiology, and counter cash ledger tracking.
* [V2] **Accounts Role Templates Updated:**
  - `accounts` and child sub-roles (`cashier`, `billing_executive`, `insurance_desk`, `aarogyasri_desk`, `finance_manager`) default permissions updated to own `receptionist-billing` verification (`['view', 'edit', 'approve', 'export']`), main cash ledger, deposits, bank deposits, and insurance/Aarogyasri reconciliation.
* [V2] **Pharmacist Role Templates Updated:**
  - `pharmacist` and `pharmacy_incharge` permissions updated to include in-house pharmacy dispensing, OTC sales, and schedule-aware inventory entry (`pharmacy`: `['view', 'create', 'edit', 'approve', 'export', 'print']`).
* [V2] **Hospital Admin Role Templates Updated:**
  - `hospital_admin` and `branch_admin` updated to include module access governance, custom role management, and the `inspections` module (`['view', 'create', 'edit', 'approve', 'export', 'print']`).
* [V2] **Marketing Role Templates Updated:**
  - `marketing_manager` granted live tracking dashboard map permissions (`live_tracking`: `['view', 'export']`).
  - Field executives (`pro`, `camp_coordinator`, `referral_coordinator`) granted personal duty check-in and tracking upload access (`live_tracking`: `['view', 'create']`).
* [V2] **Statutory Clinical Writing Rule Enforced in Templates:**
  - Templates designate clinical writing actions (`create`/`edit` on `opd`, `ipd`, `nursing`, `ot`, `emergency`) as restricted exclusively to users holding a verified statutory medical council registration number.
* [V2] **Templates as Configurable Defaults:**
  - Clarified in API documentation and templates service that role templates represent shipped baselines; hospitals can override and extend within their active package entitlements.
* [V2] **Database Reseeding / Migration for Role Templates:**
  - Reseed / update `templates` rows with updated V2 permission matrices and record each update in `audit_logs`.

### Which Files
* `src/config/roleTemplates.ts`
* `src/modules/role-templates/role-templates.service.ts`
* `src/modules/role-templates/role-templates.schemas.ts`
* `prisma/seed.ts`
* `src/scripts/seedRoleTemplates.ts`

### Which Migrations
* Reseed script execution and automated migration audit log inserts.

### Which Endpoints Change
* `GET /api/v1/superadmin/role-templates`: Returns updated V2 role tree with new module actions (`inspections`, `live_tracking`, billing updates).
* `GET /api/v1/superadmin/role-templates/:roleCode`: Returns updated role template details.

### Risk to Existing Data & Mitigations
* **Risk:** Overwriting custom modifications made by Super Admins to system templates.
* **Mitigation:** Use targeted updates on `is_system = true` templates only, incrementing the `version` field in the template body JSON so hospital clients detect updates cleanly.

---

## Section 3: Module Catalogue Expansion & Dependency Engine

### What Exists Today
* 23 module keys in `MODULE_CATALOGUE`: `registration`, `opd`, `billing`, `reports`, `ipd`, `nursing`, `emergency`, `icu_nicu`, `ot`, `lab`, `radiology`, `pharmacy`, `insurance`, `aarogyasri`, `coupons`, `hr_payroll`, `marketing`, `store`, `patient_app`, `it_management`, `mod_operations`, `housekeeping`, `medical_records`.
* Metadata: `key`, `name`, `label`, `description`, `isCore`, `dependsOn`, `rolesUnlocked`.
* Core modules: `registration`, `opd`, `billing`, `reports`.

### What Must Change
* [V2] **Add New Module `inspections`:**
  - Key: `'inspections'`
  - Name: `'Inspections'`
  - Label: `'Inspection reports, findings, action items, licence expiries'`
  - Description: `'Inspection checklists, internal/external audit reports, findings, corrective action plans, proof uploads, and licence/certificate expiry tracking'`
  - `isCore`: `false`
  - `dependsOn`: `[]`
  - `rolesUnlocked`: `[]` (Managed by `hospital_admin`)
* [V2] **Add New Module `live_tracking`:**
  - Key: `'live_tracking'`
  - Name: `'Live Tracking'`
  - Label: `'Field executive duty live tracking and route history'`
  - Description: `'Consent-based real-time GPS tracking of field marketing staff on duty, geo-tagged visit check-ins with photo, and route history'`
  - `isCore`: `false`
  - `dependsOn`: `['marketing']`
  - `rolesUnlocked`: `[]` (Used within `marketing` role)
* [V2] **Extend Description of `billing` Module:**
  - Extended to state: includes receptionist billing (OPD, IPD, lab, radiology), counter cash ledgers, and the Accounts main cash ledger.
* [V2] **Extend Description of `pharmacy` Module:**
  - Extended to state: includes in-house ward dispensing, OTC counter sales, and schedule-aware inventory entry.
* [V2] **Define Access Features Catalogue (Separate from Modules):**
  - Define `ACCESS_FEATURES` constant:
    - `'web_portal'` (Web Management Portal — always enabled)
    - `'doctor_app'` (Doctor Mobile App)
    - `'patient_app'` (Patient Mobile App & Portal)
    - `'live_tracking'` (Field Executive Mobile Live Tracking — requires `live_tracking` module)
    - `'api_access'` (External Integrations / Third-Party API Access)
* [V2] **Enforce New Dependency Rule:**
  - `live_tracking` module requires `marketing`.
  - Validate in plan creation and hospital module updates.
* [V2] **Update `GET /api/v1/superadmin/modules` Endpoint:**
  - Return updated catalogue (25 modules) + include `accessFeatures` catalogue in response for UI package builders.

### Which Files
* `src/config/constants.ts`
* `src/utils/moduleDependencies.ts`
* `src/modules/plans/plans.service.ts`
* `src/modules/hospitals/hospitals.service.ts`

### Which Migrations
* None (catalogue is held in code as a constant).

### Which Endpoints Change
* `GET /api/v1/superadmin/modules`: Returns 25 modules including `inspections` and `live_tracking`, plus available `accessFeatures`.

### Risk to Existing Data & Mitigations
* **Risk:** Existing plans failing validation if dependency graph changes.
* **Mitigation:** `live_tracking` only depends on `marketing`; since it is a brand-new module, no existing plans are broken.

---

## Section 4: Plans & Modules (Packages)

### What Exists Today
* Table `plans` holds pricing, trial days, modules array, user/bed/branch limits, storage, and SMS credits.
* Validation ensures core modules cannot be omitted and validates module dependencies.
* Plan list and detail return `rolesIncluded` and `modulesCount`.
* Seeded plans: Clinic, Hospital, Premium.

### What Must Change
* [V2] **Add New Columns to `plans` Table:**
  - `role_user_caps` (`JSONB NOT NULL DEFAULT '{}'`)
  - `access_features` (`JSONB NOT NULL DEFAULT '["web_portal"]'`)
  - `unlimited_users` (`BOOLEAN NOT NULL DEFAULT false`)
* [V2] **Validation in `CreatePlanSchema` and `UpdatePlanSchema`:**
  - Validate `role_user_caps`: Object where keys must be valid hospital role codes (`doctor`, `nurse`, `receptionist`, etc.) and values are positive integers.
  - Validate cap sums: If `unlimited_users` is false, sum of `role_user_caps` values must not exceed `maxUsers`.
  - Validate `access_features`: Array containing only allowed access features (`web_portal`, `doctor_app`, `patient_app`, `live_tracking`, `api_access`). `web_portal` is mandatory.
  - Validate feature prerequisites: If `live_tracking` feature is selected, `live_tracking` module MUST be included in `modules`.
  - Validate `unlimited_users`: If `true`, `maxUsers` can be set to a high sentinel value (e.g., 999999) or bypassed in checks.
* [V2] **Response Enhancements in Plan List & Detail:**
  - Return `roleUserCaps`, `roleCapsSummary` (e.g., `"Doctors: 30, Nurses: 40"`), `accessFeatures`, `unlimitedUsers`.
* [V2] **Update Seeded Sample Plans with V2 Limits & Features:**
  - **Clinic (`CLINIC`):**
    - Modules: `registration`, `opd`, `billing`, `reports` (core) + `lab`, `pharmacy`, `coupons`, `patient_app`.
    - Limits: 15 users, `role_user_caps`: `{ doctor: 5, receptionist: 3 }`, 0 beds, 1 branch, 10 GB storage, 1,000 SMS.
    - Access Features: `['web_portal']`. `unlimited_users`: `false`.
    - Price: ₹2,999/mo, ₹29,999/yr.
  - **Hospital (`HOSPITAL`):**
    - Modules: Clinic + `ipd`, `nursing`, `housekeeping`, `emergency`, `radiology`, `insurance`, `aarogyasri`, `hr_payroll`, `medical_records`.
    - Limits: 100 users, `role_user_caps`: `{ doctor: 30, nurse: 40 }`, 100 beds, 2 branches, 100 GB storage, 10,000 SMS.
    - Access Features: `['web_portal', 'doctor_app', 'patient_app']`. `unlimited_users`: `false`.
    - Price: ₹7,999/mo, ₹79,999/yr.
  - **Premium (`PREMIUM`):**
    - Modules: Hospital + `icu_nicu`, `ot`, `mod_operations`, `it_management`, `marketing`, `store`, `inspections`, `live_tracking`.
    - Limits: Unlimited users (`unlimited_users: true`, `role_user_caps: {}`), no bed cap (500 beds), 5 branches, 250 GB storage, 25,000 SMS.
    - Access Features: `['web_portal', 'doctor_app', 'patient_app', 'live_tracking', 'api_access']`.
    - Price: ₹19,999/mo, ₹1,99,999/yr.
* [V2] **Plan Modification Override Safety:**
  - Modifying a plan's modules or role caps never mutates custom per-hospital overrides on existing tenants.

### Which Files
* `prisma/schema.prisma`
* `src/modules/plans/plans.schemas.ts`
* `src/modules/plans/plans.service.ts`
* `src/modules/plans/plans.controller.ts`
* `prisma/seed.ts`
* `tests/plans/plans.test.ts`

### Which Migrations
* `20261006000000_v2_package_entitlements/migration.sql`

### Which Endpoints Change
* `GET /api/v1/superadmin/plans`: Returns `roleUserCaps`, `accessFeatures`, `unlimitedUsers`, `roleCapsSummary`.
* `GET /api/v1/superadmin/plans/:id`: Returns full V2 package configuration.
* `POST /api/v1/superadmin/plans`: Accepts and validates V2 package fields.
* `PATCH /api/v1/superadmin/plans/:id`: Updates and validates V2 package fields.

### Risk to Existing Data & Mitigations
* **Risk:** Existing plan records returning undefined for new columns.
* **Mitigation:** DB columns have defaults (`DEFAULT '{}'`, `DEFAULT '["web_portal"]'`, `DEFAULT false`). Service layer maps defaults safely if null.

---

## Section 5: Hospitals (Changes a through l)

### What Exists Today
* `hospitals` table has `limits` and `config` JSONB columns.
* `POST /hospitals` provisions tenant, creates first admin, sends welcome email.
* Endpoints: `GET /hospitals/:id/roles`, `GET /hospitals/:id/usage`, `GET /hospitals/:id/onboarding`, `GET /hospitals/:id/config`, `PUT /hospitals/:id/config`.
* Clinical access maintained during suspension for admitted patients.

### What Must Change
* [V2] **(a) Hospital Type Driven Defaults:**
  - `GET /hospitals/type-defaults?hospitalType=...` returns suggested plan, default modules, default limits, role caps, and access features preview.
* [V2] **(b) Starting Configuration Copy:**
  - Continues copying `hospital_defaults` into `hospitals.config` on creation, now including V2 settings (counter billing, cash ledger, pharmacy schedule, inspections, live tracking).
* [V2] **(c) Modules Tab Enforcement:**
  - Enforce module dependencies (including `live_tracking` -> `marketing`) and show roles unlocked.
* [V2] **(d) Roles Tab (Super Admin Read-Only):**
  - Lists roles/sub-roles available from enabled modules.
  - [V2] Also shows tenant's custom roles and active module-to-role mappings reported by the hospital.
  - [V2] Flags any mapping assigned to a module outside the active package with a prominent warning badge.
* [V2] **(e) Usage Tab (Zero PHI):**
  - Aggregates users by role, beds by type, branches, storage.
  - [V2] Compares users by role against individual `role_user_caps`.
  - Highlights any metric above 90% capacity (`nearLimits`).
* [V2] **(f) Onboarding Checklist Additions:**
  - [V2] Add checklist item: `module_access_reviewed` (Hospital Admin reviewed module access).
  - [V2] Add checklist item: `counter_cash_ledger_setup` (Opening float configured).
  - [V2] Add checklist item: `pharmacy_opening_stock` (Entered if `pharmacy` module enabled).
  - [V2] Add checklist item: `inspection_licences_entered` (Licences/certificates recorded if `inspections` module enabled).
* [V2] **(g) Status Rule Kept:**
  - Suspended hospital keeps clinical read/write for admitted patients; blocks non-clinical logins.
* [V2] **(h) Package Entitlements on Hospital:**
  - Copy `role_user_caps` and `access_features` from plan at creation into `hospitals.limits` JSON:
    `{ max_users, max_beds, max_branches, storage_gb, sms_credits, role_user_caps, access_features, unlimited_users }`.
  - Allow per-hospital overrides in the "Plan & limits" tab (`PATCH /hospitals/:id/plan`).
  - Create form displays a live "Package Preview" (modules, total users, role caps, beds, branches, features, storage, SMS).
* [V2] **(i) Entitlement Endpoints for Hospital Side:**
  - `GET /api/v1/superadmin/hospitals/:id/entitlements`:
    Returns `{ enabledModules, limits, roleUserCaps, accessFeatures, unlimitedUsers, currentUsage }`.
  - `POST /api/v1/superadmin/hospitals/:id/entitlements/check`:
    Body: `{ action: 'create_user' | 'assign_module' | 'enable_feature', role?: string, module?: string, feature?: string }`.
    Logic:
    - If `action === 'create_user'`: checks total users < `max_users` (unless `unlimited_users`), and role count < `role_user_caps[role]`.
    - If `action === 'assign_module'`: checks module is in `enabledModules`.
    - If `action === 'enable_feature'`: checks feature is in `access_features`.
    - Returns `{ allowed: boolean, reason?: string, currentUsage: number, limit: number }`.
    - Every refusal writes an audit row with action `'ENTITLEMENT_REFUSED'`.
    - When usage reaches $\ge 90\%$, triggers `HOSPITAL_NEAR_LIMIT` email notification to Super Admins.
* [V2] **(j) Upgrade & Downgrade Operational Semantics:**
  - On Upgrade: New modules, limits, role caps, and features apply immediately.
  - On Downgrade: Existing users and data remain intact. New user creation is blocked until headcounts fall within new limits. Modules removed by downgrade become strictly read-only for historical data.
* [V2] **(k) Out-of-Package Module Flags:**
  - Service audits tenant's custom role assignments and flags any role configured with modules outside the hospital's active package.
* [V2] **(l) V2 Usage & Onboarding Integration:**
  - `computeUsage` and `computeOnboarding` in `hospitalInsights.ts` incorporate role cap consumption and V2 onboarding checks.

### Which Files
* `src/modules/hospitals/hospitals.schemas.ts`
* `src/modules/hospitals/hospitals.service.ts`
* `src/modules/hospitals/hospitals.controller.ts`
* `src/modules/hospitals/hospitals.routes.ts`
* `src/modules/hospitals/hospitalInsights.ts`
* `tests/hospitals/hospitals.test.ts`

### Which Migrations
* Backfill script ensuring `hospitals.limits` contains `role_user_caps` and `access_features`.

### Which Endpoints Change
* `GET /api/v1/superadmin/hospitals/type-defaults`: Returns package defaults including role caps and features.
* `POST /api/v1/superadmin/hospitals`: Accepts and stores initial role caps and access feature overrides.
* `PATCH /api/v1/superadmin/hospitals/:id/plan`: Accepts overrides for `roleUserCaps` and `accessFeatures`.
* `GET /api/v1/superadmin/hospitals/:id/roles`: Returns active roles, sub-roles, custom roles, and flags out-of-package assignments.
* `GET /api/v1/superadmin/hospitals/:id/usage`: Returns utilization including role caps vs active staff counts.
* `GET /api/v1/superadmin/hospitals/:id/onboarding`: Computes 12 checklist items including V2 items.
* `GET /api/v1/superadmin/hospitals/:id/entitlements` **[NEW]**: Returns active package entitlements and live consumption.
* `POST /api/v1/superadmin/hospitals/:id/entitlements/check` **[NEW]**: Real-time entitlement validation endpoint for tenant portal.

### Risk to Existing Data & Mitigations
* **Risk:** Existing hospitals lacking role caps crashing entitlement checks.
* **Mitigation:** Fallback logic treats missing `role_user_caps` as no cap (unlimited for that role) and missing `access_features` as `['web_portal']`.

---

## Section 6: Global Masters Expansion

### What Exists Today
* `master_items` table stores master records partitioned by `master_type`.
* CHECK constraint covers: `diagnosis`, `drug`, `lab_test`, `radiology`, `speciality`, `department`, `procedure`, `dosage_form`, `frequency`, `bed_type`.
* `GET /lookups` returns fixed operational lookup arrays.

### What Must Change
* [V2] **Expand `master_items.master_type` CHECK Constraint:**
  - Add `'inspection_checklist'`
  - Add `'expenditure_category'`
  - Add `'drug_schedule'`
* [V2] **New Master Type Schemas:**
  - **`inspection_checklist`**:
    - `code`: Unique code (e.g., `NABH_CORE_2026`)
    - `name`: Checklist title
    - `data`: `{ authority: 'nabh' | 'district_health' | 'fire_safety' | 'pollution_control' | 'drug_inspector' | 'aarogyasri_trust' | 'insurance_empanelment' | 'internal', area: string, items: Array<{ question: string, expected: string, weight: number }>, pass_score: number }`
  - **`expenditure_category`**:
    - `code`: Unique code (e.g., `STATIONERY`, `COURIER`, `MINOR_REPAIR`, `REFRESHMENTS`, `TRANSPORT`, `OTHER`)
    - `name`: Category name
    - `data`: `{ approval_needed_above: number }`
  - **`drug_schedule`**:
    - `code`: `H`, `H1`, `X`, `G`, `S`, `OTC`
    - `name`: Full description
    - `data`: `{ prescription_required: boolean, register_required: boolean }`
* [V2] **Update `drug` Master Schema:**
  - Update `schedule` field: Allowed values `'H'`, `'H1'`, `'X'`, `'G'`, `'S'`, `'OTC'`, `'none'`. Schedule is **OPTIONAL**.
  - Add `manufacturer: z.string().optional()`
  - Add `pack_size: z.string().optional()`
  - Add `is_cosmetic: z.boolean().default(false)`
  - Add `prescription_required: z.boolean().default(true)`
  - `composition_text`: Retained as mandatory for prescription printing.
* [V2] **Update Fixed Lookups in `GET /api/v1/superadmin/lookups`:**
  - Add `payment_modes`: `['cash', 'card', 'upi', 'cheque', 'bank_transfer', 'split']`
  - Add `bill_types`: `['opd', 'ipd', 'lab', 'radiology', 'pharmacy', 'otc']`
  - Add `cash_ledger_entry_types`: `['opening', 'collection', 'refund', 'expenditure', 'handover', 'bank_deposit', 'closing']`
  - Add `inspection_types`: `['external', 'internal']`
  - Add `action_item_statuses`: `['open', 'in_progress', 'closed']`
  - Add `pharmacy_stores`: `['main', 'opd_counter', 'ward_store']`
  - Retain existing: `visit_types`, `admission_types`, `discharge_types`, `bed_statuses`, `triage_levels`, `payer_types`, `referral_types`.
* [V2] **Seed Master Data:**
  - Seed standard Indian hospital inspection checklists, expenditure categories, and drug schedules in `prisma/seed.ts`.
  - Excel template, import, and export generator in `src/utils/excel.ts` updated to support the 3 new master types.

### Which Files
* `prisma/migrations/20261006000000_v2_package_entitlements/migration.sql`
* `src/config/constants.ts`
* `src/modules/masters/masters.schemas.ts`
* `src/modules/masters/masters.service.ts`
* `src/utils/excel.ts`
* `prisma/seed.ts`
* `tests/masters/masters.test.ts`

### Which Migrations
* Constraint update in `20261006000000_v2_package_entitlements/migration.sql`.

### Which Endpoints Change
* `GET /api/v1/superadmin/lookups`: Returns expanded operational lookups including V2 billing, cash ledgers, inspections, pharmacy stores.
* `POST /api/v1/superadmin/masters`: Accepts new master types `inspection_checklist`, `expenditure_category`, `drug_schedule`.
* `GET /api/v1/superadmin/masters/template/:type`: Generates Excel import templates for the 3 new master types.

### Risk to Existing Data & Mitigations
* **Risk:** Existing drug rows failing validation if schedule becomes invalid.
* **Mitigation:** Schedule is marked optional and old values (`H`, `H1`, `X`, `OTC`) are preserved within the expanded enum set.

---

## Section 7: Templates (Print, Notification, In-App)

### What Exists Today
* `templates.type` CHECK allows: `'email'`, `'sms'`, `'whatsapp'`, `'print'`, `'role'`, `'in_app'`.
* 21 system print templates, 16 notification templates, and 16 in-app staff alert templates.

### What Must Change
* [V2] **Seed 14 Additional System PRINT Templates (`type = 'print'`):**
  1. `LAB_BILL` — itemized diagnostic invoice with doctor and test details.
  2. `RADIOLOGY_BILL` — scan billing with modality and radiologist.
  3. `PHARMACY_BILL` — dispensed prescription billing with batch, expiry, GST.
  4. `OTC_BILL` — counter sales receipt with GST and schedule marking.
  5. `REFUND_RECEIPT` — counter cash or digital refund voucher with approver.
  6. `COUNTER_CASH_LEDGER` — shift closing balance sheet with denomination breakdown, cashier & verifier signatures.
  7. `MAIN_CASH_LEDGER` — daily central treasury cash ledger with counter handovers, expenditures, bank deposits.
  8. `EXPENDITURE_VOUCHER` — petty cash expenditure slip with category, approval, receipt proof.
  9. `BANK_DEPOSIT_SLIP` — cash deposit reference slip with bank account and slip no.
  10. `RECEPTIONIST_BILLING_REPORT` — summary of bills raised by receptionist counter for Accounts audit.
  11. `INSPECTION_REPORT` — compliance audit findings, checklist score, observations.
  12. `STOCK_ENTRY_GRN` — Goods Receipt Note with brand, batch, expiry, and drug schedule.
  13. `SCHEDULE_H1_X_REGISTER` — statutory controlled drugs prescription dispensing register.
  14. `FIELD_VISIT_REPORT` — marketing executive geo-tagged field visit summary with photo.
* [V2] **Seed 4 Additional System NOTIFICATION Templates (`email` / `sms` / `whatsapp`):**
  1. `LIVE_TRACKING_CONSENT` — consent request sent to field executive before duty tracking activates.
  2. `INSPECTION_DUE` — notice to Hospital Admin and HODs of upcoming inspection audit.
  3. `LICENCE_EXPIRY_REMINDER` — warning for hospital licence or statutory certificate expiration.
  4. `HOSPITAL_NEAR_LIMIT` — high-priority email alert to Super Admins when a tenant hits 90% of user or bed limits.
* [V2] **Seed 15 Additional System IN-APP Staff Alert Templates (`type = 'in_app'`):**
  1. `CASH_LEDGER_OPEN_PENDING` — prompt to receptionist to count and enter opening float.
  2. `CASH_DIFFERENCE` — alert when closing cash counted does not match expected system cash.
  3. `EXPENDITURE_APPROVAL_NEEDED` — petty cash voucher exceeds threshold requiring Admin approval.
  4. `BILL_FLAGGED_BY_ACCOUNTS` — bill queried or flagged back to receptionist by Accounts.
  5. `CASH_HANDOVER_PENDING` — counter shift closed, cash awaiting physical handover to Accounts.
  6. `INSPECTION_ACTION_DUE` — corrective action item nearing target deadline.
  7. `INSPECTION_ACTION_OVERDUE` — corrective action item breached deadline.
  8. `LICENCE_EXPIRING` — statutory certificate expiring in 30 / 7 / 1 days.
  9. `STOCK_EXPIRING` — pharmacy batch approaching expiry (90 / 60 / 30 days).
  10. `EXPIRED_STOCK_BLOCKED` — batch reached expiry date; automated block placed on dispensing.
  11. `USER_LIMIT_REACHED` — tenant has reached maximum package staff headcounts.
  12. `ROLE_CAP_REACHED` — tenant has reached headcounts for a specific role cap.
  13. `MODULE_NOT_IN_PACKAGE` — attempt to access or assign module outside package.
  14. `TRACKING_STARTED` — field executive on-duty tracking activated.
  15. `TRACKING_STOPPED` — field executive off-duty tracking deactivated.
* [V2] **Support Dual Print Modes & Sample Rendering:**
  - Plain paper vs pre-printed letterhead margins supported.
  - Preview and test endpoints updated to support new template codes.

### Which Files
* `src/config/constants.ts`
* `src/scripts/templateCatalogue.ts`
* `src/modules/templates/templates.service.ts`
* `prisma/seed.ts`
* `tests/templates/templates.test.ts`

### Which Migrations
* Reseed execution adding the 33 new templates to the `templates` table as `is_system = true`.

### Which Endpoints Change
* `GET /api/v1/superadmin/templates`: Returns extended catalogue of print, notification, and in-app templates.
* `POST /api/v1/superadmin/templates/:id/preview`: Renders previews for all new V2 templates.

### Risk to Existing Data & Mitigations
* **Risk:** Seed collision with existing templates.
* **Mitigation:** Use unique prefixed template codes (e.g. `PRINT_LAB_BILL`, `NOTIF_HOSPITAL_NEAR_LIMIT`, `ALERT_CASH_DIFFERENCE`) and `upsert` queries in seed scripts.

---

## Section 8: Platform Settings (`hospital_defaults`)

### What Exists Today
* `platform_settings` table contains `hospital_defaults` key holding shifts, escalation, bed flow, results gating, billing rules, discount limits, doctor revenue, vitals required, patient ID format, and print layout.
* Copied into `hospitals.config` on creation.

### What Must Change
* [V2] **Add `counter_billing` Section to `hospital_defaults`:**
  - `receptionist_bills`: `['opd', 'ipd', 'lab', 'radiology']`
  - `receptionist_refund_limit`: `2000` (Refunds above this require Accounts approval)
  - `split_payment_allowed`: `true`
* [V2] **Add `cash_ledger` Section to `hospital_defaults`:**
  - `opening_float_per_counter`: `2000`
  - `close_required_before_logout`: `true`
  - `allowed_difference`: `0`
  - `expenditure_approval_above`: `500`
  - `handover_to_accounts`: `'every_shift'` | `'end_of_day'`
* [V2] **Add `pharmacy` Section to `hospital_defaults`:**
  - `expiry_alert_days`: `[90, 60, 30]`
  - `block_expired_sale`: `true`
  - `schedule_optional`: `true`
  - `otc_without_prescription`: `['OTC', 'S']`
  - `register_required_for`: `['H1', 'X']`
* [V2] **Add `inspections` Section to `hospital_defaults`:**
  - `reminder_days_before`: `[30, 7, 1]`
  - `overdue_action_alert_to_admin`: `true`
* [V2] **Add `live_tracking` Section to `hospital_defaults`:**
  - `only_during_duty`: `true`
  - `update_interval_minutes`: `2`
  - `history_days`: `90`
  - `consent_required`: `true`
* [V2] **Zod Schema & Service Updates:**
  - Update `HospitalDefaultsSchema` in `src/config/hospitalDefaults.ts` with strict typing for the 5 new V2 sections.
  - Update `FACTORY_HOSPITAL_DEFAULTS` constant.
  - Reset-to-factory endpoint `POST /settings/hospital_defaults/reset` restores V2 factory defaults.
  - Audit all changes in `audit_logs`.

### Which Files
* `src/config/hospitalDefaults.ts`
* `src/modules/settings/settings.schemas.ts`
* `src/modules/settings/settings.service.ts`
* `src/modules/hospitals/hospitals.schemas.ts`
* `tests/settings/settings.test.ts`

### Which Migrations
* None (JSON structure inside existing `platform_settings` table row).

### Which Endpoints Change
* `GET /api/v1/superadmin/settings/hospital_defaults`: Returns configuration schema with V2 sections.
* `PUT /api/v1/superadmin/settings/hospital_defaults`: Validates and saves V2 configuration.
* `POST /api/v1/superadmin/settings/hospital_defaults/reset`: Restores V2 factory defaults.

### Risk to Existing Data & Mitigations
* **Risk:** Existing hospitals created prior to V2 missing new configuration keys.
* **Mitigation:** Use deep merge with `FACTORY_HOSPITAL_DEFAULTS` fallback whenever reading `hospitals.config`.

---

## Section 9: Data Import Upgrades

### What Exists Today
* `data_imports` table handles bulk data files: `patients`, `staff`, `price_list`, `drug_stock`, `wards_beds`, `referral_partners`.
* Validates roles, bed types, tariffs, and unique constraints.

### What Must Change
* [V2] **Add Import Type `inspections_history` to CHECK Constraint:**
  - Allowed `import_type` values now: `'patients'`, `'staff'`, `'price_list'`, `'drug_stock'`, `'wards_beds'`, `'referral_partners'`, `'inspections_history'`.
* [V2] **Overhaul `drug_stock` Columns Specification:**
  - Columns:
    1. `generic_composition` (Text, required)
    2. `brand` (Text, required)
    3. `manufacturer` (Text)
    4. `dosage_form` (Text, checked against `dosage_form` master)
    5. `pack` (Text)
    6. `batch` (Text, required)
    7. `manufacturing_date` (Date)
    8. `expiry_date` (Date, **REQUIRED**)
    9. `quantity` (Number, required)
    10. `free_quantity` (Number, default 0)
    11. `purchase_rate` (Number)
    12. `mrp` (Number, required)
    13. `selling_rate` (Number, required)
    14. `hsn` (Text)
    15. `gst_percent` (Number, 0–100)
    16. `schedule` (Text, **OPTIONAL**, checked against `drug_schedule` master: `H`, `H1`, `X`, `G`, `S`, `OTC`, or empty)
    17. `supplier` (Text)
    18. `invoice_no` (Text)
    19. `rack` (Text)
    20. `store` (Text, enum: `main`, `opd_counter`, `ward_store`)
  - **Rejection Rule:** Any row where `expiry_date < today` MUST be rejected with error `'EXPIRED_STOCK_REJECTED'`.
* [V2] **Define `inspections_history` Import Columns:**
  - Columns: `authority`, `date`, `area`, `score`, `result`, `findings`, `licence_certificate_no`, `licence_certificate_expiry`.
  - Date format validation; score range 0–100.
* [V2] **Staff Import Limit & Role Cap Enforcement:**
  - During `staff` file validation, calculate total active staff in DB + valid rows in file.
  - If total exceeds `max_users` (and `unlimited_users` is false), reject excess rows with error `'STAFF_USER_LIMIT_EXCEEDED'`.
  - Check role counts per role against `role_user_caps`. If a cap is breached, reject with `'ROLE_CAP_EXCEEDED'`.
  - Check council registration number & expiry for clinical staff (`doctor`, `nurse`, `pharmacist`).
* [V2] **Excel Templates Updated:**
  - `GET /imports/template/drug_stock` updated with 20 V2 columns.
  - `GET /imports/template/inspections_history` added for download.

### Which Files
* `prisma/migrations/20261006000000_v2_package_entitlements/migration.sql`
* `src/config/constants.ts`
* `src/modules/imports/imports.schemas.ts`
* `src/modules/imports/imports.service.ts`
* `src/utils/excel.ts`
* `tests/imports/imports.test.ts`

### Which Migrations
* Constraint update in `20261006000000_v2_package_entitlements/migration.sql`.

### Which Endpoints Change
* `GET /api/v1/superadmin/imports/template/drug_stock`: Generates 20-column V2 stock entry template.
* `GET /api/v1/superadmin/imports/template/inspections_history` **[NEW]**: Generates inspections import template.
* `POST /api/v1/superadmin/imports`: Accepts `importType: 'inspections_history'`.

### Risk to Existing Data & Mitigations
* **Risk:** Old drug stock spreadsheets failing if they lack new columns.
* **Mitigation:** Old columns (`drug_code`, `drug_name`, `batch_no`) are aliased gracefully; `schedule` remains strictly optional.

---

## Section 10: Dashboard Enhancements

### What Exists Today
* `GET /dashboard` returns high-level business KPIs (active hospitals, MRR, revenue per month, tickets, renewal notices, module adoption counts).
* Strictly zero patient PHI.

### What Must Change
* [V2] **Add "Hospitals at a Role Cap" Metric:**
  - Identify hospitals where any role headcount equals or exceeds its specific `role_user_caps` limit.
* [V2] **Add "Hospitals by Package" Chart Series:**
  - Breakdown of hospitals grouped by active plan / package tier (Clinic, Hospital, Premium, Custom).
* [V2] **Add Module Adoption for `inspections` and `live_tracking`:**
  - Track count and adoption percentage for new V2 modules.
* [V2] **Add "Hospitals Using Each Access Feature" Metric:**
  - Distribution of active tenants using `doctor_app`, `patient_app`, `live_tracking`, `api_access`.
* [V2] **Add "Hospitals at 90 Percent of a Limit" Actionable List:**
  - Dedicated list in dashboard response displaying tenants at $\ge 90\%$ of total users, a role cap, or beds, with an actionable flag: `suggestUpgrade: true`.
* [V2] **Zero PHI Guarantee Maintained:**
  - All additions remain strictly aggregated numerical counts and metadata.

### Which Files
* `src/modules/dashboard/dashboard.service.ts`
* `tests/dashboard/dashboard.test.ts`

### Which Migrations
* None.

### Which Endpoints Change
* `GET /api/v1/superadmin/dashboard`: Response extended with `hospitalsAtRoleCap`, `accessFeatureAdoption`, `nearCapacityList` with upgrade recommendations.

### Risk to Existing Data & Mitigations
* **Risk:** Slow aggregation queries as hospital counts grow.
* **Mitigation:** Use indexed queries on `hospitals.status` and lightweight JSON limit extraction.

---

## Section 11: Support Module Enhancements

### What Exists Today
* Ticket categories: `login`, `billing`, `bug`, `data`, `training`, `feature_request`, `other`, `clinical_workflow`, `roles_permissions`, `roster`, `printing`, `integrations`.
* Ticket detail returns basic hospital context.
* Support access governed by time-bound hospital admin approval.

### What Must Change
* [V2] **Add 5 New V2 Ticket Categories to CHECK Constraint:**
  - `'billing_cash_ledger'`
  - `'pharmacy_stock'`
  - `'inspections'`
  - `'live_tracking'`
  - `'package_limits'`
* [V2] **Enriched Ticket Detail Context:**
  - `GET /api/v1/superadmin/support/tickets/:id` payload enriched to display:
    - Hospital's `enabledModules`
    - Hospital's package limits and `role_user_caps`
    - Hospital's enabled `access_features`
    - Hospital's active unlocked roles
  - Allows support engineers to understand the tenant's exact package entitlements immediately without querying separate tabs.

### Which Files
* `prisma/migrations/20261006000000_v2_package_entitlements/migration.sql`
* `src/config/constants.ts`
* `src/modules/support/support.schemas.ts`
* `src/modules/support/support.service.ts`
* `tests/support/support.test.ts`

### Which Migrations
* Constraint update in `20261006000000_v2_package_entitlements/migration.sql`.

### Which Endpoints Change
* `POST /api/v1/superadmin/support/tickets`: Accepts new V2 categories.
* `GET /api/v1/superadmin/support/tickets/:id`: Returns comprehensive package context for support engineers.

### Risk to Existing Data & Mitigations
* **Risk:** None. Adding categories expands the allowed enum safely.

---

## Section 12: Updated Super Admin Flow & Documentation

### What Exists Today
* `docs/SUPERADMIN_FLOW.md` describes the baseline 13-role setup.

### What Must Change
* [V2] **Update `docs/SUPERADMIN_FLOW.md` to Detail Complete V2 Lifecycle:**
  1. Platform initialization: SMTP verification, master seeds (including `inspection_checklist`, `expenditure_category`, `drug_schedule`), V2 system templates.
  2. Defining Packages (Plans): Setting modules with dependencies, total users, per-role user caps, and access features.
  3. Onboarding Hospital: Type suggestion -> package preview -> `hospital_defaults` cloned into `hospitals.config` -> first admin created -> welcome email.
  4. Data Imports: Staff import validated against role caps; 20-column drug stock with expiry validation; inspections history.
  5. Entitlement Enforcement: Hospital portal querying `GET /hospitals/:id/entitlements` and `POST /hospitals/:id/entitlements/check`.
  6. Operational Upgrades & Downgrades: Processing plan upgrades, managing near-limit capacity notices, auditing tenant module-to-role mappings.
  7. Support & Auditing: Reviewing V2 support tickets with context and inspecting immutable audit trail.
* [V2] **Update OpenAPI / Swagger Specification:**
  - Update `docs/openapi.yaml` with all new and updated endpoints, request bodies, and response schemas.

### Which Files
* `docs/SUPERADMIN_FLOW.md`
* `docs/openapi.yaml`

### Which Migrations
* None.

### Which Endpoints Change
* Complete documentation mapping.

### Risk to Existing Data & Mitigations
* **Risk:** Documentation drift.
* **Mitigation:** Ensure every endpoint example matches automated test suites.

---

## Section 13: Rules That Must Hold & Automated Verification Plan

The backend must satisfy 18 strict behavioral rules, enforced via comprehensive test suites:

| Rule # | Invariant Rule Description | Automated Test & Verification Mechanism |
|:---|:---|:---|
| **1** | **No new tables** | Test queries `information_schema.tables` to ensure only 11 application tables exist. |
| **2** | **Module dependencies enforced** | Unit tests verify saving a plan or hospital with missing dependencies (e.g., `ipd` without `nursing`, `live_tracking` without `marketing`) fails with `400 Bad Request`. |
| **3** | **Core modules always on** | Unit tests verify `registration`, `opd`, `billing`, and `reports` cannot be disabled. |
| **4** | **Role unlocking based on modules** | Unit tests verify `nurse` requires `nursing`, `it` requires `it_management`, `pharmacist` requires `pharmacy`. |
| **5** | **Doctor vs Nurse permissions** | Unit tests check `ROLE_DOCTOR` has only `view` on ward chart and `ROLE_NURSE` has `create`/`edit`. |
| **6** | **Admin vs MOD / IT permissions** | Unit tests check `ROLE_HOSPITAL_ADMIN` has no MOD or IT operational actions; delegated to `ROLE_MANAGER_ON_DUTY` and `ROLE_IT`. |
| **7** | **System template protection** | Unit tests verify `DELETE` or `PATCH status: inactive` on system role/print/in-app templates fails with `400 Bad Request`. |
| **8** | **`hospital_defaults` cloning** | Unit tests verify creating a hospital copies `hospital_defaults` into `hospitals.config`, and later changes to platform defaults do not alter existing hospitals. |
| **9** | **Zero PHI in Dashboard/Usage** | Review of all SQL queries to ensure zero patient names, diagnoses, or records are exposed. |
| **10** | **Immutable Audit Trail** | Verification that all mutations, entitlement checks/refusals, and migrations write corresponding rows to `audit_logs`. |
| **11** | **Backward Compatibility** | Existing test suites continue to pass 100% without breaking old API consumers. |
| **12** | **[V2] User limit & role cap enforcement** | Test verifies user creation is refused when total users or a role cap is reached; verifies `HOSPITAL_NEAR_LIMIT` email triggered at $\ge 90\%$. |
| **13** | **[V2] Out-of-package assignments refused** | Test verifies assigning a module or feature outside the hospital's active package is refused with `403/400`. |
| **14** | **[V2] Downgrade retention & read-only enforcement** | Test verifies downgrading preserves existing users/data, blocks new creation until within limits, and marks removed modules read-only. |
| **15** | **[V2] Statutory clinical writing restriction** | Test verifies clinical write permissions (`create`/`edit` on clinical modules) are strictly restricted to staff with council registration numbers. |
| **16** | **[V2] Drug schedule optional & expiry required** | Test verifies drug stock import rejects expired items (`expiry_date < today`) and allows optional schedule (`H`, `H1`, `X`, `G`, `S`, `OTC`, or empty). |
| **17** | **[V2] Default role template alignments** | Test verifies default role templates map billing to receptionist, verification & main cash ledger to accounts, live tracking to marketing, and module access/inspections to hospital admin. |
| **18** | **[V2] Safe migration defaults** | Test verifies existing plans and hospitals obtain valid defaults (`role_user_caps: {}`, `access_features: ['web_portal']`) post-migration without breaking existing flows. |

---

## Section 14: Phased Implementation Roadmap

* **Phase 0: Codebase Analysis & Change Plan (Current Phase — Stop for user review)**
  - Comprehensive architectural review, schema verification, and formulation of `docs/CHANGE_PLAN_13_ROLES.md` containing every V2 item on its own explicit line.
* **Phase 1: Database Migration & Module Catalogue Expansion**
  - Create migration `20261006000000_v2_package_entitlements`.
  - Add `role_user_caps`, `access_features`, `unlimited_users` to `plans`.
  - Update CHECK constraints on `master_items`, `support_tickets`, `data_imports`.
  - Expand `MODULE_CATALOGUE` with `inspections` and `live_tracking` (`live_tracking` -> `marketing`).
  - Safe data migration for existing rows.
* **Phase 2: Role Templates Engine & V2 Permissions Mapping**
  - Update role definitions: receptionist owns patient billing & counter cash ledger; accounts owns verification view & main cash ledger; pharmacist owns in-house & OTC; hospital admin owns module access & inspections; marketing owns live tracking.
  - Implement statutory council registration check for clinical writing.
  - Reseed / update system role templates in DB with audit logging.
* **Phase 3: Plans (Packages) & Hospitals Enhancements**
  - Implement V2 validation in plans schemas (`role_user_caps`, `access_features`, `unlimited_users`).
  - Update sample plans (Clinic, Hospital, Premium) with V2 limits and features.
  - Hospital type defaults with package preview.
  - Update `hospitals.limits` schema with role caps and access features.
* **Phase 4: Global Masters Expansion & Lookups**
  - Add master types: `inspection_checklist`, `expenditure_category`, `drug_schedule`.
  - Update `drug` master (optional schedule, manufacturer, pack size, cosmetic flag).
  - Update `GET /lookups` with billing modes, bill types, cash ledger entry types, inspection types, action item statuses, pharmacy stores.
  - Seed master data and update Excel templates.
* **Phase 5: V2 Templates & `hospital_defaults` Settings**
  - Seed 14 new print templates, 4 new notification templates, 15 new in-app templates.
  - Update `hospital_defaults` schema with `counter_billing`, `cash_ledger`, `pharmacy`, `inspections`, `live_tracking`.
  - Implement settings reset and audit logging.
* **Phase 6: Data Import Upgrades, Dashboard & Support**
  - Add `inspections_history` import type.
  - Update `drug_stock` import with 20 columns and expired stock rejection.
  - Implement staff import limits and role cap checks.
  - Add V2 metrics to dashboard (hospitals at role cap, package adoption, 90% upgrade recommendations).
  - Add V2 support categories and enriched ticket detail.
* **Phase 6A: Package Entitlements Engine**
  - Implement `GET /hospitals/:id/entitlements` and `POST /hospitals/:id/entitlements/check`.
  - Implement real-time user limit and role cap verification.
  - Implement out-of-package module and feature refusal logic with audit logging.
  - Implement `HOSPITAL_NEAR_LIMIT` warning notifications at 90% consumption.
  - Implement upgrade and downgrade transition rules.
  - Implement custom roles and module-to-role mapping audit view in Roles tab.
* **Phase 7: Full Test Suite, Documentation & Final Delivery Checklist**
  - Execute full unit and integration test suite covering rules 1 through 18.
  - Update `docs/SUPERADMIN_FLOW.md` and `docs/openapi.yaml`.
  - Produce final delivery verification checklist.

---

## Section 15: [V2] Summary Checklist of V2 Work

- [ ] **Plans (Packages):** `role_user_caps`, `access_features`, `unlimited_users` (migration, safe defaults, validation, list/detail responses).
- [ ] **Hospitals:** Role caps and access features copied into `limits` with per-hospital overrides; package preview on create form.
- [ ] **Entitlement Endpoints:** `GET /hospitals/:id/entitlements` and `POST /hospitals/:id/entitlements/check` implemented; refusals audited; `HOSPITAL_NEAR_LIMIT` email triggered at 90%.
- [ ] **Upgrade & Downgrade:** Upgrade applies immediately; downgrade preserves data, blocks new creations beyond limits, marks removed modules read-only.
- [ ] **Module Catalogue:** `inspections` added; `live_tracking` added (`live_tracking` -> `marketing`); `billing` and `pharmacy` descriptions extended; access features catalogue exposed.
- [ ] **Role Templates:** Receptionist owns all patient billing + counter cash ledger; Accounts owns receptionist-billing view + main cash ledger; Pharmacist owns in-house + OTC + stock entry; Hospital Admin owns module access + custom roles + inspections; Marketing owns live tracking; clinical writing restricted to council registration holders.
- [ ] **Roles Tab & Usage Tab:** Roles tab shows custom roles and module-to-role mappings with out-of-package flags; Usage tab compares users against role caps; Onboarding checklist includes V2 items.
- [ ] **Global Masters:** Drug fields updated (manufacturer, pack size, cosmetic, prescription required, schedule optional including G & S); `inspection_checklist`, `expenditure_category`, `drug_schedule` master types added; expanded operational lookups in `GET /lookups`.
- [ ] **Templates:** 14 V2 print templates, 4 V2 notification templates, 15 V2 in-app alert templates, and `HOSPITAL_NEAR_LIMIT` notification seeded.
- [ ] **Hospital Defaults:** Added `counter_billing`, `cash_ledger`, `pharmacy`, `inspections`, `live_tracking` sections to `hospital_defaults`.
- [ ] **Data Import:** `drug_stock` updated with 20 columns and expired row rejection; `inspections_history` import added; staff import validates against user limits and role caps.
- [ ] **Dashboard & Support:** Dashboard V2 metrics (role caps, package breakdown, feature usage, near-limit upgrade suggestions); 5 V2 support categories and enriched ticket context.
- [ ] **Verification & Docs:** Comprehensive test suite for rules 12–18; `docs/SUPERADMIN_FLOW.md` and `docs/openapi.yaml` fully updated.
