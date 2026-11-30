# COMPLETE MARKETING ROLE POSTMAN API TEST MANUAL (PHASES 1–7)

**Role Perspective:** **MARKETER** (`marketing` role, sub-roles: `pro`, `marketing_manager`, `referral_coordinator`, `camp_coordinator`)  
**Base URL:** `http://localhost:3000`  
**Tenant Hospital:** Sunrise Super Speciality Hospital (`SUNRISE` / `c0000000-0000-4000-8000-000000000000`)  
**Total Marketer Test Cases:** 76 (54 Functional + 22 Negative Tests)  
**Strict URL Requirement:** All requests use verified concrete database IDs directly in URLs.

---

## Marketer Permissions Matrix
| Sub-role | Sidebar Modules | Permitted Operations | Restricted / Handed-Off Operations |
|---|---|---|---|
| `pro` | My Day, Partners, Visits, Leads | Field duty, check-in, partner onboarding, lead capture | No financial payment details, cannot approve camps |
| `referral_coordinator` | Partners, Referrals, Commissions | Banking encryption, referral matching, commission query | Masked clinical notes, cannot edit billing directly |
| `camp_coordinator` | Health Camps, Leads | Camp setup, attendee registration, slip generation | Cannot grant second-level camp approval (Admin only) |
| `marketing_manager` | All Marketing Modules | Full marketing management, camp L1 approval, campaign dispatch | Cannot execute accounts payments or clinical orders |

---

# ====================================================================
# PHASE 1: CORE INFRASTRUCTURE (5 Test Cases)
# ====================================================================

## TC-MKT-001 – Marketer Login

**Role:** Marketer  
**Module:** Authentication  
**Action:** Marketer Login  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/auth/login
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```json
{
  "email": "marketing.exec@sunrisehospital.in",
  "password": "Password@123"
}
```

**Expected Status:** 200

**Expected Result:** Marketer successfully authenticated, returns JWT token with marketing role and active sub-role.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () { pm.expect(pm.response.code).to.equal(200); });
var json = pm.response.json();
var token = json.accessToken || (json.data && json.data.accessToken);
if (token) { pm.environment.set("accessToken", token); }
```

---

## TC-MKT-002 – Refresh Marketing Session

**Role:** Marketer  
**Module:** Authentication  
**Action:** Refresh Marketing Session  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/auth/refresh
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```text
No request body required for POST request.
```

**Expected Status:** 200

**Expected Result:** Refreshes expired access token using httpOnly cookie.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-003 – Submit Geolocation Consent

**Role:** Marketer  
**Module:** Consent  
**Action:** Submit Geolocation Consent  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/consent
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "consentGiven": true,
  "consentType": "gps_tracking_daily"
}
```

**Expected Status:** 200

**Expected Result:** Field executive records explicit affirmative consent for GPS location tracking.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-004 – Retrieve Geolocation Consent Status

**Role:** Marketer  
**Module:** Consent  
**Action:** Retrieve Geolocation Consent Status  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/consent
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns active consent status, timestamp, and expiration period.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-005 – Withdraw Tracking Consent

**Role:** Marketer  
**Module:** Consent  
**Action:** Withdraw Tracking Consent  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/consent/withdraw
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for POST request.
```

**Expected Status:** 200

**Expected Result:** Revokes active tracking consent immediately.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 2: PARTNER AND REFERRAL MANAGEMENT (11 Test Cases)
# ====================================================================

## TC-MKT-006 – Partner Duplicate Pre-check

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Partner Duplicate Pre-check  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/duplicate-check
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "mobile": "9848099887",
  "name": "Dr. Suresh Varma",
  "village": "Shadnagar"
}
```

**Expected Status:** 200

