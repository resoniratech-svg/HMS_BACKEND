# Comprehensive Phase 1 Audit Report: Marketing Portal
**Multi-Tenant SaaS Hospital Management System (Hospital Side)**
*Audit Roles: Senior Backend Architect · Security Engineer · QA Engineer · Frontend Integration Specialist*
*Audit Date: 2026-11-27*
*Test Suite Target:* `tests/modules/hospital/marketing_phase1.test.ts` (Expected: 24/24 PASS)

---

## 1. Access Control Middleware Pipeline Audit

### 1.1 Middleware Execution Order
The middleware order on `/api/v1/hospital/marketing` strictly implements the statutory pipeline (PART T2):
```
authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> requireModule('marketing') -> branchScope -> marketingAuthorize(subRoles) -> validate -> controller
```

### 1.2 Pipeline Component Verification
1. **JWT Validation (`authenticate`):**
   - Parses `Authorization: Bearer <token>`.
   - Validates HMAC-SHA256 signature against `JWT_ACCESS_SECRET`.
   - Verifies expiration (`exp`), rejecting expired tokens with `401 TOKEN_EXPIRED`.
   - Rejects missing, malformed, or non-Bearer headers with `401 UNAUTHORIZED`.
2. **Tenant Context (`tenantContext`):**
   - Resolves `hospitalId` from token payload.
   - Enforces hospital tenant presence (returns `403 FORBIDDEN` if token lacks `hospitalId`).
   - Injects `app.hospital_id` into the PostgreSQL session context to satisfy Row-Level Security (RLS).
3. **Password Changed (`requirePasswordChanged`):**
   - Queries `users.must_change_password` and user active status.
   - Blocks users pending password change with `403 PASSWORD_CHANGE_REQUIRED`.
   - Rejects inactive or suspended users with `401 UNAUTHORIZED`.
4. **Hospital Active (`requireHospitalActive`):**
   - Verifies that `hospitals.status = 'active'`. Returns `403 HOSPITAL_INACTIVE` if suspended.
5. **Module Entitlement (`requireModule('marketing')`):**
   - Queries `hospitals.enabled_modules`.
   - Returns `403 MODULE_NOT_ENABLED` if the hospital plan does not include the marketing module.
6. **Branch Scoping (`branchScope`):**
   - Inspects `user.branchId` or `user.subRole = 'branch_admin'`.
   - Automatically scopes database queries to the assigned branch while allowing hospital admins to query across branches.
7. **Sub-Role Authorization (`marketingAuthorize`):**
   - Restricts operations by sub-role whitelist.
   - Returns `403 FORBIDDEN` for non-marketing users or unpermitted sub-roles.

Audit Status: **PASS** (100% compliant with PART T2).

---

## 2. Sub-Role Hierarchies Audit

### 2.1 Role Hierarchy Matrix
Implemented in [src/modules/hospital/marketing/common/marketingAuthorize.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/marketing/common/marketingAuthorize.ts):

| Sub-Role | Parent Role | Permitted Capabilities & Scopes | Unauthorized Endpoints |
| :--- | :--- | :--- | :--- |
| **`marketing_manager`** | `marketing` | Global marketing data, live tracking map, route histories of all executives, camp approvals, campaign approvals, reports, settings read. | Restricted from mutating clinical or accounting records directly. |
| **`pro`** (Field Executive) | `marketing` | Mobile field duty session (`/my-day`), own GPS breadcrumb ingestion, own field visits, own assigned leads, partner basic CRUD. | Blocked from viewing live map of other executives, approving camps/campaigns, or viewing commission totals. |
| **`referral_coordinator`** | `marketing` | Partner directory, masked banking credentials, partner ID cards, referral tracking, commissions review, statement share/query. | Blocked from live tracking routes and mobile duty sessions. |
| **`camp_coordinator`** | `marketing` | Health camps planning, screening participants intake, Camp Referral Slip PDF with QR, camp expense drafting. | Blocked from live executive tracking and commission payout flows. |
| **`hospital_admin`** | `hospital_admin` | Super-role: inherits full administrative access across all marketing endpoints, can view live map, route replays, and edit marketing settings. | None. |

### 2.2 Cross-Role Rejection Verification
- Non-marketing roles (e.g. `doctor`, `nurse`, `lab_technician`, `pharmacist`) attempting to invoke marketing endpoints are rejected with `403 FORBIDDEN` (`Access restricted to Marketing personnel`).
- Sub-role restrictions (e.g., `pro` attempting to approve a health camp or view the team live map) return:
  `403 FORBIDDEN: Operation requires one of the following sub-roles: marketing_manager (your sub-role: pro)`.

Audit Status: **PASS** (Verified via unit and integration tests).

---

## 3. Entitlement Verification – `live_tracking`

### 3.1 Two-Tier Entitlement Check
Implemented in `requireLiveTrackingEntitlement` in [marketingAuthorize.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/marketing/common/marketingAuthorize.ts):
1. **Module Level:** Hospital must have `live_tracking` in `hospital.enabledModules`.
2. **Package Feature Level:** Hospital subscription plan must include `live_tracking` in `plan.accessFeatures`.

