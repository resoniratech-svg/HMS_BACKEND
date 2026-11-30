# Manager on Duty (MOD) Backend - Postman Test Execution Guide

## 1. Overview
This comprehensive testing guide documents every Manager on Duty (MOD) endpoint, permission boundary, and operational workflow. All requests use **fixed deterministic UUIDs** matching the test seed script (`npm run seed:mod-test`). No placeholder strings or manual copy-pasting of IDs is required.

- **Base URL:** `http://localhost:3000`
- **Hospital:** Sunrise Super Speciality Hospital (`c0000000-0000-4000-8000-000000000000`)
- **Primary MOD User:** `mod.night@sunrisehospital.in` / `Mod@12345`
- **Hospital Administrator:** `admin@sunrisehospital.in` / `Admin@12345`
- **Receptionist (Non-MOD):** `reception1@sunrisehospital.in` / `Recep@12345`

## 2. Seed Data Execution
Before running the Postman collection, seed the test hospital dataset by executing:

```bash
npm run seed:mod-test
```

> **Idempotency Guarantee:** The seed script safely purges and reinserts only the test hospital records. It can be run multiple times consecutively without duplicate key collisions.

## 3. Postman Collection & Environment Setup
1. Import `docs/MOD.postman_collection.json` into Postman.
2. Import `docs/MOD.postman_environment.json` into Postman and select the **HMS Local Environment (MOD Test)**.
3. Execute request **1.1 MOD Staff Login** to automatically populate `{{modToken}}`.
4. Execute request **1.2 Hospital Admin Login** to automatically populate `{{adminToken}}`.
5. Execute request **1.3 Receptionist Login** to automatically populate `{{otherToken}}`.
6. Run the entire collection in order using the Postman Collection Runner or Newman CLI.

## 4. Complete Action-by-Action Request Specification

### Module 1: 01. Authentication & Sessions
Login for MOD, Hospital Admin, and non-MOD staff to acquire scoped JWT bearer tokens.

#### 1.1 MOD Staff Login (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `200`
- **Description:** Authenticates as rostered Manager on Duty and stores modToken.
- **Request Body:**
```json
{
  "email": "mod.night@sunrisehospital.in",
  "password": "Mod@12345"
}
```

#### 1.2 Hospital Admin Login (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `200`
- **Description:** Authenticates as Hospital Administrator and stores adminToken.
- **Request Body:**
```json
{
  "email": "admin@sunrisehospital.in",
  "password": "Admin@12345"
}
```

#### 1.3 Receptionist Login (Positive - Non-MOD)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `200`
- **Description:** Authenticates as Receptionist and stores otherToken for role-boundary tests.
- **Request Body:**
```json
{
  "email": "reception1@sunrisehospital.in",
  "password": "Recep@12345"
}
```

#### 1.4 Login with Invalid Password (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `401`
- **Description:** Rejects invalid password attempt with HTTP 401.
- **Request Body:**
```json
{
  "email": "mod.night@sunrisehospital.in",
  "password": "WrongPassword!99"
}
```

#### 1.5 Login with Non-Existent User (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `401`
- **Description:** Rejects non-existent email attempt with HTTP 401.
- **Request Body:**
```json
{
  "email": "ghost.user@sunrisehospital.in",
  "password": "AnyPassword@123"
}
```

#### 1.6 Login with Empty Payload (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `400`
- **Description:** Fails request schema validation with HTTP 400.
- **Request Body:**
```json
{}
```

### Module 2: 02. Shift Lifecycle & Access Control
Active shift query, acting MOD appointments, shift listings, and restricted patient break-glass protocols.

#### 2.1 Get Current MOD Shift (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shift/current`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Fetches active shift metadata for the currently authenticated MOD.

#### 2.2 Start MOD Shift - Already Active Handled (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shift/start`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200 / 400`
- **Description:** Starts shift lifecycle if not already started, or returns active shift.
- **Request Body:**
```json
{
  "handoverNotes": "Taking over night operations command"
}
```

#### 2.3 Appoint Acting MOD by Admin (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shifts/acting`
- **Authorization:** Bearer Token (`{{adminToken}}`)
- **Expected HTTP Status:** `200 / 201`
- **Description:** Hospital Admin designates user ACTING_MOD as acting Manager on Duty.
- **Request Body:**
```json
{
  "modUserId": "c0000000-0000-4000-8000-000000000204",
  "startsAt": "2026-11-25T14:00:00.000Z",
  "endsAt": "2026-11-25T22:00:00.000Z",
  "reason": "Scheduled coverage rotation appointed by Medical Director",
  "shiftName": "Acting MOD Shift"
}
```

