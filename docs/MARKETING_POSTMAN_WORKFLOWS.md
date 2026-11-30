# MARKETING PORTAL: 10 CROSS-MODULE & CROSS-ROLE WORKFLOWS (WF-001 TO WF-010)

This document provides the exact end-to-end operational execution order across all 7 Marketing phases.

---

## WF-001: Partner Onboarding -> Referral Code -> QR Card -> Patient Referral Matching -> Tracking

**Participating Roles:** `marketing` (PRO), `marketing` (Referral Coordinator), `receptionist` (Registration Clerk)

### Step 1: PRO Checks Duplicate Partner
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners/duplicate-check`
- **Headers:**
  ```text
  Content-Type: application/json
  Authorization: Bearer {{proToken}}
  ```
- **JSON:**
  ```json
  {
    "mobile": "9848099887",
    "name": "Dr. Suresh Varma",
    "village": "Shadnagar"
  }
  ```
- **Expected Status:** `200 OK`

### Step 2: PRO Registers Partner
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners`
- **JSON:**
  ```json
  {
    "name": "Dr. Suresh Varma Clinic",
    "partnerType": "rmp",
    "qualification": "MBBS",
    "clinicName": "Varma First Care",
    "village": "Shadnagar",
    "district": "Rangareddy",
    "mobile": "9848099887",
    "assignedExecutiveUserId": "c0000000-0000-4000-8000-000000000114"
  }
  ```
- **Expected Status:** `201 Created`
- **Capture:** Capture returned `id` as `partnerId`.

### Step 3: Generate Printable QR Card & PDF
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/card-pdf`
- **Expected Status:** `200 OK` (Content-Type: `application/pdf`)

### Step 4: Receptionist Matches Incoming Patient with Referral Partner
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/match`
- **JSON:**
  ```json
  {
    "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
    "encounterId": "025ffdaf-9176-4bcc-9a2b-85ed34ae645c",
    "partnerId": "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec"
  }
  ```
- **Expected Status:** `200 OK`

### Step 5: Referral Conversion Tracking Verification
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/tracking`
- **Expected Status:** `200 OK`

---

## WF-002: My Day -> Consent -> Duty Session -> GPS Breadcrumbs -> Check-in -> Photo Upload -> Offline Sync

**Participating Roles:** `marketing` (Field Executive / PRO)

### Step 1: Submit Geolocation & Field Tracking Consent
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/my-day/consent`
- **JSON:**
  ```json
  {
    "consentGiven": true,
    "consentType": "gps_tracking_daily"
  }
  ```
- **Expected Status:** `200 OK`

### Step 2: Start Field Duty Session
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/my-day/start`
- **JSON:**
  ```json
  {
    "startLat": 17.4385,
    "startLng": 78.3987,
    "plannedVisits": ["0ca77ec5-f7fe-48ec-bb5c-f11333c56cec"]
  }
  ```
- **Expected Status:** `201 Created`

### Step 3: Stream GPS Breadcrumb Location Points
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/tracking/points`
- **JSON:**
  ```json
  {
    "points": [
      {
        "lat": 17.4390,
        "lng": 78.3995,
        "accuracyMeters": 10.2,
        "speedKmh": 25.5,
        "recordedAt": "2026-11-28T10:15:00.000Z"
      }
    ]
  }
  ```
- **Expected Status:** `200 OK`

### Step 4: Arrival Check-in at Doctor Clinic (Geo-verified)
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/arrival`
- **JSON:**
  ```json
  {
    "lat": 17.4400,
    "lng": 78.4005,
    "accuracyMeters": 8.0
  }
  ```
- **Expected Status:** `200 OK`

### Step 5: Complete Visit with Notes & Optional Photo
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/complete`
- **JSON:**
  ```json
  {
    "discussion": "Discussed referral pathway for high-risk cardiac cases",
    "feedback": "Doctor requested Sunrise CME brochures"
  }
  ```
- **Expected Status:** `200 OK`

---

## WF-003: Health Camp Creation -> Dual Approval -> Participant Intake -> Referral Slip Generation

**Participating Roles:** `marketing` (Camp Coordinator), `marketing` (Marketing Manager), `hospital_admin`

### Step 1: Coordinator Proposes Health Camp
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/camps`
- **JSON:**
  ```json
  {
    "name": "Comprehensive Rural Cardiac & Diabetes Camp",
    "venue": "Zilla Parishad High School, Shadnagar",
    "campDate": "2026-12-10",
    "targetAudience": 300,
    "estimatedBudget": 45000.00
  }
  ```
- **Expected Status:** `201 Created`

### Step 2: Marketing Manager First-Level Approval
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval`
- **Headers:**
  ```text
  Content-Type: application/json
  Authorization: Bearer {{mgrToken}}
  ```