### 3.2 Enforcement & Isolation
- If either condition fails, the endpoint terminates with:
  ```json
  {
    "success": false,
    "code": "FEATURE_NOT_IN_PACKAGE",
    "message": "Live tracking requires the live_tracking module and package feature to be enabled for this hospital"
  }
  ```
  HTTP Status: `403 Forbidden`.
- Direct API calls attempting to submit location breadcrumbs (`POST /tracking/points`) or view live maps (`GET /tracking/live-map`) without the entitlement are rejected.

Audit Status: **PASS** (Test 4.2 passed).

---

## 4. Clinical Serializer Shielding Audit

### 4.1 Zero Clinical Visibility Invariant
Marketing personnel must never access clinical notes, diagnostic conclusions, investigation values, or prescriptions.

### 4.2 Serializer Whitelist Inspection
Implemented in [marketingSerializers.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/marketing/common/marketingSerializers.ts):
```typescript
export function serializeReferralOutcome(raw: ReferralOutcomeRaw, settings?: { showBillTotal?: boolean; showProcedureName?: boolean }): MaskedReferralOutcome {
  return {
    encounterId: raw.id,
    encounterNo: raw.encounterNo,
    patientInitials: getPatientInitials(raw.patient?.fullName),     // e.g. "Suresh Kumar" -> "S. K."
    patientNoMasked: maskPatientNo(raw.patient?.patientNo),          // e.g. "UHID-000452" -> "UHID-****52"
    visitDate: raw.arrivedAt ?? raw.scheduledAt ?? null,
    visitType: raw.encounterType,
    department: raw.department?.name ?? null,
    referralType: referral.type ?? null,
    partnerCode: referral.code ?? null,
    partnerName: referral.name ?? null,
    admitted: isAdmitted,
    surgeryDone: Boolean(completedSurgery),
    dischargeDate: raw.dischargedAt ?? null,
    // procedureName only if settings.show_procedure_name = true (default off)
    // billTotal only if settings.show_bill_total = true (default off)
  };
}
```

### 4.3 Redaction Verification
- Diagnoses (`raw.diagnoses`): Stripped.
- Clinical Notes (`raw.clinicalNotes`, `raw.doctorNotes`): Stripped.
- Prescriptions (`raw.medications`, `raw.prescriptions`): Stripped.
- Lab/Radiology findings (`raw.investigations`): Stripped.
- Itemized bill lines (`raw.billLines`): Stripped.

Audit Status: **PASS** (Test 5.1 passed).

---

## 5. Encrypted Banking Credentials Audit

### 5.1 Encryption at Rest (AES-256-GCM)
Implemented in [src/utils/crypto.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/utils/crypto.ts) and utilized in `partners.service.ts`:
- **Cipher:** `aes-256-gcm`
- **Key Derivation:** 32-byte master encryption key from `SETTINGS_ENCRYPTION_KEY`.
- **Initialization Vector (IV):** 12 bytes randomly generated per encryption via `crypto.randomBytes(12)`.
- **Authentication Tag:** 16-byte GCM authentication tag via `cipher.getAuthTag()`.
- **Ciphertext Storage:** Stored as `iv:tag:ciphertext` (hex format) in `parties.payment_enc`.
- **Masked Suffix:** Last 4 digits stored unencrypted in `parties.payment_last4` (e.g. `'3210'`).

### 5.2 Decryption Isolation
- Marketing API responses serialize partners via `serializePartner`:
  - `paymentConfigured: Boolean(party.paymentEnc)`
  - `paymentLast4: party.paymentLast4`
  - Plaintext bank accounts, IFSC, UPI, and PAN numbers are never exposed in marketing controllers, service return objects, or logs.
  - Plaintext decryption is restricted solely to Accounts payment vouchers processing.

Audit Status: **PASS** (Test 5.2 passed).

---

## 6. Consent Core Service Audit

### 6.1 Unified Consent Infrastructure
Implemented in [src/modules/hospital/core/consent.core.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/core/consent.core.ts):
- Single source of truth for marketing consent reading and writing.
- Top-level indexed column `patients.marketing_consent` is kept in sync with the `patients.consents` JSON array (`[{ kind: 'marketing', consented: boolean, at: timestamp, source: string }]`).
- Automatic Opt-Out Propagation: When a patient opts out (`optOutPatient`), the service immediately:
  1. Sets `patients.marketing_consent = false`.
  2. Sets `patients.marketing_opt_out_at = now()`.
  3. Propagates `consent_messages = false` across all open leads matching the patient's mobile number.
  4. Flips `participant.consent.messages = false` across all health camps matching the patient's mobile number.
  5. Records an immutable audit log entry.

Audit Status: **PASS** (Tests 6.1, 6.2, 6.3 passed).

---

## 7. Task Hooks Audit

### 7.1 Cross-Module Task Routing
Marketing persona accounts cannot directly mutate clinical, demographic, or financial records. Instead, four standardized task hooks are used:

| Task Type | Triggering Marketing Event | Assigned Role | Target Queue |
| :--- | :--- | :--- | :--- |
| **`referral_correction`** | Partner code missing or misattributed on encounter | `receptionist` | Receptionist Dashboard |
| **`appointment_request`** | Lead requests consultation or camp follow-up due | `receptionist` | Receptionist Dashboard |
| **`commission_query`** | Partner disputes calculated monthly commission voucher | `accountant` | Accounts Dashboard Alerts |
| **`corporate_setup`** | Corporate prospect agreement signed | `hospital_admin` | Admin Setup Queue |

### 7.2 Reception & Accounts Dashboard Integration
- Receptionist Dashboard ([dashboard.service.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/reception/dashboard/dashboard.service.ts)) includes `pendingMarketingTasksCount` and lists `marketingRequests`.
- Accounts Dashboard ([dashboard.service.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/modules/hospital/accounts/dashboard/dashboard.service.ts)) alerts include `pendingCommissionQueriesCount`.

Audit Status: **PASS** (Tests 7.1, 7.2 passed).

---

## 8. Test Execution Results (Phase 1 Test Suite)

```bash
npm test tests/modules/hospital/marketing_phase1.test.ts
```

```
PASS tests/modules/hospital/marketing_phase1.test.ts (8.972 s)
  Marketing Portal - Phase 1 Foundation & Core Infrastructure
    1. Database Schema & 7 New Tables CRUD
      ✓ 1.1 should create and query field_duty_sessions with one open session constraint (37 ms)
      ✓ 1.2 should create and query location_points (73 ms)
      ✓ 1.3 should create and query field_visits with client_ref uniqueness (35 ms)
      ✓ 1.4 should create and query health_camps (6 ms)
      ✓ 1.5 should create and query leads (5 ms)
      ✓ 1.6 should create and query campaigns (9 ms)
      ✓ 1.7 should create and query feedback (22 ms)
    2. Alterations to Existing Tables
      ✓ 2.1 parties: referral_code unique index, payment_enc/last4, and prospect status (17 ms)
      ✓ 2.2 patients: marketing_consent boolean and marketing_opt_out_at (7 ms)
      ✓ 2.3 tasks: accept marketing task types (referral_correction, appointment_request, commission_query, corporate_setup) (12 ms)
      ✓ 2.4 templates: accept marketing category and providerTemplateId (2 ms)
      ✓ 2.5 hospital_settings: accepts marketing section (2 ms)
    3. Numbering Sequences
      ✓ 3.1 should generate numbers for marketing sequences (partner, field_visit, camp, camp_slip, lead, campaign) (33 ms)
    4. Access Control & Entitlement Middleware
      ✓ 4.1 requireModule: allows access when module enabled, blocks when disabled (867 ms)
      ✓ 4.2 requireLiveTrackingEntitlement: returns 403 FEATURE_NOT_IN_PACKAGE if feature missing (20 ms)
      ✓ 4.3 marketingAuthorize: sub-role checks and non-marketing rejection (35 ms)
    5. Serializers & Clinical Privacy Shielding
      ✓ 5.1 serializeReferralOutcome: shields clinical notes, diagnoses, bill lines, initials only (1 ms)
      ✓ 5.2 serializePartner: masks payment credentials (1 ms)
      ✓ 5.3 auditTrackingView: records live map view in audit_logs (8 ms)
    6. Shared Core Consent Service
      ✓ 6.1 getMarketingConsentStatus and setMarketingConsent syncs boolean and json (18 ms)
      ✓ 6.2 optOutPatient propagates to leads and camp participants (27 ms)
      ✓ 6.3 createPatientCore synchronizes marketingConsent boolean from consents (12 ms)
    7. Cross-Portal Task List Hooks
      ✓ 7.1 Receptionist dashboard shows marketing tasks (referral_correction, appointment_request) (35 ms)
      ✓ 7.2 Accounts dashboard shows commission queries in alerts (36 ms)

Test Suites: 1 passed, 1 total
Tests:       24 passed, 24 total
Snapshots:   0 total
Time:        9.093 s
```

---

## 9. Issues Identified & Corrections Implemented

### Issue: System Audit Sentinel UUID Format Error
- **Finding:** In [src/utils/audit.ts](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/src/utils/audit.ts), when background processes or services logged audit actions passing sentinel `'system'` as `userId`, PostgreSQL threw a UUID formatting error: `Inconsistent column data: Error creating UUID, invalid character: expected an optional prefix of urn:uuid: followed by [0-9a-fA-F-], found s at 1`.
- **Root Cause:** `audit_logs.user_id` is a UUID column with a foreign key to `users.id`.
- **Correction:** Normalized sentinel calls in `src/utils/audit.ts` so that `userId: null` and `userRole: 'system'` are passed when `options.userId === 'system'`.
- **Result:** Tested and verified; audit events now write without error.

---

## 10. Final Verification Status
- **Phase 1 Test Suite:** **24 / 24 PASS (100%)**
- **TypeScript Strict Compilation:** **Clean (0 errors)**
- **Remaining Issues:** **None**
- **Phase 1 Implementation Status:** **PASS (Production-Ready)**
