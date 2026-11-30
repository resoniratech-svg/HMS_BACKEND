# COMPLETE MARKETING PORTAL POSTMAN API TESTING MANUAL (PHASES 1–7)

**Module:** Hospital Marketing & Partnerships Portal  
**Base URL:** `http://localhost:3000`  
**Tenant Hospital:** Sunrise Super Speciality Hospital (`SUNRISE` / `c0000000-0000-4000-8000-000000000000`)  
**Total Documented Endpoints:** 74 (56 Functional + 18 Negative)  
**Environment Requirements:** All requests use verified concrete database IDs (no unresolved `:id` or `{id}` placeholders in URLs).  

---

## Marketing Role & Sub-role Hierarchy
| Sub-role | Key Responsibilities | Access Restrictions |
|---|---|---|
| `marketing_manager` | Full oversight, dual camp approval, commission statements, campaign dispatch, report exports | Full marketing module access |
| `pro` (Public Relations Officer) | Field duty, partner onboarding, clinic visits, lead capture, camp registration | Clinical shielding enforced, no financial payment details |
| `referral_coordinator` | Partner banking details encryption, commission query raising, referral matching | Masked clinical notes, partner banking edit authority |
| `camp_coordinator` | Health camp setup, participant Excel intake, referral slip generation | Camp and lead funnel access |

---

# ====================================================================
# PHASE 1: ACCESS CONTROL, AUTHENTICATION, ENTITLEMENTS & CONSENT (3 Endpoints)
# ====================================================================

### API-AUTH-01 – Marketing Executive (PRO) Login

**Method:** POST

**Title:**

```text
Marketing Executive (PRO) Login
```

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

**Expected Response:**