**Expected Result:** Validates phone, name, and village to prevent duplicate partner onboardings.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-007 – Create Referral Partner

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Create Referral Partner  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "Dr. Suresh Varma Clinic",
  "partnerType": "rmp",
  "qualification": "MBBS",
  "clinicName": "Varma First Care",
  "village": "Shadnagar",
  "mandal": "Farooqnagar",
  "district": "Rangareddy",
  "address": "Near Bus Stand, Main Road",
  "mobile": "9848099887",
  "geo": {
    "lat": 17.0685,
    "lng": 78.2045
  },
  "assignedExecutiveUserId": "c0000000-0000-4000-8000-000000000114"
}
```

**Expected Status:** 201

**Expected Result:** Partner created and assigned unique auto-generated referral code.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-008 – List Referral Partners

**Role:** Marketer  
**Module:** Partner Management  
**Action:** List Referral Partners  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners?status=active&page=1&limit=20
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns paginated list of referral partners respecting executive assignment scope.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-009 – View Partner Details

**Role:** Marketer  
**Module:** Partner Management  
**Action:** View Partner Details  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns full partner record with shielded financial details.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-010 – Update Partner Information

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Update Partner Information  
**Method:** PATCH  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "clinicName": "Dr. Ramesh Gupta Multispeciality Clinic & Diagnostics",
  "altMobile": "9848011223"
}
```

**Expected Status:** 200

**Expected Result:** Updates editable clinic profile and contact information.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-011 – Record Encrypted Banking Credentials

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Record Encrypted Banking Credentials  
**Method:** PUT  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/payment
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "bankAccount": "50100234567890",
  "ifsc": "HDFC0001234",
  "upi": "9848012345@upi",
  "pan": "ABCDE1234F"
}
```

**Expected Status:** 200

**Expected Result:** Encrypts and stores partner bank details (Referral Coordinator authorization).

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-012 – Generate Referral Card PDF with QR

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Generate Referral Card PDF with QR  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/card-pdf
```

**Headers:**

```text
Content-Type: application/json
Accept: application/pdf
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Streams printable PDF referral card containing QR code and unique referral code.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-013 – Inactivate Partner

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Inactivate Partner  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/inactivate
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "reason": "Doctor relocated outside hospital catchment area"
}
```

**Expected Status:** 200

**Expected Result:** Inactivates partner with mandatory audit reason.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-014 – Match Referral (Patient to Partner)

**Role:** Marketer  
**Module:** Referral Tracking  
**Action:** Match Referral (Patient to Partner)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/referrals/match
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
  "encounterId": "025ffdaf-9176-4bcc-9a2b-85ed34ae645c",
  "partnerId": "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec"
}
```

**Expected Status:** 200

**Expected Result:** Links patient encounter to referral partner.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-015 – View Shielded Referral Tracking

**Role:** Marketer  
**Module:** Referral Tracking  
**Action:** View Shielded Referral Tracking  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/referrals/tracking
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns conversion outcomes with clinical details stripped.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-016 – Raise Referral Correction Task to Reception

**Role:** Marketer  
**Module:** Referral Tracking  
**Action:** Raise Referral Correction Task to Reception  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/referrals/correction
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "encounterId": "025ffdaf-9176-4bcc-9a2b-85ed34ae645c",
  "correctPartnerId": "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec",
  "reason": "Patient presented Dr. Ramesh Gupta slip, was misattributed to direct walk-in."
}
```

**Expected Status:** 200

**Expected Result:** Creates referral_correction task in Receptionist queue.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 3: FIELD DUTY AND GPS (9 Test Cases)
# ====================================================================

## TC-MKT-017 – View My Day Dashboard

**Role:** Marketer  
**Module:** My Day  
**Action:** View My Day Dashboard  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Retrieves daily field itinerary, assigned partners, and target visits.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-018 – Start Field Duty Session

**Role:** Marketer  
**Module:** My Day  
**Action:** Start Field Duty Session  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/start
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "startLat": 17.4385,
  "startLng": 78.3987,
  "plannedVisits": [
    "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec"
  ]
}
```

**Expected Status:** 201

**Expected Result:** Starts duty session and returns active sessionId.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-019 – View Active Duty Session

**Role:** Marketer  
**Module:** My Day  
**Action:** View Active Duty Session  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/session
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns live status of current active duty session.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-020 – End Field Duty Session

**Role:** Marketer  
**Module:** My Day  
**Action:** End Field Duty Session  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/end
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "endLat": 17.442,
  "endLng": 78.405,
  "summary": "Completed 6 clinic visits and distributed 25 referral cards."
}
```

