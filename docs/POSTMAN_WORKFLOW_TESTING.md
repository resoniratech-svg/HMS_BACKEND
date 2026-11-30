# COMPLETE CROSS-ROLE API WORKFLOW TESTING MANUAL

This manual details the step-by-step cross-role execution sequences for the primary hospital operational workflows. Each workflow documents participating roles, prerequisites, ordered endpoints, actual real IDs, payload structures, database validations, and failure assertions.

---

## WF-001: OPD Lifecycle (Patient Registration -> Consultation -> Billing -> Pharmacy Dispensation)

**Participating Roles:**
1. `receptionist` (Registration Clerk)
2. `doctor` (Consultant)
3. `accounts` (Billing Cashier)
4. `pharmacist` (Dispensing Pharmacist)

**Prerequisite Verified Entities:**
- Hospital ID: `0add58bb-8e09-4373-9f0b-66ad5e34e9e6`
- Department ID: `0830d0f5-7a5e-496f-8815-238984d0ff31`
- Doctor User ID: `0d4c81a7-08c3-4571-a83c-138d4057c495`

### Step 1: Receptionist Registers Patient
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/reception/patients`
- **Headers:**
  ```http
  Content-Type: application/json
  Authorization: Bearer {{receptionistToken}}
  ```
- **Request JSON:**
  ```json
  {
    "fullName": "Workflow Test Patient",
    "gender": "male",
    "dob": "1992-06-15",
    "mobile": "9876543210",
    "city": "Hyderabad"
  }
  ```
- **Expected Status:** `201 Created`
- **Postman Capture:**
  ```javascript
  pm.test("Patient created", function () {
      var json = pm.response.json();
      pm.environment.set("currentPatientId", json.data ? json.data.id : json.id);
  });
  ```

### Step 2: Receptionist Schedules OPD Encounter
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/reception/encounters`
- **Request JSON:**
  ```json
  {
    "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
    "encounterType": "opd",
    "departmentId": "0830d0f5-7a5e-496f-8815-238984d0ff31",
    "doctorUserId": "0d4c81a7-08c3-4571-a83c-138d4057c495",
    "scheduledAt": "2026-11-28T10:30:00.000Z"
  }
  ```
- **Expected Status:** `201 Created`
- **Postman Capture:** Set `currentEncounterId`.

### Step 3: Doctor Records Clinical Consultation & Prescription
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/doctor/encounters/035f99f9-0e10-4f34-a432-2d66c10f4000/consultation`
- **Headers:**
  ```http
  Content-Type: application/json
  Authorization: Bearer {{doctorToken}}
  ```
- **Request JSON:**
  ```json
  {
    "chiefComplaints": "Persistent fever and headache for 3 days",
    "examination": "BP: 120/80, Pulse: 78, Temp: 100.2F",
    "diagnosis": "Viral Pyrexia",
    "prescriptions": [
      {
        "itemId": "13613d6f-1f19-4466-8f04-64bc3d7fba79",
        "dosage": "500mg",
        "frequency": "TDS",
        "durationDays": 5
      }
    ]
  }
  ```
- **Expected Status:** `200 OK`

### Step 4: Accounts Cashier Generates & Settles Bill
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/accounts/bills/generate`
- **Headers:**
  ```http
  Content-Type: application/json
  Authorization: Bearer {{accountsToken}}
  ```
- **Request JSON:**
  ```json
  {
    "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
    "encounterId": "035f99f9-0e10-4f34-a432-2d66c10f4000",
    "settlementMode": "cash",
    "amountPaid": 650.00
  }
  ```
- **Expected Status:** `200 OK`

### Step 5: Pharmacist Dispenses Prescribed Medication
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/pharmacy/dispensations`
- **Headers:**
  ```http
  Content-Type: application/json
  Authorization: Bearer {{pharmacistToken}}
  ```
- **Request JSON:**
  ```json
  {
    "encounterId": "035f99f9-0e10-4f34-a432-2d66c10f4000",
    "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
    "items": [
      {
        "itemId": "13613d6f-1f19-4466-8f04-64bc3d7fba79",
        "quantity": 15,
        "batchNumber": "BATCH-2026-A"
      }
    ]
  }
  ```
- **Expected Status:** `200 OK`
- **Database Verification:**
  - `encounters.status` updated to `completed`
  - `bills.status` updated to `settled`
  - `stock_movements` table records decrement in inventory for item `13613d6f-1f19-4466-8f04-64bc3d7fba79`.

---

## WF-002: IPD Admission, Nursing Vitals & Bed Transfer

**Participating Roles:**
1. `receptionist` (IPD Admission Desk)
2. `nurse` (Staff Nurse / Charge Nurse)
3. `doctor` (Treating Physician)

### Step 1: Admit Patient to IPD Ward
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/reception/admissions`
- **Request JSON:**
  ```json
  {
    "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
    "departmentId": "0830d0f5-7a5e-496f-8815-238984d0ff31",
    "admittingDoctorId": "0d4c81a7-08c3-4571-a83c-138d4057c495",
    "bedLocationId": "05be92f3-fe26-4ad0-b873-423181457528",
    "admissionType": "planned"
  }
  ```