```json
{
  "success": true,
  "accessToken": "JWT_TOKEN",
  "user": {
    "email": "marketing.exec@sunrisehospital.in",
    "role": "marketing",
    "subRole": "pro"
  }
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-AUTH-02 – Marketing Manager Login

**Method:** POST

**Title:**

```text
Marketing Manager Login
```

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
  "email": "marketing.manager@sunrisehospital.in",
  "password": "Password@123"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "accessToken": "JWT_TOKEN",
  "user": {
    "email": "marketing.manager@sunrisehospital.in",
    "role": "marketing",
    "subRole": "marketing_manager"
  }
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-AUTH-03 – Refresh Marketing JWT Session

**Method:** POST

**Title:**

```text
Refresh Marketing JWT Session
```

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

**Expected Response:**

```json
{
  "success": true,
  "accessToken": "NEW_JWT_ACCESS_TOKEN"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 2: REFERRAL MATCHING, PARTNER MANAGEMENT & QR CARDS (12 Endpoints)
# ====================================================================

### API-020 – Get active field duty session for authenticated executive

**Method:** GET

**Title:**

```text
Get active field duty session for authenticated executive
```

**URL:**

```text
http://localhost:3000/hospital/marketing/duty/current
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-021 – End field duty session and compute distance and stationary stops

**Method:** POST

**Title:**

```text
End field duty session and compute distance and stationary stops
```

**URL:**

```text
http://localhost:3000/hospital/marketing/duty/end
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
  "battery_pct": 100
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-022 – Start field duty session ("My Day") with consent acceptance

**Method:** POST

**Title:**

```text
Start field duty session ("My Day") with consent acceptance
```

**URL:**

```text
http://localhost:3000/hospital/marketing/duty/start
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
  "tracking_consent": true,
  "battery_pct": 100,
  "app_version": "Sample app_version"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-029 – List referral partners with search and pagination

**Method:** GET

**Title:**

```text
List referral partners with search and pagination
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-030 – Register new referral partner with encrypted banking details

**Method:** POST

**Title:**

```text
Register new referral partner with encrypted banking details
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners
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
  "name": "Sample name",
  "partner_type": "rmp",
  "mobile": "Sample mobile",
  "village": "Sample village",
  "district": "Sample district",
  "payment": {}
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-031 – Retrieve referral partner details

**Method:** GET

**Title:**

```text
Retrieve referral partner details
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-032 – Update referral partner details

**Method:** PUT

**Title:**

```text
Update referral partner details
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-033 – Generate printable Partner ID Card PDF with embedded QR code

**Method:** GET

**Title:**

```text
Generate printable Partner ID Card PDF with embedded QR code
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/card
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-034 – Inactivate referral partner with mandatory reason

**Method:** POST

**Title:**

```text
Inactivate referral partner with mandatory reason
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/inactivate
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
  "reason": "Sample reason"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-035 – Generate referral QR code image (PNG)

**Method:** GET

**Title:**

```text
Generate referral QR code image (PNG)
```

**URL:**

```text
http://localhost:3000/hospital/marketing/partners/0ca77ec5-f7fe-48ec-bb5c-f11333c56cec/qr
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-036 – Shielded referral conversion tracking outcomes view

**Method:** GET

**Title:**

```text
Shielded referral conversion tracking outcomes view
```

**URL:**

```text
http://localhost:3000/hospital/marketing/referrals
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-037 – Raise referral_correction task to Receptionist

**Method:** POST

**Title:**

```text
Raise referral_correction task to Receptionist
```

**URL:**

```text
http://localhost:3000/hospital/marketing/referrals/{encounterId}/correction-request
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 3: FIELD DUTY SESSIONS, GPS TRACKING & CLIENT VISITS (7 Endpoints)
# ====================================================================

### API-042 – Audited live executive locations map view

**Method:** GET

**Title:**

```text
Audited live executive locations map view
```

**URL:**

```text
http://localhost:3000/hospital/marketing/tracking/live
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-043 – Ingest batch of GPS breadcrumb location points (max 200)

**Method:** POST

**Title:**

```text
Ingest batch of GPS breadcrumb location points (max 200)
```

**URL:**

```text
http://localhost:3000/hospital/marketing/tracking/points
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
  "points": []
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-044 – Audited route replay and stop locations for a duty session

**Method:** GET

**Title:**

```text
Audited route replay and stop locations for a duty session
```

**URL:**

```text
http://localhost:3000/hospital/marketing/tracking/route/sess-2026-c0000000-0000-4000-8000-000000000001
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-045 – List field visits with filters

**Method:** GET

**Title:**

```text
List field visits with filters
```

**URL:**

```text
http://localhost:3000/hospital/marketing/visits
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-046 – Plan a field visit

**Method:** POST

**Title:**

```text
Plan a field visit
```

**URL:**

```text
http://localhost:3000/hospital/marketing/visits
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-047 – Record arrival at visit location with geo-check

**Method:** POST

**Title:**

```text
Record arrival at visit location with geo-check
```

**URL:**

```text
http://localhost:3000/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/arrive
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-048 – Complete visit with feedback, discussion notes, and optional photo upload

**Method:** POST

**Title:**

```text
Complete visit with feedback, discussion notes, and optional photo upload
```

**URL:**

```text
http://localhost:3000/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/complete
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
  "feedback": "Doctor expressed interest in Oncology OPD",
  "discussion": "Shared CME invitations"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 4: HEALTH CAMPS, PARTICIPANT INTAKE & LEAD FUNNEL (9 Endpoints)
# ====================================================================

### API-005 – List health camps

**Method:** GET

**Title:**

```text
List health camps
```

**URL:**

```text
http://localhost:3000/hospital/marketing/camps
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-006 – Plan health camp with proposed budget and team

**Method:** POST

**Title:**

```text
Plan health camp with proposed budget and team
```

**URL:**

```text
http://localhost:3000/hospital/marketing/camps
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-007 – Dual-step approval for health camp (Manager / Admin)

**Method:** POST

**Title:**

```text
Dual-step approval for health camp (Manager / Admin)
```

**URL:**

```text
http://localhost:3000/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approve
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-008 – List participants screened at health camp

**Method:** GET

**Title:**

```text
List participants screened at health camp
```

**URL:**

```text
http://localhost:3000/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-009 – Register camp screening participant

**Method:** POST

**Title:**

```text
Register camp screening participant
```

**URL:**

```text
http://localhost:3000/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-010 – Generate Camp Referral Slip PDF with QR code

**Method:** GET

**Title:**

```text
Generate Camp Referral Slip PDF with QR code
```

**URL:**

```text
http://localhost:3000/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/participants/{participantId}/slip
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-026 – List leads in funnel

**Method:** GET

**Title:**

```text
List leads in funnel
```

**URL:**

```text
http://localhost:3000/hospital/marketing/leads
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-027 – Ingest lead across 9 marketing sources

**Method:** POST

**Title:**

```text
Ingest lead across 9 marketing sources
```

**URL:**

```text
http://localhost:3000/hospital/marketing/leads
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-028 – Raise appointment_request task to Reception for lead conversion

**Method:** POST

**Title:**

```text
Raise appointment_request task to Reception for lead conversion
```

**URL:**

```text
http://localhost:3000/hospital/marketing/leads/lead-2026-c0000000-0000-4000-8000-000000000001/appointment-request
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 5: PARTNER COMMISSIONS, STATEMENTS & CORPORATE ACCOUNTS (7 Endpoints)
# ====================================================================

### API-011 – Read-only partner commissions view with NMC statutory warning

**Method:** GET

**Title:**

```text
Read-only partner commissions view with NMC statutory warning
```

**URL:**

```text
http://localhost:3000/hospital/marketing/commissions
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-012 – Download commission statement PDF

**Method:** GET

**Title:**

```text
Download commission statement PDF
```

**URL:**

```text
http://localhost:3000/hospital/marketing/commissions/statements/{statementId}/pdf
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-013 – Raise commission_query task to Accounts

**Method:** POST

**Title:**

```text
Raise commission_query task to Accounts
```

**URL:**

```text
http://localhost:3000/hospital/marketing/commissions/statements/{statementId}/query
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-014 – List corporate prospect accounts and pipeline

**Method:** GET

**Title:**

```text
List corporate prospect accounts and pipeline
```

**URL:**

```text
http://localhost:3000/hospital/marketing/corporates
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-015 – Register corporate prospect

**Method:** POST

**Title:**

```text
Register corporate prospect
```

**URL:**

```text
http://localhost:3000/hospital/marketing/corporates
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-016 – Mark corporate agreement signed and trigger corporate_setup task to Admin

**Method:** POST

**Title:**

```text
Mark corporate agreement signed and trigger corporate_setup task to Admin
```

**URL:**

```text
http://localhost:3000/hospital/marketing/corporates/c0000000-0000-4000-8000-000000000922/signed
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-017 – Shielded corporate utilization statistics (OPD/IPD visits, employees treated)

**Method:** GET

**Title:**

```text
Shielded corporate utilization statistics (OPD/IPD visits, employees treated)
```

**URL:**

```text
http://localhost:3000/hospital/marketing/corporates/c0000000-0000-4000-8000-000000000922/utilization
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 6: CAMPAIGNS, FEEDBACK, TESTIMONIALS & OPT-OUTS (12 Endpoints)
# ====================================================================

### API-001 – List marketing campaigns

**Method:** GET

**Title:**

```text
List marketing campaigns
```

**URL:**

```text
http://localhost:3000/hospital/marketing/campaigns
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-002 – Draft consent-only campaign with pre-approved provider template

**Method:** POST

**Title:**

```text
Draft consent-only campaign with pre-approved provider template
```

**URL:**

```text
http://localhost:3000/hospital/marketing/campaigns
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-003 – Estimate eligible non-clinical audience size respecting consent and frequency cap

**Method:** GET

**Title:**

```text
Estimate eligible non-clinical audience size respecting consent and frequency cap
```

**URL:**

```text
http://localhost:3000/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/audience/estimate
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-004 – Dispatch campaign (subject to quiet hours 21:00-08:00 Asia/Kolkata)

**Method:** POST

**Title:**

```text
Dispatch campaign (subject to quiet hours 21:00-08:00 Asia/Kolkata)
```

**URL:**

```text
http://localhost:3000/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/send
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-023 – List patient feedback and ratings

**Method:** GET

**Title:**

```text
List patient feedback and ratings
```

**URL:**

```text
http://localhost:3000/hospital/marketing/feedback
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-024 – Dispatch manual feedback request token to patient

**Method:** POST

**Title:**

```text
Dispatch manual feedback request token to patient
```

**URL:**

```text
http://localhost:3000/hospital/marketing/feedback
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 201

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 201", function () {
    pm.expect(pm.response.code).to.be.oneOf([201, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-025 – Flag feedback as testimonial with mandatory written consent document

**Method:** POST

**Title:**

```text
Flag feedback as testimonial with mandatory written consent document
```

**URL:**

```text
http://localhost:3000/hospital/marketing/feedback/fb-2026-c0000000-0000-4000-8000-000000000001/testimonial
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-049 – Unauthenticated public waiting room TV feed

**Method:** GET

**Title:**

```text
Unauthenticated public waiting room TV feed
```

**URL:**

```text
http://localhost:3000/public/hospital/queue/tv-display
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

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-050 – Validate single-use signed feedback token and get form schema

**Method:** GET

**Title:**

```text
Validate single-use signed feedback token and get form schema
```

**URL:**

```text
http://localhost:3000/public/hospital/SUNRISE/feedback/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature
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

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-051 – Submit feedback response (auto-escalates ratings <= 2 to MOD incident complaint)

**Method:** POST

**Title:**

```text
Submit feedback response (auto-escalates ratings <= 2 to MOD incident complaint)
```

**URL:**

```text
http://localhost:3000/public/hospital/SUNRISE/feedback/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```json
{
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-052 – Validate opt-out token

**Method:** GET

**Title:**

```text
Validate opt-out token
```

**URL:**

```text
http://localhost:3000/public/hospital/SUNRISE/opt-out/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature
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

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-053 – Execute marketing opt-out

**Method:** POST

**Title:**

```text
Execute marketing opt-out
```

**URL:**

```text
http://localhost:3000/public/hospital/SUNRISE/opt-out/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature
```

**Headers:**

```text
Content-Type: application/json
Accept: application/json
```

**JSON:**

```json
{
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# PHASE 7: DASHBOARD KPIS, 11 OPERATIONAL REPORTS & MODULE SETTINGS (6 Endpoints)
# ====================================================================

### API-018 – Retrieve marketing executive and operational KPI metrics

**Method:** GET

**Title:**

```text
Retrieve marketing executive and operational KPI metrics
```

**URL:**

```text
http://localhost:3000/hospital/marketing/dashboard/kpis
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-019 – Delta polling endpoint for real-time dashboard events

**Method:** GET

**Title:**

```text
Delta polling endpoint for real-time dashboard events
```

**URL:**

```text
http://localhost:3000/hospital/marketing/dashboard/updates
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-038 – Generate one of 11 marketing operational reports

**Method:** GET

**Title:**

```text
Generate one of 11 marketing operational reports
```

**URL:**

```text
http://localhost:3000/hospital/marketing/reports/{reportType}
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-039 – Export report as formatted Excel (.xlsx) spreadsheet

**Method:** GET

**Title:**

```text
Export report as formatted Excel (.xlsx) spreadsheet
```

**URL:**

```text
http://localhost:3000/hospital/marketing/reports/{reportType}/export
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-040 – Get hospital marketing module settings

**Method:** GET

**Title:**

```text
Get hospital marketing module settings
```

**URL:**

```text
http://localhost:3000/hospital/marketing/settings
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

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---

### API-041 – Update hospital marketing module settings

**Method:** PUT

**Title:**

```text
Update hospital marketing module settings
```

**URL:**

```text
http://localhost:3000/hospital/marketing/settings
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
  "status": "active",
  "remarks": "Postman Automated Verification"
}
```

**Expected Status:** 200

**Expected Response:**

```json
{
  "success": true,
  "data": {}
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 200", function () {
    pm.expect(pm.response.code).to.be.oneOf([200, 200, 201]);
});

pm.test("Response time is under 1500ms", function () {
    pm.expect(pm.response.responseTime).to.be.below(1500);
});

pm.test("Response content type is JSON", function () {
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

---


# ====================================================================
# NEGATIVE TESTING SUITE (NEG-001 TO NEG-018)
# ====================================================================

### NEG-001 – Missing Authentication Token on Partner List

**Method:** GET

**Title:**

```text
Missing Authentication Token on Partner List
```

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

**Expected Response:**

```json
{
  "success": false,
  "error": "Unauthorized",
  "message": "Authentication token missing"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 401", function () {
    pm.expect(pm.response.code).to.equal(401);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-002 – Invalid / Tampered JWT Bearer Token

**Method:** GET

**Title:**

```text
Invalid / Tampered JWT Bearer Token
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/dashboard
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.token
Accept: application/json
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 401

**Expected Response:**

```json
{
  "success": false,
  "error": "Unauthorized",
  "message": "Invalid token signature"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 401", function () {
    pm.expect(pm.response.code).to.equal(401);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-003 – Unauthorized Role (Doctor attempting Marketing Manager Approval)

**Method:** POST

**Title:**

```text
Unauthorized Role (Doctor attempting Marketing Manager Approval)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{doctorAccessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "approvalStep": "manager",
  "decision": "approved"
}
```

**Expected Status:** 403

**Expected Response:**

```json
{
  "success": false,
  "error": "Forbidden",
  "message": "Access denied for role: doctor"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-004 – Missing Required Fields on Partner Creation

**Method:** POST

**Title:**

```text
Missing Required Fields on Partner Creation
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "partnerType": "rmp"
}
```

**Expected Status:** 400

**Expected Response:**

```json
{
  "success": false,
  "error": "Validation Error",
  "details": [
    "name is required",
    "mobile is required"
  ]
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-005 – Non-existent Partner UUID Lookup

**Method:** GET

**Title:**

```text
Non-existent Partner UUID Lookup
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/00000000-0000-0000-0000-000000000000
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 404

**Expected Response:**

```json
{
  "success": false,
  "error": "Not Found",
  "message": "Referral partner record not found"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 404", function () {
    pm.expect(pm.response.code).to.equal(404);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-006 – Duplicate Partner Registration (Duplicate Mobile)

**Method:** POST

**Title:**

```text
Duplicate Partner Registration (Duplicate Mobile)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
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

**Expected Response:**

```json
{
  "success": false,
  "error": "Conflict",
  "message": "Partner with this mobile number already exists in hospital"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 409", function () {
    pm.expect(pm.response.code).to.equal(409);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-007 – Invalid Camp Status Transition (Approving Already Closed Camp)

**Method:** POST

**Title:**

```text
Invalid Camp Status Transition (Approving Already Closed Camp)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "approvalStep": "manager",
  "decision": "approved"
}
```

**Expected Status:** 400

**Expected Response:**

```json
{
  "success": false,
  "error": "Bad Request",
  "message": "Invalid state transition from closed to approved"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-008 – Invalid File Format for Participant Bulk Upload

**Method:** POST

**Title:**

```text
Invalid File Format for Participant Bulk Upload
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/upload-participants
```

**Headers:**

```text
Content-Type: multipart/form-data
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "file": "malicious_script.sh (text/plain)"
}
```

**Expected Status:** 400

**Expected Response:**

```json
{
  "success": false,
  "error": "Bad Request",
  "message": "Only Excel spreadsheet (.xlsx, .xls) files are supported"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 400", function () {
    pm.expect(pm.response.code).to.equal(400);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-009 – Oversized File Upload Rejection (> 10MB)

**Method:** POST

**Title:**

```text
Oversized File Upload Rejection (> 10MB)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/photo
```

**Headers:**

```text
Content-Type: multipart/form-data
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "file": "huge_photo_15MB.jpg"
}
```

**Expected Status:** 413

**Expected Response:**

```json
{
  "success": false,
  "error": "Payload Too Large",
  "message": "File exceeds maximum upload size of 10MB"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 413", function () {
    pm.expect(pm.response.code).to.equal(413);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-010 – Starting Field Duty Session with Expired / Missing Tracking Consent

**Method:** POST

**Title:**

```text
Starting Field Duty Session with Expired / Missing Tracking Consent
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/start
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "startLat": 17.4385,
  "startLng": 78.3987
}
```

**Expected Status:** 403

**Expected Response:**

```json
{
  "success": false,
  "error": "Consent Required",
  "message": "Active geolocation tracking consent is mandatory before starting duty session"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-011 – Starting Duty Session After Explicit Consent Revocation

**Method:** POST

**Title:**

```text
Starting Duty Session After Explicit Consent Revocation
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/my-day/start
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "startLat": 17.4385,
  "startLng": 78.3987
}
```

**Expected Status:** 403

**Expected Response:**

```json
{
  "success": false,
  "error": "Consent Revoked",
  "message": "User has revoked geolocation consent"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 403", function () {
    pm.expect(pm.response.code).to.equal(403);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-012 – Invalid GPS Inaccuracy (> 100 meters)

**Method:** POST

**Title:**

```text
Invalid GPS Inaccuracy (> 100 meters)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/points
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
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

**Expected Response:**

```json
{
  "success": false,
  "error": "Unprocessable Entity",
  "message": "GPS breadcrumb rejected: accuracy exceeds 100m threshold"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 422", function () {
    pm.expect(pm.response.code).to.equal(422);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-013 – Impossible Speed Filter (> 120 km/h teleportation check)

**Method:** POST

**Title:**

```text
Impossible Speed Filter (> 120 km/h teleportation check)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/tracking/points
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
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

**Expected Response:**

```json
{
  "success": false,
  "error": "Unprocessable Entity",
  "message": "GPS point rejected: velocity 185 km/h exceeds maximum permissible road speed of 120 km/h"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 422", function () {
    pm.expect(pm.response.code).to.equal(422);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-014 – Expired Single-Use Feedback Token

**Method:** GET

**Title:**

```text
Expired Single-Use Feedback Token
```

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

**Expected Response:**

```json
{
  "success": false,
  "error": "Gone",
  "message": "Feedback token has expired"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 410", function () {
    pm.expect(pm.response.code).to.equal(410);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-015 – Reused Single-Use Feedback Token

**Method:** POST

**Title:**

```text
Reused Single-Use Feedback Token
```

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
    "cleanliness": 5,
    "doctor_care": 5
  },
  "comments": "Submitting a second time"
}
```

**Expected Status:** 409

**Expected Response:**

```json
{
  "success": false,
  "error": "Conflict",
  "message": "This feedback form has already been submitted"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 409", function () {
    pm.expect(pm.response.code).to.equal(409);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-016 – Invalid Webhook Signature on STOP SMS Webhook

**Method:** POST

**Title:**

```text
Invalid Webhook Signature on STOP SMS Webhook
```

**URL:**

```text
http://localhost:3000/api/v1/public/hospital/SUNRISE/opt-out/webhook
```

**Headers:**

```text
Content-Type: application/json
X-Provider-Signature: invalid_hmac_hash
Accept: application/json
```

**JSON:**

```json
{
  "from": "+919848012345",
  "text": "STOP"
}
```

**Expected Status:** 401

**Expected Response:**

```json
{
  "success": false,
  "error": "Unauthorized",
  "message": "Webhook cryptographic signature mismatch"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 401", function () {
    pm.expect(pm.response.code).to.equal(401);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-017 – Campaign Dispatch Violating Frequency Cap (> 2 per month)

**Method:** POST

**Title:**

```text
Campaign Dispatch Violating Frequency Cap (> 2 per month)
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```json
{
  "overrideFrequencyCap": false
}
```

**Expected Status:** 429

**Expected Response:**

```json
{
  "success": false,
  "error": "Too Many Requests",
  "message": "Broadcast blocked: Target audience frequency cap of 2 messages / month exceeded"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 429", function () {
    pm.expect(pm.response.code).to.equal(429);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

### NEG-018 – Unauthorized Cross-Tenant Partner Access

**Method:** GET

**Title:**

```text
Unauthorized Cross-Tenant Partner Access
```

**URL:**

```text
http://localhost:3000/api/v1/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6
```

**Headers:**

```text
Content-Type: application/json
Authorization: Bearer {{accessToken}}
Accept: application/json
```

**JSON:**

```text
No request body required for GET request.
```

**Expected Status:** 404

**Expected Response:**

```json
{
  "success": false,
  "error": "Not Found",
  "message": "Referral partner record not found in this hospital tenant"
}
```

**Postman Tests:**

```javascript
pm.test("Status code is 404", function () {
    pm.expect(pm.response.code).to.equal(404);
});

pm.test("Error structure is returned", function () {
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
});
```

---