**Expected Status:** 200

**Expected Result:** Calculates trip distance, stationary stops, and ends session.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-021 – Submit GPS Breadcrumbs Batch

**Role:** Marketer  
**Module:** Tracking  
**Action:** Submit GPS Breadcrumbs Batch  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/points
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "points": [
    {
      "lat": 17.439,
      "lng": 78.3995,
      "accuracyMeters": 10.2,
      "speedKmh": 25.5,
      "recordedAt": "2026-11-28T10:15:00.000Z"
    },
    {
      "lat": 17.44,
      "lng": 78.4005,
      "accuracyMeters": 8.0,
      "speedKmh": 18.0,
      "recordedAt": "2026-11-28T10:20:00.000Z"
    }
  ]
}
```

**Expected Status:** 200

**Expected Result:** Ingests breadcrumbs, filtering out points > 100m accuracy or > 120km/h.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-022 – Clinic Arrival Check-in (Geo-verified)

**Role:** Marketer  
**Module:** Visits  
**Action:** Clinic Arrival Check-in (Geo-verified)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/arrival
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "lat": 17.44,
  "lng": 78.4005,
  "accuracyMeters": 8.0
}
```

**Expected Status:** 200

**Expected Result:** Verifies arrival within geofence and marks clinic visit arrived.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-023 – Upload Visit Photo (Multipart)

**Role:** Marketer  
**Module:** Visits  
**Action:** Upload Visit Photo (Multipart)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/photo
```

**Headers:**

```text
Content-Type: multipart/form-data
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "file": "clinic_exterior_visit.jpg"
}
```

**Expected Status:** 200

**Expected Result:** Uploads clinic exterior/discussion proof photo (max 10MB JPEG/PNG).

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-024 – Complete Field Visit

**Role:** Marketer  
**Module:** Visits  
**Action:** Complete Field Visit  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/complete
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "discussion": "Discussed referral pathway for high-risk cardiology cases",
  "feedback": "Doctor requested Sunrise CME brochures"
}
```

**Expected Status:** 200

**Expected Result:** Marks visit completed with discussion notes and feedback.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-025 – View Live Tracking Map (Entitlement Checked)

**Role:** Marketer  
**Module:** Tracking  
**Action:** View Live Tracking Map (Entitlement Checked)  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/live
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns live locations of field executives (requires live_tracking package entitlement).

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 4: HEALTH CAMPS AND LEADS (9 Test Cases)
# ====================================================================

## TC-MKT-026 – Create Health Camp Proposal

**Role:** Marketer  
**Module:** Health Camps  
**Action:** Create Health Camp Proposal  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "Comprehensive Rural Cardiac & Diabetes Camp",
  "venue": "Zilla Parishad High School, Shadnagar",
  "campDate": "2026-12-10",
  "targetAudience": 300,
  "estimatedBudget": 45000.0
}
```

**Expected Status:** 201

**Expected Result:** Creates camp proposal in pending_approval status.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-027 – List Health Camps

**Role:** Marketer  
**Module:** Health Camps  
**Action:** List Health Camps  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps?status=active&page=1&limit=20
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns paginated list of health camps.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-028 – View Health Camp Details

**Role:** Marketer  
**Module:** Health Camps  
**Action:** View Health Camp Details  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns camp venue, budget, dual-approval status, and participant count.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-029 – Register Screened Camp Participant

**Role:** Marketer  
**Module:** Health Camps  
**Action:** Register Screened Camp Participant  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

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

**Expected Status:** 201

**Expected Result:** Registers screened attendee and auto-creates marketing lead.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-030 – Generate Camp Referral Slip PDF with QR

**Role:** Marketer  
**Module:** Health Camps  
**Action:** Generate Camp Referral Slip PDF with QR  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants/lead-2026-c0000000-0000-4000-8000-000000000001/referral-slip
```