- **Expected Status:** `201 Created`

### Step 2: Nurse Charts Hourly Vitals & Intake/Output
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/nurse/vitals`
- **Request JSON:**
  ```json
  {
    "encounterId": "035f99f9-0e10-4f34-a432-2d66c10f4000",
    "pulse": 82,
    "systolic": 125,
    "diastolic": 82,
    "temperature": 98.6,
    "respiratoryRate": 18,
    "spO2": 99
  }
  ```
- **Expected Status:** `201 Created`

### Step 3: Bed Transfer to ICU / Step-Down
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/nurse/bed-transfers`
- **Request JSON:**
  ```json
  {
    "encounterId": "035f99f9-0e10-4f34-a432-2d66c10f4000",
    "targetBedLocationId": "05be92f3-fe26-4ad0-b873-423181457528",
    "transferReason": "Post-operative monitoring"
  }
  ```
- **Expected Status:** `200 OK`

---

## WF-003: Emergency Patient Triage & MLC Protocol

**Participating Roles:**
1. `receptionist` (Emergency Desk)
2. `doctor` (Emergency Physician / Resident)
3. `manager_on_duty` (Shift MOD Officer)

### Step 1: Emergency Red/Orange Triage Intake
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/reception/emergency/triage`
- **Request JSON:**
  ```json
  {
    "fullName": "Emergency Trauma Patient",
    "gender": "male",
    "triageLevel": "red",
    "isMlc": true,
    "mlcDetails": {
      "policeStation": "Cyberabad Central",
      "constableName": "PC 4120",
      "incidentNature": "Road Traffic Accident"
    }
  }
  ```
- **Expected Status:** `201 Created`

### Step 2: Emergency Doctor Break-Glass Full Access
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/doctor/patients/006a6f2c-987e-4478-86fe-cbe1dcbaab54/break-glass`
- **Request JSON:**
  ```json
  {
    "reason": "Immediate emergency resuscitation and surgical intervention"
  }
  ```
- **Expected Status:** `200 OK`

### Step 3: Manager on Duty Incident Logging
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/mod/incidents`
- **Request JSON:**
  ```json
  {
    "shiftId": "shift11-1111-1111-1111-111111111111",
    "category": "clinical",
    "severity": "major",
    "description": "Mass casualty protocol activated - 3 incoming trauma cases."
  }
  ```
- **Expected Status:** `201 Created`

---

## WF-004: Manager on Duty (MOD) Shift Lifecycle & Handovers

**Participating Roles:**
1. `manager_on_duty` (Outgoing Officer)
2. `manager_on_duty` (Incoming Officer)

### Step 1: Shift Check-in & Round Inspections
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/mod/shifts/check-in`
- **Request JSON:**
  ```json
  {
    "shiftDate": "2026-11-28",
    "shiftName": "Night Shift"
  }
  ```
- **Expected Status:** `200 OK`

### Step 2: Record Round Observations
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/mod/rounds`
- **Request JSON:**
  ```json
  {
    "shiftId": "shift11-1111-1111-1111-111111111111",
    "area": "ICU & Emergency",
    "status": "normal",
    "notes": "All oxygen manifold pressures verified normal."
  }
  ```
- **Expected Status:** `201 Created`

### Step 3: Outgoing Shift Handover Sign-off
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/mod/handovers`
- **Request JSON:**
  ```json
  {
    "shiftId": "shift11-1111-1111-1111-111111111111",
    "incomingModUserId": "0d4c81a7-08c3-4571-a83c-138d4057c495",
    "pendingTasks": "Verify blood bank crossmatch for OT 2 morning schedule"
  }
  ```
- **Expected Status:** `200 OK`

---

## WF-005: Marketing Campaign, Lead Capture & Referral Doctor Payout

**Participating Roles:**
1. `marketing` (Marketing Manager / Field Executive)
2. `accounts` (Finance Manager)

### Step 1: Create Community Health Camp
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/camps`
- **Request JSON:**
  ```json
  {
    "name": "Mega Free Diabetes & Cardiac Camp",
    "campDate": "2026-12-05",
    "venue": "Community Hall, Jubilee Hills",
    "targetAudience": 250
  }
  ```
- **Expected Status:** `201 Created`

### Step 2: Register Attending Lead
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/leads`
- **Request JSON:**
  ```json
  {
    "fullName": "Health Camp Attendee",
    "mobile": "9887766554",
    "interestedServices": ["Cardiology Consultation", "Lipid Profile"],
    "source": "camp"
  }
  ```
- **Expected Status:** `201 Created`

### Step 3: Match Lead with Referring Partner Doctor
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/match`
- **Request JSON:**
  ```json
  {
    "partnerId": "0ca77ec5-f7fe-48ec-bb5c-f11333c56cec",
    "patientId": "006a6f2c-987e-4478-86fe-cbe1dcbaab54",
    "commissionPercentage": 10.0
  }
  ```
- **Expected Status:** `200 OK`