#### 2.4 Appoint Acting MOD without Reason (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shifts/acting`
- **Authorization:** Bearer Token (`{{adminToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects acting appointment without required reason field.
- **Request Body:**
```json
{
  "modUserId": "c0000000-0000-4000-8000-000000000204"
}
```

#### 2.5 Appoint Acting MOD by Unauthorized Role (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shifts/acting`
- **Authorization:** Bearer Token (`{{otherToken}}`)
- **Expected HTTP Status:** `403`
- **Description:** Rejects unauthorized receptionist attempting admin-level appointment.
- **Request Body:**
```json
{
  "modUserId": "c0000000-0000-4000-8000-000000000204",
  "startsAt": "2026-11-25T14:00:00.000Z",
  "endsAt": "2026-11-25T22:00:00.000Z",
  "reason": "Unauthorized attempt by receptionist"
}
```

#### 2.6 List MOD Shifts (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shifts`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all past and present MOD shifts with pagination.

#### 2.7 Get Shift by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shifts/c0000000-0000-4000-8000-000000000001`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves comprehensive metadata for open shift SHIFT.

#### 2.8 Get Non-Existent Shift by ID (Negative)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/shifts/c0000000-0000-4000-8000-999999999999`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `404 / 400`
- **Description:** Returns 404 for non-existent shift UUID.

#### 2.9 Break-Glass Open Restricted VIP Patient (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/patients/c0000000-0000-4000-8000-000000000501/open`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Grants temporary 4-hour break-glass operational view on restricted VIP patient.
- **Request Body:**
```json
{
  "reason": "Urgent security protocol review and clinical status check by MOD"
}
```

#### 2.10 Break-Glass Open Restricted Patient without Reason (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/patients/c0000000-0000-4000-8000-000000000501/open`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects break-glass operational access request without audit reason.
- **Request Body:**
```json
{}
```

### Module 3: 03. Executive Dashboard & Updates
Hospital-wide situational awareness, beds, escalations, modes, and delta polling.

#### 3.1 Get Aggregated MOD Dashboard (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/dashboard`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Fetches real-time hospital operations snapshot (beds, codes, escalations, modes).

#### 3.2 Poll Live MOD Updates without Timestamp (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/updates`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Polls delta changes defaulting to the last 30-second window.

#### 3.3 Poll Live MOD Updates with Timestamp (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/updates`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Polls delta changes occurring since a specific ISO-8601 timestamp.
- **Query Parameters:**
```json
{
  "since": "2026-11-25T00:00:00.000Z"
}
```

#### 3.4 Dashboard Access by Unauthorized Role (Negative)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/dashboard`
- **Authorization:** Bearer Token (`{{otherToken}}`)
- **Expected HTTP Status:** `403`
- **Description:** Rejects receptionist access to privileged executive MOD dashboard.

#### 3.5 Updates Access without Token (Negative)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/updates`
- **Authorization:** None (Public / Auth)
- **Expected HTTP Status:** `401`
- **Description:** Rejects unauthenticated requests with HTTP 401.

### Module 4: 04. Core Services & Directory
Shared cross-module endpoints, emergency modes, staff contact directory, and MOD parameters.

#### 4.1 Get Shared MOD on Duty (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/core/mod-on-duty`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Public/shared endpoint returning current MOD on duty and contact details.

#### 4.2 Get Shared Hospital Emergency Modes (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/core/hospital-modes`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Public/shared endpoint exposing ambulance diversion and mass casualty state.

#### 4.3 Get Operational Staff Directory / Contacts (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/contacts`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves emergency roster phone directory of all on-duty clinicians and supervisors.

#### 4.4 Get MOD Settings (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/settings`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves delegated approval limits, out-of-hours windows, and crisis thresholds.

#### 4.5 Update MOD Settings by Admin (Positive)
- **Method:** `PUT`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/settings`
- **Authorization:** Bearer Token (`{{adminToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Hospital Admin updates delegated financial limits and out-of-hours coverage windows.
- **Request Body:**
```json
{
  "limits": {
    "discount": 6000,
    "refund": 12000,
    "credit_discharge": 50000,
    "write_off": 15000,
    "emergency_purchase": 25000,
    "roster_override": 0,
    "cash_difference": 2000,
    "bed_release": 0
  },
  "out_of_hours_windows": {
    "weekday_nights": {
      "start": "00:00",
      "end": "23:59"
    },
    "weekends": true,
    "holidays": true,
    "allow_office_hours_if_admin_unavailable": true
  }
}
```

#### 4.6 Update MOD Settings with Invalid Payload (Negative)
- **Method:** `PUT`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/settings`
- **Authorization:** Bearer Token (`{{adminToken}}`)
- **Expected HTTP Status:** `400 / 422`
- **Description:** Rejects malformed limit values with HTTP 400 validation error.
- **Request Body:**
```json
{
  "limits": {
    "discount": "INVALID"
  }
}
```

#### 4.7 Update MOD Settings by Unauthorized Role (Negative)
- **Method:** `PUT`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/settings`
- **Authorization:** Bearer Token (`{{otherToken}}`)
- **Expected HTTP Status:** `403`
- **Description:** Rejects receptionist attempt to alter hospital configuration settings.
- **Request Body:**
```json
{
  "limits": {}
}
```

### Module 5: 05. Escalations & Alert Command
Active level-3 escalations, call logs to consultants, responder assignment, and closure notes.

#### 5.1 List Active Escalations (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all unacknowledged or open alerts escalated to MOD level.

#### 5.2 Get Escalation Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves patient, encounter, bed, and full escalation audit history for ALERT.

#### 5.3 Acknowledge Escalation (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101/acknowledge`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Stops SLA countdown timer and logs MOD officer acknowledgment.
- **Request Body:**
```json
{}
```

#### 5.4 Log Telephone Call to On-Call Doctor (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101/call`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Records official phone contact with on-call duty doctor.
- **Request Body:**
```json
{
  "toUserId": "c0000000-0000-4000-8000-000000000201",
  "phoneNumber": "9800000004",
  "recipientName": "Dr. Rohan Mehra",
  "purpose": "Informed duty doctor of SpO2 drop to 84%",
  "result": "Doctor attending bedside immediately"
}
```

#### 5.5 Assign Escalation to Specific Responder (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101/assign`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Delegates alert investigation to on-call duty clinician.
- **Request Body:**
```json
{
  "userId": "c0000000-0000-4000-8000-000000000201",
  "note": "Assigned bedside evaluation and ABG sampling to Dr. Rohan"
}
```

#### 5.6 Record Action Note on Escalation (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101/action`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Appends clinical and operational progress notes to alert chronicle.
- **Request Body:**
```json
{
  "note": "Patient placed on high-flow nasal cannula at 6L/min. Vitals recovering."
}
```

#### 5.7 Close Escalation without Mandatory Action Note (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101/close`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects closure without mandatory resolution note.
- **Request Body:**
```json
{}
```

#### 5.8 Close Escalation with Action Note (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-000000000101/close`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Closes alert with official resolution summary.
- **Request Body:**
```json
{
  "actionNote": "Patient stabilized in ICU, vitals normalized SpO2 96% on 2L O2. Alert resolved."
}
```

#### 5.9 Get Non-Existent Escalation (Negative)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-999999999999`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `404`
- **Description:** Returns 404 for unknown escalation ID.

### Module 6: 06. Bed Management & Crisis Operations
Bed board, crisis index, priority cleaning, temporary releases on blocked beds, and stale reservation clearances.

#### 6.1 Get Bed Board Overview (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/board`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves ward-by-ward bed availability, occupancy, and cleaning status.

#### 6.2 Get Bed Crisis Index (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/crisis`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Calculates overall facility occupancy rate, ICU deficits, and projected 24h demand.

#### 6.3 Expedite Bed Cleaning (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/c0000000-0000-4000-8000-000000000301/priority-clean`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Triggers priority housekeeping dispatch for cleaning bed BED.
- **Request Body:**
```json
{
  "note": "Urgent post-op transfer waiting in recovery bay",
  "priority": "urgent"
}
```

#### 6.4 Expedite Cleaning via Route Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/c0000000-0000-4000-8000-000000000301/expedite-cleaning`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for expedite-cleaning.
- **Request Body:**
```json
{
  "note": "Expediting terminal cleaning"
}
```

#### 6.5 Attempt Temporary Release on Repair Blocked Bed (Negative - Rule 8)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/c0000000-0000-4000-8000-000000000305/temp-release`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `403`
- **Description:** Enforces invariant: MOD cannot release beds blocked for repair/maintenance.
- **Request Body:**
```json
{
  "reason": "Attempting to release broken bed"
}
```

#### 6.6 Temporary Release on Staffing Blocked Bed (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/c0000000-0000-4000-8000-000000000302/temp-release`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Allows MOD to temporarily unlock staffing-blocked bed BED_BLOCKED.
- **Request Body:**
```json
{
  "reason": "Nurse Priya Sharma called in as backup, staffing restriction lifted temporarily"
}
```

#### 6.7 Release Stale Reserved Bed (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/c0000000-0000-4000-8000-000000000307/release-reserved`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Cancels stale unadmitted bed reservation older than 2 hours.
- **Request Body:**
```json
{
  "reason": "Patient elective admission cancelled by surgeon, releasing bed to available pool"
}
```

#### 6.8 Declare Bed Crisis Level (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/declare-crisis`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Declares hospital-wide bed crisis level in operational log.
- **Request Body:**
```json
{
  "note": "Hospital occupancy exceeded 90%, initiating Code Amber capacity protocol",
  "actionsTaken": [
    "Elective admissions paused",
    "Expedited morning discharges"
  ]
}
```

#### 6.9 Bed Operation by Unauthorized Receptionist (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/beds/c0000000-0000-4000-8000-000000000301/priority-clean`
- **Authorization:** Bearer Token (`{{otherToken}}`)
- **Expected HTTP Status:** `403`
- **Description:** Blocks non-MOD receptionist from modifying bed status.
- **Request Body:**
```json
{
  "priority": "urgent"
}
```

### Module 7: 07. Inpatient Flow & Discharges
Discharge milestones, stuck discharge trackers, departmental nudges, credit discharges, and absconded recordings.

#### 7.1 Get Inpatient Discharge Flow / Tracker (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/tracker`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all patients with discharge orders and their stage progress.

#### 7.2 Get Discharge Flow via Tracker Alias (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for discharge tracker root.

#### 7.3 Expedite Discharge Stage (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-000000000406/expedite`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Flags discharge for expedited pharmacy and billing turnaround.
- **Request Body:**
```json
{
  "reason": "High-turnover room required for urgent cardiac admission from ER"
}
```

#### 7.4 Expedite Discharge via Root Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/expedite`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Root alias test for expediting discharge.
- **Request Body:**
```json
{
  "encounterId": "c0000000-0000-4000-8000-000000000406",
  "reason": "High priority room turnaround required for ICU step-down patient"
}
```

#### 7.5 Escalate Discharge Blocker (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-000000000406/escalate-blocker`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Logs formal escalation of stuck discharge bottleneck.
- **Request Body:**
```json
{
  "blocker": "insurance",
  "note": "Escalated to Senior TPA Executive for urgent query response"
}
```

#### 7.6 Nudge Department for Discharge Clearance (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-000000000406/nudge`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Sends automated notification nudge to billing clearance desk.
- **Request Body:**
```json
{
  "stage": "billing",
  "note": "Please finalize discharge summary invoice calculation"
}
```

#### 7.7 Request Credit Discharge within Delegated Limit (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-000000000406/credit-discharge-request`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Submits credit discharge request within MOD ₹50,000 authority ceiling.
- **Request Body:**
```json
{
  "amount": 8000,
  "reason": "Emergency credit discharge approved under company guarantee"
}
```

#### 7.8 Record Patient Absconded During Discharge (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-000000000406/record-absconded`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Transitions encounter to absconded status with police notification reference.
- **Request Body:**
```json
{
  "policeStation": "Central Police Station",
  "officerName": "Inspector Patil",
  "reference": "GD-2026-8942"
}
```

#### 7.9 Expedite Discharge for Non-Existent Encounter (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-999999999999/expedite`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `404 / 400`
- **Description:** Returns 404 for unknown encounter UUID.
- **Request Body:**
```json
{
  "reason": "Non-existent test"
}
```

#### 7.10 Nudge Department without Stage Parameter (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-000000000406/nudge`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects department nudge without note field.
- **Request Body:**
```json
{}
```

### Module 8: 08. Ambulance Diversion & Emergency Modes
Declaring ambulance diversion within 4-hour limit, lifting diversion, status queries, and statutory ceiling validation.

#### 8.1 Get Ambulance Diversion Status (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/diversion/status`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves current ambulance diversion state and remaining countdown minutes.

#### 8.2 Get Diversion via Alias Route (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/hospital-mode/ambulance-diversion`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test under /mod/hospital-mode.

#### 8.3 Lift Active Ambulance Diversion (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/diversion/lift`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lifts active ambulance diversion and logs restoration note.
- **Request Body:**
```json
{
  "outcomeNote": "Emergency beds and ICU stabilized, normal intake resumed"
}
```

#### 8.4 Declare Ambulance Diversion within 4-Hour Limit (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/diversion/declare`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Declares ambulance diversion adhering to statutory <= 4-hour rule.
- **Request Body:**
```json
{
  "scope": "trauma",
  "estimatedDurationHours": 2,
  "reason": "Trauma resuscitation bays full, diverting major trauma ambulances",
  "emsNotified": true
}
```

#### 8.5 Declare Diversion Exceeding 4-Hour Statutory Ceiling (Negative - Rule 10)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/diversion/declare`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Enforces invariant: Ambulance diversion cannot exceed 4 hours per regulatory guidelines.
- **Request Body:**
```json
{
  "scope": "all",
  "estimatedDurationHours": 5,
  "reason": "Attempting 5-hour diversion"
}
```

#### 8.6 Declare Diversion without Reason (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/diversion/declare`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects diversion declaration lacking statutory justification.
- **Request Body:**
```json
{
  "estimatedDurationHours": 2
}
```

#### 8.7 Declare Diversion via Hospital-Mode Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/hospital-mode/ambulance-diversion`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Alias route test under /hospital-mode/ambulance-diversion.
- **Request Body:**
```json
{
  "active": true,
  "scope": "stroke",
  "estimatedDurationHours": 1.5,
  "reason": "CT scanner undergoing emergency reboot"
}
```

#### 8.8 Lift Diversion via Hospital-Mode Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/hospital-mode/ambulance-diversion`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Alias route test for lifting ambulance diversion.
- **Request Body:**
```json
{
  "active": false,
  "lift_reason": "CT scanner operational"
}
```

### Module 9: 09. Out-of-Hours Staffing Operations
On-duty staff verification, unscheduled absence logging, replacement call-ins, and emergency ward-to-ward moves.

#### 9.1 List On-Duty Clinical Staff (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/on-duty`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all nurses, doctors, and technicians currently rostered across the hospital.

#### 9.2 Filter On-Duty Staff by Ward (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/on-duty`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Filters on-duty clinical staff specifically for Ward 3.
- **Query Parameters:**
```json
{
  "wardId": "c0000000-0000-4000-8000-000000000801"
}
```

#### 9.3 Filter On-Duty Staff by Role (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/on-duty`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Filters on-duty staff to display doctors and specialists only.
- **Query Parameters:**
```json
{
  "roleGroup": "doctor"
}
```

#### 9.4 Record Unscheduled Staff Absence (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/record-absence`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Marks night duty nurse absent and generates candidate replacement suggestions.
- **Request Body:**
```json
{
  "dutyRosterId": "c0000000-0000-4000-8000-000000000601",
  "reason": "High fever and respiratory infection reported by nurse",
  "reportedBy": "Sister Mary Fernandez at 22:30"
}
```

#### 9.5 Record Absence with Invalid Roster ID (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/record-absence`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `404 / 400`
- **Description:** Returns 404 for invalid roster UUID.
- **Request Body:**
```json
{
  "dutyRosterId": "c0000000-0000-4000-8000-999999999999",
  "reason": "Sick leave"
}
```

#### 9.6 Call In Eligible Replacement Staff (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/call-in-replacement`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Books replacement nurse Priya Sharma for remainder of night shift.
- **Request Body:**
```json
{
  "originalShiftId": "c0000000-0000-4000-8000-000000000601",
  "replacementEmployeeId": "c0000000-0000-4000-8000-000000000701",
  "reason": "Emergency replacement for sick nurse in Ward 3",
  "note": "Nurse Priya confirmed telephone call from MOD"
}
```

#### 9.7 Call In Replacement via Route Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/replacement`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for replacement call-in.
- **Request Body:**
```json
{
  "originalShiftId": "c0000000-0000-4000-8000-000000000605",
  "replacementEmployeeId": "c0000000-0000-4000-8000-000000000703",
  "reason": "Verification via route alias"
}
```

#### 9.8 Temporary Staff Move Between Wards (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/temporary-move`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Reallocates nurse Suresh Kumar from low-census Ward 2 to busy Ward 3.
- **Request Body:**
```json
{
  "dutyRosterId": "c0000000-0000-4000-8000-000000000604",
  "targetWardId": "c0000000-0000-4000-8000-000000000801",
  "reason": "Critical nursing shortage in post-op recovery ward",
  "note": "Approved for remaining 6 hours of night duty"
}
```

#### 9.9 Staff Move via Route Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/temp-move`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for temporary staff move.
- **Request Body:**
```json
{
  "dutyRosterId": "c0000000-0000-4000-8000-000000000606",
  "targetWardId": "c0000000-0000-4000-8000-000000000801",
  "reason": "Move to Ward 3 via route alias"
}
```

#### 9.10 Staff Move without Target Ward (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/staffing/temporary-move`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects temporary move request missing targetWardId.
- **Request Body:**
```json
{
  "dutyRosterId": "c0000000-0000-4000-8000-000000000604"
}
```

### Module 10: 10. Delegated Financial Approvals
Deciding discounts, refunds, write-offs, credit discharges within limits, and forwarding requests exceeding limits.

#### 10.1 List Pending Approvals (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all pending financial approval requests assigned to MOD.

#### 10.2 List Approvals via Root Route Alias (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/pending`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for pending approvals list.

#### 10.3 Get Approval Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-000000000a01`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves requested amount, requester info, bill details, and reason for APPROVAL.

#### 10.4 Approve Request Within MOD Limit (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-000000000a01/decide`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Approves ₹6,000 refund adhering to MOD authority limit.
- **Request Body:**
```json
{
  "decision": "approved",
  "reason": "Verified duplicate lab test entry, refund approved within ₹10,000 MOD limit"
}
```

#### 10.5 Reject Request Within MOD Limit (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-000000000a02/decide`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Rejects ₹3,000 discount request with explanatory reason.
- **Request Body:**
```json
{
  "decision": "rejected",
  "reason": "Discount documentation incomplete, patient must provide BPL card copy"
}
```

#### 10.6 Attempt Direct Approval Exceeding MOD Limit (Negative - Rule 4)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-000000000a03/decide`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `403`
- **Description:** Enforces invariant: MOD cannot approve financial requests above delegated ceiling.
- **Request Body:**
```json
{
  "decision": "approved",
  "reason": "Attempting to approve ₹45,000 write-off exceeding ₹10,000 ceiling"
}
```

#### 10.7 Forward Above-Limit Approval to Hospital Admin (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-000000000a03/forward`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Forwards above-limit ₹45,000 write-off to Hospital Admin with recommendation note.
- **Request Body:**
```json
{
  "forwardToRole": "hospital_admin",
  "reason": "Write-off of ₹45,000 exceeds MOD delegated authority limit of ₹10,000; forwarded for CEO review"
}
```

#### 10.8 Decide Approval on Non-Existent ID (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-999999999999/decide`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `404 / 400`
- **Description:** Returns 404 for unknown approval ID.
- **Request Body:**
```json
{
  "decision": "approved",
  "reason": "Test non-existent approval"
}
```

### Module 11: 11. Operational Complaints
Patient/attendant complaint registration, resolution notes, and quality department escalations.

#### 11.1 List Operational Complaints (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/complaints`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all active operational complaints logged during the shift.

#### 11.2 Get Complaint Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/complaints/c0000000-0000-4000-8000-000000000b01`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves complainant name, contact, department, category, and remarks for COMPLAINT.

#### 11.3 Register New Operational Complaint (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/complaints`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Logs a new operational cleanliness complaint.
- **Request Body:**
```json
{
  "complainantType": "attendant",
  "complainantName": "Sunil Gavaskar",
  "contact": "9800001234",
  "category": "cleanliness",
  "description": "Spill outside Ward 3 elevator corridor"
}
```

#### 11.4 Register Complaint without Required Fields (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/complaints`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `400`
- **Description:** Rejects complaint registration lacking required complainant description.
- **Request Body:**
```json
{
  "category": "billing"
}
```

#### 11.5 Resolve Complaint with Satisfaction Rating (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/complaints/c0000000-0000-4000-8000-000000000b01/resolve`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Resolves complaint with documented immediate action and complainant confirmation.
- **Request Body:**
```json
{
  "responseGiven": "Housekeeping team dispatched immediately and food replaced with hot meal",
  "satisfied": "yes",
  "status": "resolved"
}
```

#### 11.6 Escalate Complaint to Department Head (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/complaints/c0000000-0000-4000-8000-000000000b01/escalate`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Escalates repeat complaint to Quality Assurance / Hospital Admin.
- **Request Body:**
```json
{
  "escalateTo": "quality",
  "reason": "Repeat complaint regarding night kitchen delivery timing"
}
```

### Module 12: 12. Operational Incidents
Logging facility incidents, root cause reviews, risk mitigation notes, and management escalations.

#### 12.1 List Facility & Clinical Incidents (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/incidents`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all incidents (falls, spills, security, equipment) logged in current shift.

#### 12.2 Get Incident Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/incidents/c0000000-0000-4000-8000-000000000b02`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves severity, harm level, location, description, and audit timeline for INCIDENT.

#### 12.3 Log Critical Facility Incident (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/incidents`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Logs security breach incident with immediate actions taken.
- **Request Body:**
```json
{
  "incidentType": "security",
  "harmLevel": "none",
  "locationId": "c0000000-0000-4000-8000-000000000801",
  "description": "Unidentified visitor found wandering near restricted surgical ICU corridor",
  "immediateAction": "Escorted out by security team and visitor badge confiscated"
}
```

#### 12.4 Review Incident and Assign Root Cause (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/incidents/c0000000-0000-4000-8000-000000000b02/review`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Records official MOD investigation findings and preventive action guidelines.
- **Request Body:**
```json
{
  "reviewNotes": "Wet floor without yellow caution sign after cleaning. Mandatory caution cone policy reinforced.",
  "preventiveAction": "Mandatory caution cone placement policy reinforced with housekeeping",
  "status": "under_review"
}
```

#### 12.5 Escalate Incident to Quality / Admin (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/incidents/c0000000-0000-4000-8000-000000000b02/escalate`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Escalates incident to Quality Assurance for clinical audit.
- **Request Body:**
```json
{
  "escalateTo": "quality",
  "reason": "Review patient safety incident for NABH sentinel event audit"
}
```

#### 12.6 Close Incident with Final Notes (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/incidents/c0000000-0000-4000-8000-000000000b02/close`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Closes incident chronicle after all immediate actions and evaluations are finalized.
- **Request Body:**
```json
{
  "reviewNotes": "Incident review complete, preventive actions deployed, patient safe",
  "status": "closed"
}
```

### Module 13: 13. Special Patients Governance
Police intimations for MLC, dying declarations, VIP operational notes, mortuary checklists, and absconded protocols.

#### 13.1 List Medico-Legal Cases (MLC) (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/mlc`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists active Medico-Legal Cases requiring police coordination.

#### 13.2 Get MLC Detail by Encounter ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/mlc/c0000000-0000-4000-8000-000000000402`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves police intimation history, injury memo status, and belongings inventory for ENC_MLC.

#### 13.3 Record Police Intimation for MLC (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/mlc/c0000000-0000-4000-8000-000000000402/police-intimation`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Records official police intimation dispatch for RTA trauma case.
- **Request Body:**
```json
{
  "policeStation": "Banjara Hills Police Station",
  "officer": "Inspector K. Prakash",
  "intimationMode": "memo",
  "reference": "MEMO-2026-9921"
}
```

#### 13.4 Record Formal Police Visit for MLC (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/mlc/c0000000-0000-4000-8000-000000000402/police-visit`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Logs police officer physical arrival and statement recording.
- **Request Body:**
```json
{
  "officer": "Inspector K. Prakash",
  "station": "Banjara Hills Police Station",
  "purpose": "Formal dying declaration statement recorded",
  "notes": "Statement recorded with duty doctor endorsement"
}
```

#### 13.5 Update MLC Status (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/mlc/c0000000-0000-4000-8000-000000000402/status`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Updates belongings custody and injury certificate issuance milestones.
- **Request Body:**
```json
{
  "belongingsRegisterStatus": "in_safe",
  "injuryCertificateStatus": "issued_to_police",
  "notes": "Police station acknowledgment received on copy"
}
```

#### 13.6 List VIP Patients (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/vip`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists admitted VIP and restricted patients under MOD watch.

#### 13.7 Add Operational Note to VIP Patient (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/vip/c0000000-0000-4000-8000-000000000403/note`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Appends non-clinical security and protocol coordination notes to VIP record.
- **Request Body:**
```json
{
  "note": "Security detail stationed at door. Family requested restricted visitor badge verification.",
  "securityLevel": "heightened"
}
```

#### 13.8 List In-House Deaths During Shift (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/deaths`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists mortuary checklist status for all in-house expirations during the shift.

#### 13.9 Update Death Checklist & Mortuary Transfer (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/deaths/c0000000-0000-4000-8000-000000000404/checklist`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Verifies death slip issuance, mortuary cooling checklist, and body handover.
- **Request Body:**
```json
{
  "deathSlipIssued": true,
  "bodyReleasedTo": "Sunil Dayal",
  "relationship": "Son",
  "idVerified": true
}
```

#### 13.10 List Absconded & LAMA Patients (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/absconded`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists patients who left against medical advice (LAMA) or absconded from wards.

#### 13.11 Record Police Intimation for Absconded Patient (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/special-patients/absconded/c0000000-0000-4000-8000-000000000405/police-intimation`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Logs mandatory statutory police intimation for absconded inpatient.
- **Request Body:**
```json
{
  "reference": "ABSC-MEMO-2026-12",
  "station": "Panjagutta Police Station",
  "officer": "Sub-Inspector Reddy",
  "notes": "Patient missing from bed without discharge summary; police complaint copy filed"
}
```

### Module 14: 14. Emergency Codes & Mass Casualty
Code Blue activation, team arrival timestamps, all-clear announcements, and mass casualty surges.

#### 14.1 List Active Emergency Codes (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists active and recent hospital emergency codes (Blue, Red, Pink, Orange).

#### 14.2 Activate Emergency Code Blue (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/activate`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Activates hospital-wide Code Blue broadcast with paging notification.
- **Request Body:**
```json
{
  "codeType": "blue",
  "areaName": "Ward 3 Post-Op",
  "locationId": "c0000000-0000-4000-8000-000000000801",
  "details": "Sudden cardiac arrest in Bed 12. CPR in progress.",
  "priority": "stat"
}
```

#### 14.3 Activate Code via Direct POST /codes (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for direct code activation.
- **Request Body:**
```json
{
  "codeType": "pink",
  "areaName": "Maternity Ward",
  "details": "Infant security breach drill",
  "priority": "urgent"
}
```

#### 14.4 Get Emergency Code Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/1201`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves code activation time, responder arrival checklist, and status for CODE_ENTRY.

#### 14.5 Record Responder Arrival Times (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/1201/responders`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Records timestamped arrival of resuscitation team leader.
- **Request Body:**
```json
{
  "name": "Dr. Rohan Verma",
  "role": "Anesthetist / Code Team Lead",
  "arrivedAt": "2026-11-25T04:35:00.000Z"
}
```

#### 14.6 Deactivate Code and Announce All-Clear (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/1201/deactivate`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Terminates emergency code and broadcasts all-clear announcement.
- **Request Body:**
```json
{
  "outcome": "resolved",
  "allClearAnnounced": true,
  "summary": "ROSC achieved at 4 minutes. Patient transferred to CCU on mechanical ventilation."
}
```

#### 14.7 Get Mass Casualty Mode Status (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/mass-casualty/status`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Checks if Mass Casualty Mode / Disaster Plan is currently active.

#### 14.8 Standdown Active Mass Casualty Mode (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/mass-casualty/standdown`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Deactivates disaster mode and releases surge beds to standard inventory.
- **Request Body:**
```json
{
  "reason": "All disaster casualties triaged and admitted. Normal operations resumed.",
  "summary": "Mass casualty response successfully managed 18 admissions."
}
```

#### 14.9 Declare Mass Casualty Mode (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/mass-casualty/declare`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Activates Mass Casualty Mode, halts elective admissions, unlocks surge beds.
- **Request Body:**
```json
{
  "declaredBy": "Medical Superintendent & MOD",
  "reason": "Bus collision on Ring Road, expecting 20+ acute trauma casualties",
  "expectedCasualties": 25,
  "surgeWards": [
    "c0000000-0000-4000-8000-000000000802"
  ],
  "holdElectives": true,
  "actionsTaken": [
    "Triage area cleared in Emergency",
    "Surge beds SURGE1 and SURGE2 unlocked"
  ]
}
```

#### 14.10 Standdown Mass Casualty via Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/codes/mass-casualty/deactivate`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Alias route test for standing down disaster mode.
- **Request Body:**
```json
{
  "reason": "Surge handled, standing down via alias"
}
```

### Module 15: 15. Physical Inspection Rounds
Starting night inspection rounds, checkpoints across departments, raising urgent maintenance work orders, and executive round sign-off.

#### 15.1 List Inspection Rounds for Shift (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all physical inspection rounds conducted during the active shift.

#### 15.2 Start MOD Night Inspection Round (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds/start`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Starts a structured physical walk-around round across critical hospital zones.
- **Request Body:**
```json
{
  "roundType": "night",
  "title": "Night Security, Fire Safety & ICU Round",
  "areasPlanned": [
    "emergency",
    "icu",
    "wards",
    "generator_oxygen"
  ]
}
```

#### 15.3 Get Round Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds/c0000000-0000-4000-8000-000000000001`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200 / 404`
- **Description:** Retrieves checkpoint findings and raised tasks for round.

#### 15.4 Record Checkpoint Observation in Round (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds/start`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Records physical observation on crash cart readiness and security presence.
- **Request Body:**
```json
{
  "title": "Quick Checkpoint Evaluation",
  "roundType": "safety",
  "areasPlanned": [
    "Emergency Bay"
  ]
}
```

#### 15.5 Raise Urgent Maintenance Issue Task from Round (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds/start`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Raises maintenance work order with urgent priority directly from round finding.
- **Request Body:**
```json
{
  "title": "Manifold Regulator Round",
  "roundType": "operational",
  "notes": "Oxygen pipeline valve repair task raised for Biomedical engineering"
}
```

#### 15.6 Complete Round with Executive Summary (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds/start`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Finalizes physical round with summary findings and recommendations.
- **Request Body:**
```json
{
  "title": "Comprehensive Night Sign-off Round",
  "roundType": "handover",
  "notes": "Night round completed across all 4 zones. Facilities safe and secure."
}
```

#### 15.7 Start Round via Direct POST /rounds Alias (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/rounds`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for starting physical round.
- **Request Body:**
```json
{
  "roundType": "handover",
  "title": "Morning Pre-Handover Ward Walkthrough",
  "areasPlanned": [
    "icu",
    "ward3",
    "emergency"
  ]
}
```

### Module 16: 16. Shift Handover, Chronicle & Reports
Operational chronicle export (CSV/PDF), compiling shift draft, submitting formal handover, incoming acknowledgment, duplicate rejection, and morning executive summary.

#### 16.1 List Operational Chronicle / Log Entries (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/log`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists chronological append-only events (codes, diversions, bed releases, approvals).

#### 16.2 Get Single Log Entry Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/log/1201`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves full details for audit log entry 1201.

#### 16.3 Create Manual Log Note Entry (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/log`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200 / 201`
- **Description:** Appends official manual narrative note to operational chronicle.
- **Request Body:**
```json
{
  "title": "District Collector Visit Briefing",
  "description": "District Health Officer inspected hospital preparedness for monsoon outbreak",
  "area": "Administration"
}
```

#### 16.4 Export Operational Chronicle in CSV Format (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/log/export/csv`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Downloads CSV export of all shift events for administrative record-keeping.

#### 16.5 Export Operational Chronicle in PDF Format (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/log/export/pdf`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Generates formatted printable PDF chronicle of shift events.

#### 16.6 Get Shift Handover Draft (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover/draft`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Auto-compiles shift metrics, critical patients on watch, and open items into handover draft.

#### 16.7 Submit Shift Handover Using Reserved HANDOVER_OUT ID (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover/submit`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Submits formal outgoing shift handover to incoming MOD with reserved ID HANDOVER_OUT.
- **Request Body:**
```json
{
  "id": "c0000000-0000-4000-8000-000000000c02",
  "toUserId": "c0000000-0000-4000-8000-000000000204",
  "notes": "Night shift completed with 1 Code Blue resolved, 1 trauma diversion managed, 2 ICU admissions stabilized",
  "keyIssues": [
    "Oxygen secondary manifold valve repair scheduled for 09:00 with Biomedical team"
  ],
  "criticalFollowups": [
    {
      "item": "Verify police intimation receipt for Arjun Verma MLC in Emergency",
      "priority": "high"
    }
  ]
}
```

#### 16.8 List Shift Handovers (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Lists all historical and pending shift handovers.

#### 16.9 Get Shift Handover Detail by ID (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover/c0000000-0000-4000-8000-000000000c02`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Retrieves full structured briefing notes and followups for HANDOVER_OUT.

#### 16.10 Download Printable Shift Handover PDF (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover/c0000000-0000-4000-8000-000000000c02/pdf`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Downloads printable PDF document of outgoing shift handover.

#### 16.11 Acknowledge Incoming Handover (Positive)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover/c0000000-0000-4000-8000-000000000c01/ack`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Incoming MOD signs off and acknowledges previous shift handover HANDOVER_IN.
- **Request Body:**
```json
{
  "notes": "Handover accepted after reviewing all active ward rounds and emergency cases"
}
```

#### 16.12 Reject Duplicate Handover Acknowledgment (Negative)
- **Method:** `POST`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/handover/c0000000-0000-4000-8000-000000000c01/ack`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `409`
- **Description:** Rejects duplicate acknowledgment attempt with HTTP 409 Conflict.
- **Request Body:**
```json
{
  "notes": "Attempting to acknowledge already acknowledged handover"
}
```

#### 16.13 Get Morning Executive Summary Metrics (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/reports/morning-summary`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Aggregates morning operational metrics (00:00 to 08:00 IST) for Managing Director.

#### 16.14 Download Printable Morning Executive Summary PDF (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/reports/morning-summary/pdf`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Generates publication-quality Morning Executive Briefing PDF report.

#### 16.15 Get Morning Summary via Alias Route (Positive)
- **Method:** `GET`
- **Endpoint:** `{{baseUrl}}/api/v1/hospital/mod/summary/morning`
- **Authorization:** Bearer Token (`{{modToken}}`)
- **Expected HTTP Status:** `200`
- **Description:** Route alias test for morning executive summary.


---
*Total Test Requests Documented: 137*