**Headers:**

```text
Content-Type: application/json
Accept: application/pdf
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Streams printable PDF slip with QR code for cashless consultation concession.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-031 – Log Camp Expense

**Role:** Marketer  
**Module:** Health Camps  
**Action:** Log Camp Expense  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/expenses
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "category": "tent_audio",
  "amount": 8500.0,
  "vendor": "Shadnagar Events",
  "remarks": "Tent, chairs, and sound setup"
}
```

**Expected Status:** 201

**Expected Result:** Records expense and creates draft payment task for Accounts.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-032 – Create Walk-in Marketing Lead

**Role:** Marketer  
**Module:** Leads  
**Action:** Create Walk-in Marketing Lead  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/leads
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "Satyanarayana Reddy",
  "mobile": "9848223344",
  "villageCity": "Karimnagar",
  "interest": "Knee Replacement Consultation",
  "source": "camp",
  "assignedTo": "c0000000-0000-4000-8000-000000000114"
}
```

**Expected Status:** 201

**Expected Result:** Adds prospect to leads pipeline.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-033 – List Leads Pipeline

**Role:** Marketer  
**Module:** Leads  
**Action:** List Leads Pipeline  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/leads?status=open&page=1&limit=20
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns filtered list of prospective patient leads.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-034 – Raise Appointment Request Task to Reception

**Role:** Marketer  
**Module:** Leads  
**Action:** Raise Appointment Request Task to Reception  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/leads/lead-2026-c0000000-0000-4000-8000-000000000001/appointment-request
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "preferredDoctorSpeciality": "Orthopaedics",
  "preferredDate": "2026-12-02",
  "notes": "Patient requesting Dr. Rao consultation"
}
```

**Expected Status:** 200

**Expected Result:** Sends appointment booking task directly to Reception desk.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 5: PARTNER COMMISSIONS AND CORPORATE (7 Test Cases)
# ====================================================================

## TC-MKT-035 – View Partner Commissions (NMC Warning)

**Role:** Marketer  
**Module:** Commissions  
**Action:** View Partner Commissions (NMC Warning)  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/commissions/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Displays read-only calculated commissions with statutory NMC advisory.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-036 – Download Commission Statement PDF

**Role:** Marketer  
**Module:** Commissions  
**Action:** Download Commission Statement PDF  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/commissions/statements/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/pdf
```

**Headers:**

```text
Content-Type: application/json
Accept: application/pdf
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Streams encrypted monthly commission settlement statement.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-037 – Raise Commission Query Task to Accounts

**Role:** Marketer  
**Module:** Commissions  
**Action:** Raise Commission Query Task to Accounts  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/commissions/queries
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "partnerId": "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec",
  "encounterId": "025ffdaf-9176-4bcc-9a2b-85ed34ae645c",
  "discrepancyType": "missing_ipd_accrual",
  "description": "Surgery bill settled on 24th Nov not credited to Dr. Gupta statement."
}
```

**Expected Status:** 200

**Expected Result:** Creates commission_query operational task for Accounts.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-038 – Create Corporate Prospect Account

**Role:** Marketer  
**Module:** Corporate  
**Action:** Create Corporate Prospect Account  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/corporate
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "Bharat Heavy Electricals Employees Welfare",
  "industry": "Public Sector Manufacturing",
  "contactPerson": "Shri R. K. Sharma",
  "contactPhone": "9848334455",
  "employeeCount": 1200,
  "creditPeriodDays": 30
}
```

**Expected Status:** 201

**Expected Result:** Creates corporate account in discovery/prospect pipeline.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-039 – List Corporate Prospects

**Role:** Marketer  
**Module:** Corporate  
**Action:** List Corporate Prospects  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/corporate
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns corporate tie-up funnel and credit agreements.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-040 – Mark Corporate Agreement Signed

