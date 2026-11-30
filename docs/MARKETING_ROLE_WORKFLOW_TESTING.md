# MARKETER ROLE: COMPLETE WORKFLOW TESTING MANUAL (WF-MKT-001 TO WF-MKT-011)

This document specifies the end-to-end execution sequences for all business workflows authorized for the Marketer role. When a workflow transitions work across departments, the receiving role's verification is explicitly documented.

---

## WF-MKT-001: Partner Creation -> Referral Code -> QR Card -> Referral Tracking

**Participating Roles:**
- Primary: `marketing` (PRO / Referral Coordinator)
- Receiving: `receptionist` (Registration Clerk)

### Step 1: Marketer Checks Duplicate
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners/duplicate-check`
- **JSON:** `{"mobile": "9848099887", "name": "Dr. Suresh Varma", "village": "Shadnagar"}`
- **Expected Status:** `200 OK`

### Step 2: Marketer Registers Partner
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners`
- **JSON:**
  ```json
  {
    "name": "Dr. Suresh Varma Clinic",
    "partnerType": "rmp",
    "clinicName": "Varma First Care",
    "mobile": "9848099887",
    "assignedExecutiveUserId": "c0000000-0000-4000-8000-000000000114"
  }
  ```
- **Expected Status:** `201 Created`

### Step 3: Marketer Downloads Referral Card PDF
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/card-pdf`
- **Expected Status:** `200 OK`

### Step 4 (Receiving Role Hand-off): Receptionist Matches Referral
- *Role Switch:* Switch token to Receptionist.
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/match`
- **JSON:** `{"patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54", "encounterId": "025ffdaf-9176-4bcc-9a2b-85ed34ae645c", "partnerId": "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec"}`
- **Expected Status:** `200 OK`

### Step 5: Marketer Verifies Referral Tracking
- *Role Switch:* Switch token back to Marketer.
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/tracking`
- **Expected Status:** `200 OK`

---

## WF-MKT-002: Consent -> My Day -> Start Duty -> GPS -> Check-in -> Photo Upload -> Offline Sync
1. Marketer submits tracking consent (`POST /my-day/consent`).
2. Marketer starts field duty (`POST /my-day/start`).
3. Marketer streams GPS coordinates (`POST /tracking/points`).
4. Marketer performs clinic arrival check-in (`POST /visits/visit-2026-c0000000-0000-4000-8000-000000000001/arrival`).
5. Marketer uploads clinic visit photo (`POST /visits/visit-2026-c0000000-0000-4000-8000-000000000001/photo`).
6. Marketer completes visit discussion notes (`POST /visits/visit-2026-c0000000-0000-4000-8000-000000000001/complete`).
7. Marketer ends duty session with day summary (`POST /my-day/end`).

---

## WF-MKT-003: Health Camp Creation -> Approval Submission -> Participant Registration -> Referral Slip
1. Marketer creates health camp proposal (`POST /camps`).
2. Receiving Role Hand-off: Marketing Manager approves step 1; Hospital Admin approves step 2 (`POST /camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval`).
3. Marketer registers camp participant (`POST /camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants`).
4. Marketer downloads camp referral slip PDF (`GET /camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants/lead-2026-c0000000-0000-4000-8000-000000000001/referral-slip`).

---

## WF-MKT-004: Camp Expense -> Accounts Draft Payment -> Marketer Verification
1. Marketer submits camp expense (`POST /camps/camp-2026-c0000000-0000-4000-8000-000000000001/expenses`).
2. System automatically generates draft payment task for Accounts.
3. Receiving Role Hand-off: Accounts verifies voucher in Accounts Ledger.
4. Marketer confirms expense status updated to processed in camp budget details (`GET /camps/camp-2026-c0000000-0000-4000-8000-000000000001`).

---

## WF-MKT-005: Lead Creation -> Lead Update -> Reception Appointment Request -> Verification
1. Marketer logs prospect lead (`POST /leads`).
2. Marketer updates lead interest (`PATCH /leads/lead-2026-c0000000-0000-4000-8000-000000000001`).
3. Marketer raises appointment request task to Reception (`POST /leads/lead-2026-c0000000-0000-4000-8000-000000000001/appointment-request`).
4. Receiving Role Hand-off: Receptionist schedules encounter in OPD Queue.
5. Marketer tracks lead status transitioned to `converted` (`GET /leads/lead-2026-c0000000-0000-4000-8000-000000000001`).

---

## WF-MKT-006: Partner Commission Viewing -> Statement PDF -> Accounts Query
1. Marketer reviews calculated commission records with NMC statutory warning (`GET /commissions/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec`).
2. Marketer downloads monthly commission PDF statement (`GET /commissions/statements/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/pdf`).
3. Marketer raises commission discrepancy query task to Accounts (`POST /commissions/queries`).

---

## WF-MKT-007: Corporate Prospect -> Agreement Submission -> Admin Setup Task
1. Marketer logs corporate account in pipeline (`POST /corporate`).
2. Marketer uploads signed corporate agreement (`POST /corporate/c0000000-0000-4000-8000-000000000922/signed`).
3. System triggers automated `corporate_setup` task to Hospital Admin.
4. Marketer views shielded corporate utilization stats (`GET /corporate/c0000000-0000-4000-8000-000000000922/utilization`).

---

## WF-MKT-008: Promotional Campaign -> Consent Validation -> Audience Selection -> Scheduling
1. Marketer drafts promotional campaign (`POST /campaigns`).
2. Marketer checks eligible audience with quiet-hours & frequency cap suppression (`GET /campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/estimate-audience`).
3. Marketer schedules campaign dispatch (`POST /campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch`).

---

## WF-MKT-009: Feedback Submission -> Rating <= 2 -> MOD Incident Escalation
1. Marketer generates single-use signed feedback token (`POST /feedback/generate-token`).
2. Public Patient submits low rating (<= 2) via token.
3. System automatically escalates urgent incident to Manager on Duty.
4. Marketer reviews customer feedback list (`GET /feedback`).

---

## WF-MKT-010: STOP Webhook -> Opt-out -> Future Promotional Suppression
1. Patient replies STOP to promotional SMS (`POST /opt-out/webhook`).
2. System registers instant opt-out.
3. Marketer audience estimation excludes opted-out mobile number from all subsequent campaigns.

---

## WF-MKT-011: Marketing Dashboard -> Reports -> Date Filtering -> Excel Export
1. Marketer opens dashboard KPIs (`GET /dashboard`).
2. Marketer streams delta polling updates (`GET /dashboard/updates?since=...`).
3. Marketer queries Partner Realization Report (`GET /reports/partner-realization`).
4. Marketer exports report to Excel (.xlsx) (`GET /reports/partner-realization/export`).