- **JSON:**
  ```json
  {
    "approvalStep": "manager",
    "decision": "approved",
    "remarks": "Budget and medical staffing validated"
  }
  ```
- **Expected Status:** `200 OK`

### Step 3: Hospital Admin Second-Level Approval
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval`
- **Headers:**
  ```text
  Content-Type: application/json
  Authorization: Bearer {{adminToken}}
  ```
- **JSON:**
  ```json
  {
    "approvalStep": "admin",
    "decision": "approved",
    "remarks": "Approved with ambulance support standby"
  }
  ```
- **Expected Status:** `200 OK`

### Step 4: Register Screened Camp Participant
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants`
- **JSON:**
  ```json
  {
    "name": "Anjaiah Naidu",
    "gender": "male",
    "age": 58,
    "mobile": "9848123456",
    "bloodPressure": "150/95",
    "randomBloodSugar": 220,
    "referredSpeciality": "Cardiology"
  }
  ```
- **Expected Status:** `201 Created`

### Step 5: Download Camp Referral Slip PDF with QR Code
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants/lead-2026-c0000000-0000-4000-8000-000000000001/referral-slip`
- **Expected Status:** `200 OK` (Content-Type: `application/pdf`)

---

## WF-004: Camp Expense -> Accounts Draft Payment Out
1. Marketing Manager logs expense: `POST /api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/expenses`
2. Automated task hook triggers task to Accounts Cashier.
3. Accounts retrieves draft payment: `GET /api/v1/hospital/accounts/payments-out`
4. Verification and settlement recorded in financial ledger.

---

## WF-005: Marketing Lead -> Reception Appointment Request Task
1. Field Executive captures walk-in lead: `POST /api/v1/hospital/marketing/leads`
2. Lead raises appointment request: `POST /api/v1/hospital/marketing/leads/lead-2026-c0000000-0000-4000-8000-000000000001/appointment-request`
3. Task sent to Receptionist queue: `GET /api/v1/hospital/reception/appointment-requests`
4. Reception books encounter and converts lead into patient.

---

## WF-006: Partner Referral -> Commission Tracking -> Statement -> Secure Sharing
1. Referral Coordinator reviews partner referrals: `GET /api/v1/hospital/marketing/commissions/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec`
2. System computes statutory NMC warning statement: `GET /api/v1/hospital/marketing/commissions/statements/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec`
3. Secure statement download PDF: `GET /api/v1/hospital/marketing/commissions/statements/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/pdf`
4. Raise commission discrepancy task to Finance: `POST /api/v1/hospital/marketing/commissions/queries`

---

## WF-007: Corporate Prospect -> Agreement Signed -> Admin Setup Task
1. Corporate Manager tracks prospect: `POST /api/v1/hospital/marketing/corporate`
2. Update pipeline to signed: `POST /api/v1/hospital/marketing/corporate/c0000000-0000-4000-8000-000000000922/signed`
3. System triggers automated `corporate_setup` task to Hospital Administrator.
4. Corporate utilization tracking: `GET /api/v1/hospital/marketing/corporate/c0000000-0000-4000-8000-000000000922/utilization`

---

## WF-008: Promotional Campaign -> Feedback Token -> Rating -> MOD Escalation
1. Manager creates broadcast campaign: `POST /api/v1/hospital/marketing/campaigns`
2. System generates single-use signed feedback token: `GET /api/v1/public/hospital/SUNRISE/feedback/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature`
3. Public user submits negative feedback (rating <= 2): `POST /api/v1/public/hospital/SUNRISE/feedback/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature`
4. Feedback service automatically escalates urgent incident to Manager on Duty: `GET /api/v1/hospital/mod/incidents`

---

## WF-009: STOP Webhook -> Opt-out -> Future Campaign Suppression
1. User replies 'STOP' to promotional SMS: `POST /api/v1/public/hospital/SUNRISE/opt-out/webhook`
2. Database registers `marketingOptOutAt` timestamp on Patient record.
3. Campaign audience estimator suppresses opted-out phone numbers: `GET /api/v1/hospital/marketing/campaigns/estimate-audience`

---

## WF-010: Marketing Dashboard -> Operational Reports -> Excel Export -> Settings
1. Load Executive Dashboard KPIs: `GET /api/v1/hospital/marketing/dashboard`
2. Query Operational Report (e.g., Partner Realization): `GET /api/v1/hospital/marketing/reports/partner-realization`
3. Export report to formatted Excel spreadsheet: `GET /api/v1/hospital/marketing/reports/partner-realization/export`
4. Update quiet hours & frequency cap settings: `PATCH /api/v1/hospital/marketing/settings`