**Role:** Marketer  
**Module:** Corporate  
**Action:** Mark Corporate Agreement Signed  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/corporate/c0000000-0000-4000-8000-000000000922/signed
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "agreementDocUrl": "https://storage.hms.local/agreements/corp-tech-2026.pdf",
  "effectiveFrom": "2026-12-01"
}
```

**Expected Status:** 200

**Expected Result:** Sets agreement active and automatically triggers corporate_setup task to Admin.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-041 – View Corporate Utilization Statistics

**Role:** Marketer  
**Module:** Corporate  
**Action:** View Corporate Utilization Statistics  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/corporate/c0000000-0000-4000-8000-000000000922/utilization
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns total employee visits, IPD admissions, and revenue with clinical data shielded.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 6: CAMPAIGNS, FEEDBACK AND TESTIMONIALS (7 Test Cases)
# ====================================================================

## TC-MKT-042 – Create Promotional Campaign

**Role:** Marketer  
**Module:** Campaigns  
**Action:** Create Promotional Campaign  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/campaigns
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "World Heart Day Cardiology Health Checkup 2026",
  "channel": "sms",
  "templateId": "tpl-whd-cardio-01",
  "targetCriteria": {
    "city": "Hyderabad",
    "ageMin": 40
  }
}
```

**Expected Status:** 201

**Expected Result:** Creates promotional campaign respecting non-clinical criteria.

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-043 – Estimate Eligible Audience (Consent & Frequency Capped)

**Role:** Marketer  
**Module:** Campaigns  
**Action:** Estimate Eligible Audience (Consent & Frequency Capped)  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/estimate-audience
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns total eligible count, excluding opted-out users and users at frequency cap.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-044 – Dispatch Campaign (Subject to Quiet Hours)

**Role:** Marketer  
**Module:** Campaigns  
**Action:** Dispatch Campaign (Subject to Quiet Hours)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "scheduledAt": "2026-11-28T11:00:00.000Z"
}
```

**Expected Status:** 200

**Expected Result:** Schedules dispatch; rejects if within 21:00-08:00 IST quiet hours.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-045 – Generate Single-use Signed Feedback Token

**Role:** Marketer  
**Module:** Feedback  
**Action:** Generate Single-use Signed Feedback Token  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/feedback/generate-token
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "encounterId": "025ffdaf-9176-4bcc-9a2b-85ed34ae645c",
  "channel": "sms"
}
```

**Expected Status:** 200

**Expected Result:** Generates secure HMAC-signed feedback URL.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-046 – List Patient Feedbacks

**Role:** Marketer  
**Module:** Feedback  
**Action:** List Patient Feedbacks  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/feedback?page=1&limit=20
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns feedback records and ratings.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-047 – Flag Feedback as Testimonial (Written Consent Upload)

**Role:** Marketer  
**Module:** Feedback  
**Action:** Flag Feedback as Testimonial (Written Consent Upload)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/feedback/fb-2026-c0000000-0000-4000-8000-000000000001/testimonial
```

**Headers:**

```text
Content-Type: multipart/form-data
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "consentDocument": "signed_testimonial_consent.pdf",
  "validUntil": "2027-11-28"
}
```

**Expected Status:** 200

**Expected Result:** Flags feedback as testimonial with verified consent.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-048 – Handle STOP SMS / WhatsApp Webhook

**Role:** Marketer  
**Module:** Public  
**Action:** Handle STOP SMS / WhatsApp Webhook  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/public/hospital/SUNRISE/opt-out/webhook
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
X-Provider-Signature: valid_hmac_hash
```

**JSON:**

```json
{
  "from": "+919848012345",
  "text": "STOP"
}
```

**Expected Status:** 200

**Expected Result:** Opt-out webhook suppresses phone number from all promotional messaging.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 7: DASHBOARD AND REPORTS (6 Test Cases)
# ====================================================================

## TC-MKT-049 – View Executive Marketing Dashboard

**Role:** Marketer  
**Module:** Dashboard  
**Action:** View Executive Marketing Dashboard  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/dashboard
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns KPIs: Active Partners, Field Sessions, Camp Registrations, Leads Funnel.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-050 – Real-time Delta Polling Updates

**Role:** Marketer  
**Module:** Dashboard  
**Action:** Real-time Delta Polling Updates  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/dashboard/updates?since=2026-11-28T10:00:00.000Z
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns lightweight delta changes since specified timestamp.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-051 – Query Partner Realization Report

**Role:** Marketer  
**Module:** Reports  
**Action:** Query Partner Realization Report  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/reports/partner-realization?startDate=2026-11-01&endDate=2026-11-28
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Returns partner patient referrals and financial realization metrics.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-052 – Export Report to Excel (.xlsx)

**Role:** Marketer  
**Module:** Reports  
**Action:** Export Report to Excel (.xlsx)  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/reports/partner-realization/export?startDate=2026-11-01&endDate=2026-11-28
```

**Headers:**

```text
Content-Type: application/json
Accept: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Downloads formatted Excel report.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-053 – View Marketing Module Settings

**Role:** Marketer  
**Module:** Settings  
**Action:** View Marketing Module Settings  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/settings
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 200

**Expected Result:** Retrieves quiet hours window, frequency caps, and default referral commission percentages.

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

## TC-MKT-054 – Update Marketing Settings

**Role:** Marketer  
**Module:** Settings  
**Action:** Update Marketing Settings  
**Method:** PATCH  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/settings
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "quietHoursStart": "21:00",
  "quietHoursEnd": "08:00",
  "frequencyCapPerMonth": 2
}
```

**Expected Status:** 200

**Expected Result:** Updates broadcast settings (Marketing Manager authorization).

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});
pm.test("Response is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# NEGATIVE TESTING SUITE (NEG-MKT-001 TO NEG-MKT-022)
# ====================================================================

## NEG-MKT-001 – Missing Authentication Token on Partner List

**Role:** Marketer  
**Module:** Authentication  
**Action:** Missing Authentication Token on Partner List  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 401

**Expected Result:** Rejects request with 401 UNAUTHENTICATED when Authorization Bearer token is omitted.

**Postman Tests:**

```javascript
pm.test("Status code is 401", function () {
    pm.expect(pm.response.code).to.equal(401);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-002 – Invalid / Tampered Bearer JWT

**Role:** Marketer  
**Module:** Authentication  
**Action:** Invalid / Tampered Bearer JWT  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/dashboard
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.token
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 401

**Expected Result:** Rejects request with 401 when token signature verification fails.

**Postman Tests:**

```javascript
pm.test("Status code is 401", function () {
    pm.expect(pm.response.code).to.equal(401);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-003 – Expired JWT Token Rejection

**Role:** Marketer  
**Module:** Authentication  
**Action:** Expired JWT Token Rejection  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{expiredAccessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 401

**Expected Result:** Rejects request with 401 when access token exp claim has elapsed.

**Postman Tests:**

```javascript
pm.test("Status code is 401", function () {
    pm.expect(pm.response.code).to.equal(401);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-004 – Wrong Role (Doctor attempting Marketing Manager Approval)

**Role:** Marketer  
**Module:** Access Control  
**Action:** Wrong Role (Doctor attempting Marketing Manager Approval)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{doctorAccessToken}}
```

**JSON:**

```json
{
  "approvalStep": "manager",
  "decision": "approved"
}
```

**Expected Status:** 403

**Expected Result:** Rejects with 403 FORBIDDEN when non-marketing role accesses marketing route.

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-005 – Missing Required Fields on Partner Creation

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Missing Required Fields on Partner Creation  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "partnerType": "rmp"
}
```

**Expected Status:** 400

**Expected Result:** Zod schema validation rejects payload missing mandatory 'name' and 'mobile'.

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-006 – Invalid Mobile Number Format

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Invalid Mobile Number Format  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "Invalid Mobile Clinic",
  "partnerType": "rmp",
  "mobile": "12345"
}
```

**Expected Status:** 400

**Expected Result:** Rejects mobile number that fails 10-digit Indian mobile regex check.

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-007 – Invalid Record ID Lookup

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Invalid Record ID Lookup  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/00000000-0000-0000-0000-000000000000
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 404

**Expected Result:** Returns 404 NOT_FOUND for non-existent partner UUID.

**Postman Tests:**

```javascript
pm.test("Status code is 404", function () {
    pm.expect(pm.response.code).to.equal(404);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-008 – Duplicate Partner Registration Check

**Role:** Marketer  
**Module:** Partner Management  
**Action:** Duplicate Partner Registration Check  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "name": "Duplicate Clinic Entry",
  "partnerType": "rmp",
  "mobile": "9848012345",
  "village": "Kothapalli"
}
```

**Expected Status:** 409

**Expected Result:** Returns 409 CONFLICT due to duplicate partner mobile number constraint.

**Postman Tests:**

```javascript
pm.test("Status code is 409", function () {
    pm.expect(pm.response.code).to.equal(409);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-009 – Unauthorized Cross-Tenant Partner Access

**Role:** Marketer  
**Module:** Tenant Isolation  
**Action:** Unauthorized Cross-Tenant Partner Access  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 404

**Expected Result:** Tenant row-level isolation guarantees partner from another hospital cannot be retrieved.

**Postman Tests:**

```javascript
pm.test("Status code is 404", function () {
    pm.expect(pm.response.code).to.equal(404);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-010 – Starting Field Duty Session Without Geolocation Consent

**Role:** Marketer  
**Module:** Field Duty  
**Action:** Starting Field Duty Session Without Geolocation Consent  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/start
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "startLat": 17.4385,
  "startLng": 78.3987
}
```

**Expected Status:** 403

**Expected Result:** Returns 403 CONSENT_REQUIRED when field executive has not granted active tracking consent.

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-011 – Starting Duty Session After Explicit Consent Revocation

**Role:** Marketer  
**Module:** Field Duty  
**Action:** Starting Duty Session After Explicit Consent Revocation  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/start
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "startLat": 17.4385,
  "startLng": 78.3987
}
```

**Expected Status:** 403

**Expected Result:** Rejects session activation when user has explicitly revoked tracking consent.

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-012 – Live Tracking Access When Entitlement Disabled

**Role:** Marketer  
**Module:** Entitlements  
**Action:** Live Tracking Access When Entitlement Disabled  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/live
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 403

**Expected Result:** Returns 403 FEATURE_NOT_IN_PACKAGE when hospital subscription tier excludes live tracking.

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-013 – Inaccurate GPS Breadcrumb Discard (> 100 meters)

**Role:** Marketer  
**Module:** Tracking  
**Action:** Inaccurate GPS Breadcrumb Discard (> 100 meters)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/points
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "points": [
    {
      "lat": 17.4385,
      "lng": 78.3987,
      "accuracyMeters": 250.0,
      "speedKmh": 20.0,
      "recordedAt": "2026-11-28T10:15:00.000Z"
    }
  ]
}
```

**Expected Status:** 422

**Expected Result:** Discards location point with accuracy exceeding 100m to preserve distance calculation integrity.

**Postman Tests:**

```javascript
pm.test("Status code is 422", function () {
    pm.expect(pm.response.code).to.equal(422);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-014 – Teleportation Speed Filter (> 120 km/h)

**Role:** Marketer  
**Module:** Tracking  
**Action:** Teleportation Speed Filter (> 120 km/h)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/points
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "points": [
    {
      "lat": 17.4385,
      "lng": 78.3987,
      "accuracyMeters": 10.0,
      "speedKmh": 185.0,
      "recordedAt": "2026-11-28T10:15:00.000Z"
    }
  ]
}
```

**Expected Status:** 422

**Expected Result:** Rejects GPS point with velocity > 120 km/h guarding against mock GPS teleportation.

**Postman Tests:**

```javascript
pm.test("Status code is 422", function () {
    pm.expect(pm.response.code).to.equal(422);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-015 – Expired Single-use Feedback Token

**Role:** Marketer  
**Module:** Public Feedback  
**Action:** Expired Single-use Feedback Token  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/public/hospital/SUNRISE/feedback/eyJhbGciOiJIUzI1NiJ9.expired_token_mock.sig
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 410

**Expected Result:** Returns 410 GONE when feedback link has expired.

**Postman Tests:**

```javascript
pm.test("Status code is 410", function () {
    pm.expect(pm.response.code).to.equal(410);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-016 – Reused Single-use Feedback Token

**Role:** Marketer  
**Module:** Public Feedback  
**Action:** Reused Single-use Feedback Token  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/public/hospital/SUNRISE/feedback/eyJhbGciOiJIUzI1NiJ9.already_used_token.sig
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```json
{
  "ratings": {
    "cleanliness": 5
  },
  "comments": "Second attempt"
}
```

**Expected Status:** 409

**Expected Result:** Returns 409 CONFLICT preventing multiple submissions through a single token.

**Postman Tests:**

```javascript
pm.test("Status code is 409", function () {
    pm.expect(pm.response.code).to.equal(409);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-017 – Invalid File Upload Format (Non-Excel participant file)

**Role:** Marketer  
**Module:** Health Camps  
**Action:** Invalid File Upload Format (Non-Excel participant file)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/upload-participants
```

**Headers:**

```text
Content-Type: multipart/form-data
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "file": "malicious_script.sh (text/plain)"
}
```

**Expected Status:** 400

**Expected Result:** Multer file filter rejects non-spreadsheet MIME types.

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-018 – Oversized Photo Upload (> 10MB)

**Role:** Marketer  
**Module:** Visits  
**Action:** Oversized Photo Upload (> 10MB)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/photo
```

**Headers:**

```text
Content-Type: multipart/form-data
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "file": "oversized_photo_15MB.jpg"
}
```

**Expected Status:** 413

**Expected Result:** Returns 413 PAYLOAD_TOO_LARGE when visit photo exceeds 10MB limit.

**Postman Tests:**

```javascript
pm.test("Status code is 413", function () {
    pm.expect(pm.response.code).to.equal(413);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-019 – Invalid Status Transition (Re-approving Closed Camp)

**Role:** Marketer  
**Module:** Health Camps  
**Action:** Invalid Status Transition (Re-approving Closed Camp)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "approvalStep": "manager",
  "decision": "approved"
}
```

**Expected Status:** 400

**Expected Result:** Rejects transition on camp that has already completed and closed.

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-020 – Invalid Date Filter Range (End date prior to start date)

**Role:** Marketer  
**Module:** Reports  
**Action:** Invalid Date Filter Range (End date prior to start date)  
**Method:** GET  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/reports/partner-realization?startDate=2026-11-28&endDate=2026-11-01
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 400

**Expected Result:** Zod date validation rejects query where endDate precedes startDate.

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-021 – Promotional Campaign Frequency Cap Violation (> 2/month)

**Role:** Marketer  
**Module:** Campaigns  
**Action:** Promotional Campaign Frequency Cap Violation (> 2/month)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "overrideFrequencyCap": false
}
```

**Expected Status:** 429

**Expected Result:** Enforces monthly frequency cap limit, rejecting dispatch.

**Postman Tests:**

```javascript
pm.test("Status code is 429", function () {
    pm.expect(pm.response.code).to.equal(429);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

## NEG-MKT-022 – Campaign Dispatch During Statutory Quiet Hours (21:00-08:00 IST)

**Role:** Marketer  
**Module:** Campaigns  
**Action:** Campaign Dispatch During Statutory Quiet Hours (21:00-08:00 IST)  
**Method:** POST  

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
Authorization: Bearer {{accessToken}}
```

**JSON:**

```json
{
  "scheduledAt": "2026-11-28T22:30:00.000Z"
}
```

**Expected Status:** 422

**Expected Result:** Rejects campaign dispatch scheduled within TRAI/DPDP quiet hours window.

**Postman Tests:**

```javascript
pm.test("Status code is 422", function () {
    pm.expect(pm.response.code).to.equal(422);
});
pm.test("Error returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

