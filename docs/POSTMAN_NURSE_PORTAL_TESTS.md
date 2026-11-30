# Nurse Portal — Complete Postman API Testing Manual

A comprehensive, production-grade Postman test manual covering **every single endpoint, clinical action, and statutory workflow** available in the Hospital Management System (HMS) Nurse Portal backend.

---

## ⚙️ Postman Environment Setup

Create an Environment in Postman named `HMS-Nurse-Local` with the following variables:

| Variable | Initial / Current Value | Description |
| :--- | :--- | :--- |
| `baseUrl` | `http://localhost:3000` | Host origin matching your Postman Environment |
| `authUrl` | `http://localhost:3000/api/v1/hospital/auth` | Base path for auth login |
| `token` / `nurseToken` | *(set automatically from Login)* | JWT Bearer token of primary nurse |
| `secondNurseToken` | *(set automatically)* | JWT token of second witness nurse |
| `encounterId` | `{{encounterId}}` | Active admitted patient encounter UUID |
| `patientId` | `{{patientId}}` | Patient UUID |
| `wardId` | `{{wardId}}` | Ward location UUID |
| `bedId` | `{{bedId}}` | Bed location UUID |
| `surgeryId` | `{{surgeryId}}` | Scheduled surgery UUID |
| `administrationId`| `{{administrationId}}` | MAR dose administration UUID |
| `deviceId` | `{{deviceId}}` | Line / drain / catheter UUID |
| `taskId` | `{{taskId}}` | Nursing task UUID |
| `orderId` | `{{orderId}}` | Service order / sample order UUID |
| `confirmToken` | `{{confirmToken}}` | Short-lived 2-min double-check token |

### Common Headers for Requests:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```
*(Note: If you use `{{nurseToken}}`, the login test script sets both `token` and `nurseToken` simultaneously).*

---

## Table of Contents
1. [0. Authentication & Credentials](#0-authentication--credentials-pre-requisite)
2. [1. Auth & Verification Tokens](#1-auth--verification-tokens-phase-1)
3. [2. Staffing, Assignments & Ward Board](#2-staffing-assignments--ward-board-phase-2)
4. [3. Patient Workspace & Admissions](#3-patient-workspace--admissions-phase-2)
5. [4. Bedside Vitals, NEWS2 & EWS Alerts](#4-bedside-vitals-news2--ews-alerts-phase-3)
6. [5. OPD Vitals Station](#5-opd-vitals-station-phase-3)
7. [6. Fluid Balance (Intake / Output) & Continuous Infusions](#6-fluid-balance-intake--output--continuous-infusions-phase-3)
8. [7. Medication Administration Record — MAR](#7-medication-administration-record--mar-phase-4)
9. [8. Controlled Drugs & Narcotics Register](#8-controlled-drugs--narcotics-register-phase-4)
10. [9. Blood Transfusions](#9-blood-transfusions-phase-4)
11. [10. Doctor Verbal Orders](#10-doctor-verbal-orders-phase-4)
12. [11. Nursing Tasks & Sample Collection](#11-nursing-tasks--sample-collection-phase-5)
13. [12. Care Plans & Clinical Assessments](#12-care-plans--clinical-assessments-phase-5)
14. [13. Lines, Drains, Catheters & Wounds](#13-lines-drains-catheters--wounds-phase-5)
15. [14. Ward Pharmacy Indents & Consumables](#14-ward-pharmacy-indents--consumables-phase-5)
16. [15. Emergency & Acuity Triage](#15-emergency--acuity-triage-phase-6)
17. [16. Clinical Alerts & SBAR Shift Handover](#16-clinical-alerts--sbar-shift-handover)
18. [17. Operating Theatre (OT) & Recovery — PACU](#17-operating-theatre-ot--recovery--pacu-phase-7)
19. [18. Critical Care — ICU & NICU Flow Sheets](#18-critical-care--icu--nicu-flow-sheets-phase-7)
20. [19. Labour Room & Childbirth Delivery](#19-labour-room--childbirth-delivery-phase-8)
21. [20. Dialysis & Day-Care](#20-dialysis--day-care-phase-8)
22. [21. Discharge, Last Offices & Death Protocol](#21-discharge-last-offices--death-protocol-phase-8)
23. [22. Clinical Incident & Safety Event Reporting](#22-clinical-incident--safety-event-reporting-phase-8)
24. [23. Dashboard & Real-Time Polling](#23-dashboard--real-time-polling-phase-9)
25. [24. Regulatory Clinical Reports & PDF Prints](#24-regulatory-clinical-reports--pdf-prints-phase-9)
26. [25. Offline Downtime Paper-Chart Recovery](#25-offline-downtime-paper-chart-recovery-phase-9)

---

## 0. Authentication & Credentials (Pre-Requisite)

### 0.1 Login as Primary Staff Nurse
* **Method & URL:** `POST {{authUrl}}/login`
* **Headers:** `Content-Type: application/json`
* **Body:**
```json
{
  "emailOrMobile": "nurse.primary@hms.local",
  "password": "NursePassword@123"
}
```
* **Postman Test Script:**
```javascript
const res = pm.response.json();
pm.environment.set("nurseToken", res.data.accessToken || res.data.token);
pm.environment.set("token", res.data.accessToken || res.data.token);
```

### 0.2 Login as Second Nurse (Witness / Double-Check)
* **Method & URL:** `POST {{authUrl}}/login`
* **Headers:** `Content-Type: application/json`
* **Body:**
```json
{
  "emailOrMobile": "nurse.witness@hms.local",
  "password": "WitnessPassword@123"
}
```
* **Postman Test Script:**
```javascript
const res = pm.response.json();
pm.environment.set("secondNurseToken", res.data.accessToken || res.data.token);
```

---

## 1. Auth & Verification Tokens (Phase 1)

### 1.1 Generate Second-Person Confirmation Token (Double-Check / Witness)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/auth/confirm`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "email": "nurse.witness@hms.local",
  "password": "WitnessPassword@123",
  "purpose": "double_check"
}
```
* **Postman Test Script:**
```javascript
const res = pm.response.json();
pm.environment.set("confirmToken", res.data.token || res.data.confirmToken);
```

### 1.2 Request Emergency Break-Glass Access
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/patients/{{patientId}}/break-glass`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "reason": "Emergency resuscitation in transit, bed assignment pending",
  "encounterId": "{{encounterId}}"
}
```

---

## 2. Staffing, Assignments & Ward Board (Phase 2)

### 2.1 Get Ward Staffing & Acuity Ratios
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/staffing?wardId={{wardId}}&date=2026-10-28`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 2.2 Create Bedside Nurse Bed Assignment
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/assignments`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "wardId": "{{wardId}}",
  "nurseUserId": "{{nurseUserId}}",
  "bedIds": ["{{bedId}}"],
  "shiftDate": "2026-10-28",
  "shiftName": "Morning",
  "validFrom": "2026-10-28T07:00:00.000Z",
  "validTo": "2026-10-28T15:00:00.000Z",
  "assignmentType": "primary"
}
```

### 2.3 Update Assignment (Modify Assigned Beds)
* **Method & URL:** `PATCH {{baseUrl}}/api/v1/hospital/nurse/assignments/{{assignmentId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "bedIds": ["{{bedId}}", "{{anotherBedId}}"]
}
```

### 2.4 End Bed Assignment Early
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/assignments/{{assignmentId}}/end`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 2.5 Create Break Cover Assignment
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/assignments/break-cover`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "wardId": "{{wardId}}",
  "originalNurseUserId": "{{nurseUserId}}",
  "coverNurseUserId": "{{secondNurseUserId}}",
  "bedIds": ["{{bedId}}"],
  "validFrom": "2026-10-28T12:00:00.000Z",
  "validTo": "2026-10-28T13:00:00.000Z",
  "reason": "Lunch break coverage"
}
```

### 2.6 Mark Nurse Absent & Reassign Beds
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/staffing/absent`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "nurseUserId": "{{nurseUserId}}",
  "wardId": "{{wardId}}",
  "shiftDate": "2026-10-28",
  "shiftName": "Morning",
  "reason": "Sudden medical leave"
}
```

### 2.7 Get Live Ward Board
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/ward-board?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 3. Patient Workspace & Admissions (Phase 2)

### 3.1 Get My Patients List
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/my-patients`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 3.2 Get Inpatient Clinical Workspace
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/patients/{{encounterId}}/workspace`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 3.3 Get Patient Timeline Stream
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/timeline?since=2026-10-28T00:00:00.000Z`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 3.4 Mark Encounter Viewed (Audit Trail)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/viewed`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 3.5 Get Incoming Reserved Admissions
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/incoming?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 3.6 Check-in Patient into Bed (Wristband Scan)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/beds/{{bedId}}/receive`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "encounterId": "{{encounterId}}",
  "identity": {
    "identityMethod": "scan",
    "scannedValue": "P-20260001"
  }
}
```

### 3.7 Initiate Inpatient Ward Transfer Handover
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/transfer-handover`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "targetWardId": "{{targetWardId}}",
  "targetBedId": "{{targetBedId}}",
  "sbar": {
    "situation": "Transferring from Step-down Ward to General Ward",
    "background": "Day 3 post-op Laparoscopic Cholecystectomy",
    "assessment": "Hemodynamically stable, tolerating soft oral diet",
    "recommendation": "Continue oral antibiotics and step down IV fluids"
  },
  "dripsAndRates": "Normal Saline @ 50 ml/hr",
  "linesDrains": "Right hand 20G IV cannula in situ"
}
```

### 3.8 List Incoming Ward Transfers
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/transfers/incoming?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 3.9 Accept Ward Transfer & Release Old Bed
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/transfers/{{encounterId}}/accept`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "targetBedId": "{{targetBedId}}",
  "reason": "transfer_accepted"
}
```

---

## 4. Bedside Vitals, NEWS2 & EWS Alerts (Phase 3)

### 4.1 Record Bedside Vital Signs Set (Auto NEWS2 / PEWS)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/vitals`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "temp": 37.2,
  "pulse": 82,
  "bpSys": 124,
  "bpDia": 82,
  "rr": 16,
  "spo2": 98,
  "o2Support": false,
  "avpu": "A",
  "gcs": 15,
  "pain": 2,
  "sugar": 110,
  "height": 172,
  "weight": 70.5,
  "note": "Patient resting comfortably"
}
```

### 4.2 Get Encounter Vitals History
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/vitals`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 4.3 Correct an Erroneous Vital Reading
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/vitals/{{observationId}}/correct`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "correctedValueNum": 120,
  "reason": "Typo error: recorded 210 systolic instead of 120"
}
```

### 4.4 List Patients with Overdue Vitals
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/vitals/due?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 5. OPD Vitals Station (Phase 3)

### 5.1 Get OPD Vitals Queue
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/opd-vitals/queue?departmentId={{departmentId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 5.2 Record OPD Pre-Consultation Vitals & BMI
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/opd-vitals/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "height": 168,
  "weight": 68.5,
  "bpSys": 122,
  "bpDia": 78,
  "pulse": 76,
  "temp": 36.8,
  "spo2": 99,
  "pain": 0
}
```

---

## 6. Fluid Balance (Intake / Output) & Continuous Infusions (Phase 3)

### 6.1 Record Fluid Intake (Oral / IV / Feeds / Blood)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/intake`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "subType": "oral",
  "volumeMl": 250,
  "fluidName": "Water / Clear liquids",
  "note": "Taken with morning medications"
}
```

### 6.2 Record Fluid Output (Urine / Drain / Vomit / NG)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/output`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "subType": "urine",
  "volumeMl": 400,
  "color": "straw_clear",
  "note": "Spontaneous voiding"
}
```

### 6.3 Get 24-Hour Intake & Output Balance
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/intake-output`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 6.4 Record IV Infusion Event (Start / Rate Change / Titrate / Stop)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/infusions`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "medicationOrderId": "{{medicationOrderId}}",
  "solutionName": "0.9% Normal Saline 500ml",
  "eventType": "start",
  "rateMlPerHour": 100,
  "volumeMl": 500,
  "site": "Left forearm 20G",
  "isHighAlert": false
}
```

### 6.5 Record High-Alert Infusion Titration (Requires Witness Token)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/infusions`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "medicationOrderId": "{{medicationOrderId}}",
  "solutionName": "Noradrenaline 4mg in 50ml D5W",
  "eventType": "titrate",
  "rateMlPerHour": 12,
  "isHighAlert": true,
  "secondPersonToken": "{{confirmToken}}",
  "note": "Titrated up for MAP target > 65"
}
```

### 6.6 List Running and Past Infusions
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/infusions`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 7. Medication Administration Record — MAR (Phase 4)

### 7.1 View Patient MAR Chart
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/mar`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 7.2 Generate Scheduled MAR Doses for Doctor Orders
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/mar/schedule`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "windowHours": 24
}
```

### 7.3 Get Ward Medication Round Due List
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/medication-round?wardId={{wardId}}&windowMins=60`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 7.4 Administer Scheduled Dose (Wristband Scan Match)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/administrations/{{administrationId}}/give`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "identity": {
    "identityMethod": "scan",
    "scannedValue": "P-20260001"
  },
  "doseGiven": "500",
  "doseUnit": "mg",
  "route": "oral",
  "batchNo": "PCM-998811"
}
```

### 7.5 Mark Dose Not Given / Refused / Patient NPO
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/administrations/{{administrationId}}/not-given`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "status": "refused",
  "reason": "Patient vomited 5 minutes prior, refused oral medication"
}
```

### 7.6 Hold Scheduled Dose (Pending Lab / Doctor Review)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/administrations/{{administrationId}}/hold`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "reason": "Withheld Digoxin dose due to pulse < 55 bpm, doctor informed"
}
```

### 7.7 Administer PRN (SOS) Medication Dose
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/prn`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "medicationOrderId": "{{medicationOrderId}}",
  "identity": {
    "identityMethod": "manual"
  },
  "doseGiven": "4",
  "doseUnit": "mg",
  "route": "iv",
  "reason": "Post-op pain score 7/10"
}
```

### 7.8 Record PRN Medication Clinical Effectiveness
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/administrations/{{administrationId}}/prn-effect`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "effect": "Pain score decreased from 7/10 to 2/10 at 45-minute re-evaluation"
}
```

### 7.9 Administer Immediate STAT Medication Dose
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/stat`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "medicationOrderId": "{{medicationOrderId}}",
  "identity": {
    "identityMethod": "scan",
    "scannedValue": "P-20260001"
  },
  "doseGiven": "100",
  "doseUnit": "mg",
  "route": "iv_push"
}
```

### 7.10 Correct Administration Chart Entry
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/administrations/{{administrationId}}/correct`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "doseGiven": "250",
  "doseUnit": "mg",
  "reason": "Corrected dosage charted: patient received 250mg, mistakenly logged as 500mg"
}
```

---

## 8. Controlled Drugs & Narcotics Register (Phase 4)

### 8.1 View Ward Controlled Drug Register
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/controlled-drugs?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 8.2 Perform Shift Cupboard Count (Dual Nurse Witness)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/controlled-drugs/count`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "wardId": "{{wardId}}",
  "itemId": "{{narcoticItemId}}",
  "shiftDate": "2026-10-28",
  "shiftName": "Morning",
  "countedBalance": 20,
  "secondNurseToken": "{{confirmToken}}"
}
```

### 8.3 Record Controlled Drug Entry (Receipt / Issue / Waste)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/controlled-drugs/{{registerId}}/entry`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body (Cupboard Receipt Example):**
```json
{
  "type": "receive",
  "qty": 5,
  "remarks": "Received 5 ampoules Morphine Sulfate 10mg/mL from Central Pharmacy"
}
```

---

## 9. Blood Transfusions (Phase 4)

### 9.1 Initiate Blood Transfusion (Dual-Nurse Verification)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/transfusions`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "serviceOrderId": "{{bloodServiceOrderId}}",
  "identityMethod": "scan",
  "scannedValue": "P-26066519-66",
  "unitBarcode": "BAG-PRBC-778899",
  "donorBloodGroup": "O+",
  "componentType": "PRBC",
  "expiryDate": "2026-11-28T00:00:00.000Z",
  "compatibilityConfirmed": true,
  "secondNurseToken": "{{confirmToken}}",
  "baselineVitals": {
    "temp": 36.6,
    "pulse": 78,
    "bpSys": 120,
    "bpDia": 80,
    "rr": 16,
    "spo2": 99
  }
}
```

### 9.2 Record 15-Minute Transfusion Reaction Check
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/transfusions/{{administrationId}}/reaction-check`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "checkMinute": 15,
  "hasReaction": false,
  "vitals": {
    "temp": 36.7,
    "pulse": 80,
    "bpSys": 122,
    "bpDia": 82,
    "rr": 16,
    "spo2": 99
  }
}
```

### 9.3 Complete Blood Transfusion Unit
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/transfusions/{{administrationId}}/complete`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "totalVolumeMl": 350,
  "postVitals": {
    "temp": 36.8,
    "pulse": 76,
    "bpSys": 120,
    "bpDia": 80,
    "rr": 16,
    "spo2": 99
  }
}
```

---

## 10. Doctor Verbal Orders (Phase 4)

### 10.1 Record Emergency Verbal / Phone Order (Read-Back)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/verbal-orders`
* **Headers:** `Authorization: Bearer {{token}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "doctorUserId": "{{doctorId}}",
  "medicationName": "Furosemide (Lasix)",
  "formPrefix": "INJ",
  "dose": "40",
  "doseUnit": "mg",
  "route": "iv",
  "orderKind": "stat",
  "readBackConfirmed": true,
  "emergencyReason": "Patient acute respiratory distress and pulmonary congestion"
}
```

### 10.2 List Orders Awaiting Doctor Co-Signature
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/verbal-orders/pending?doctorId={{doctorId}}`
* **Headers:** `Authorization: Bearer {{token}}`

---

## 11. Nursing Tasks & Sample Collection (Phase 5)

### 11.1 List Shift Nursing Tasks
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/tasks?scope=mine&status=pending`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 11.2 Create Ad-hoc Nursing Task
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/tasks`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "encounterId": "{{encounterId}}",
  "title": "Check surgical dressing for strike-through bleeding",
  "priority": "urgent",
  "dueAt": "2026-10-28T14:00:00.000Z"
}
```

### 11.3 Complete Nursing Task
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/tasks/{{taskId}}/complete`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 11.4 Escalate Nursing Task to STAT Priority
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/tasks/{{taskId}}/escalate`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "reason": "Patient deteriorating, requires immediate assistance"
}
```

### 11.5 Mark Task Not Done with Mandatory Reason
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/tasks/{{taskId}}/not-done`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "notDoneReason": "Patient was in CT scan during scheduled nebulization window"
}
```

### 11.6 Delegate Task to Peer Nurse
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/tasks/{{taskId}}/delegate`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "targetNurseUserId": "{{secondNurseUserId}}",
  "reason": "Called away to assist with Code Blue in emergency"
}
```

### 11.7 Carry Over Task to Next Shift
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/tasks/{{taskId}}/carry-over`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "newDueAt": "2026-10-28T16:00:00.000Z",
  "reason": "Awaiting evening blood culture bottle delivery from central store"
}
```

### 11.8 List Diagnostic Sample Collection Orders
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/sample-collections?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 11.9 Collect Diagnostic Blood Specimen (Barcode Scan)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/sample-collections/{{orderId}}/collect`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "specimenBarcode": "SPEC-CBC-202601",
  "identityMethod": "scan",
  "scannedWristbandValue": "P-20260001",
  "sentToLab": true,
  "notes": "Venipuncture right antecubital fossa without difficulty"
}
```

### 11.10 Mark Specimen Dispatched to Laboratory
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/sample-collections/{{orderId}}/sent`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 12. Care Plans & Clinical Assessments (Phase 5)

### 12.1 View Patient Nursing Care Plans
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/care-plans`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 12.2 Create Problem-Oriented Nursing Care Plan
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/care-plans`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "diagnosis": "Impaired physical mobility related to right hip arthroplasty",
  "problems": [
    {
      "problem": "Impaired physical mobility",
      "goals": [
        {
          "goal": "Patient will ambulate 15 meters with walker by post-op Day 2",
          "targetDate": "2026-10-30T10:00:00.000Z"
        }
      ],
      "interventions": [
        "Reposition every 2 hours while in bed",
        "Assist with walker ambulation twice daily",
        "Assess pain 30 minutes prior to physical therapy"
      ]
    }
  ],
  "reviewDate": "2026-10-30T10:00:00.000Z"
}
```

### 12.3 Evaluate Nursing Care Plan Goals
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/care-plans/{{noteId}}/evaluate`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "carePlanNoteId": "{{noteId}}",
  "evaluations": [
    {
      "goal": "Patient will ambulate 15 meters with walker by post-op Day 2",
      "status": "partially_met",
      "note": "Patient ambulated 10 meters with walker, mild pain reported"
    }
  ],
  "overallOutcome": "Progressing well towards mobilization goal, continue assisted walker sessions",
  "revisedInterventions": [
    "Assist with walker ambulation twice daily with physio support"
  ]
}
```

### 12.4 Record Clinical Risk Assessment (Morse Fall / Braden)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/assessments`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "assessmentType": "fall_risk",
  "scores": {
    "historyOfFalls": 25,
    "secondaryDiagnosis": 15,
    "ambulatoryAid": 15,
    "ivAccess": 20,
    "gait": 10,
    "mentalStatus": 0
  },
  "riskLevel": "high",
  "findings": "Morse Fall Score = 85 (High Fall Risk)",
  "plan": "Apply yellow fall-risk wristband, bed rails up x2, call bell within reach"
}
```

### 12.5 Record Shift Nursing Progress Note
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/nursing-notes`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "note": "Patient calm and resting in bed. Surgical site dressing dry and intact. No active complaints.",
  "shiftName": "Morning",
  "keyEvents": ["IV line site rotated", "Wound dressing inspected", "Mobilized with nurse assistance"]
}
```

---

## 13. Lines, Drains, Catheters & Wounds (Phase 5)

### 13.1 Insert Invasive Device (Cannula / Foley / CVC)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/devices`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "deviceType": "iv_cannula",
  "site": "Left cephalic vein",
  "size": "20G",
  "insertedAt": "2026-10-28T09:30:00.000Z",
  "details": {
    "notes": "Aseptic technique used, flushed with saline, patent without resistance"
  }
}
```

### 13.2 Perform Daily Site Inspection & VIP Phlebitis Scoring
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/devices/{{deviceId}}/check`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "redness": false,
  "swelling": false,
  "tenderness": false,
  "phlebitisScore": 0,
  "dressingIntact": true,
  "patency": true,
  "notes": "Cleaned site with chlorhexidine, transparent dressing reapplied"
}
```

### 13.3 Remove Invasive Device
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/devices/{{deviceId}}/remove`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "removalReason": "Treatment completed, patient tolerating oral medications",
  "removedAt": "2026-10-28T16:00:00.000Z"
}
```

### 13.4 Record Pressure Ulcer / Wound Staging Assessment
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/wounds`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "site": "Sacrum",
  "woundType": "pressure_sore",
  "woundStage": "stage_2",
  "lengthCm": 3.0,
  "widthCm": 2.5,
  "depthCm": 0.2,
  "tunneling": false,
  "exudate": "scant",
  "exudateType": "serous",
  "woundBed": "granulating",
  "dressingType": "Hydrocolloid dressing",
  "treatmentPlan": "Clean with normal saline, apply hydrocolloid dressing, offload sacral pressure",
  "reviewDueDays": 3
}
```

### 13.5 Upload Wound Progress Photo (Multipart Form)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/devices/{{deviceId}}/photos`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | *(Postman automatically sets `multipart/form-data`)*
* **Body (form-data):**
  * `photo`: *(File select: image.jpg)*
  * `caption`: `Text: "Sacral wound post-debridement Day 3"`
  * `woundStage`: `Text: "stage_2"`

---

## 14. Ward Pharmacy Indents & Consumables (Phase 5)

### 14.1 Create Ward Medication Indent to Pharmacy Store
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/indents`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "fromLocationId": "{{wardId}}",
  "toLocationId": "{{pharmacyStoreLocationId}}",
  "priority": "urgent",
  "lines": [
    {
      "itemId": "{{medicationItemId}}",
      "quantity": 10,
      "medicationOrderId": "{{medicationOrderId}}",
      "encounterId": "{{encounterId}}"
    }
  ]
}
```

### 14.2 Confirm Receipt of Indented Stock from Pharmacy
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/indents/{{indentId}}/receive`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 14.3 Return Unused Medicines to Pharmacy Store (Credit)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/returns`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "encounterId": "{{encounterId}}",
  "fromLocationId": "{{wardId}}",
  "toLocationId": "{{pharmacyStoreLocationId}}",
  "lines": [
    {
      "itemId": "{{medicationItemId}}",
      "quantity": 5,
      "medicationOrderId": "{{medicationOrderId}}",
      "reason": "Medication discontinued by doctor"
    }
  ]
}
```

### 14.4 Post Bedside Consumable Usage to Patient Bill
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/consumables/use`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "encounterId": "{{encounterId}}",
  "wardLocationId": "{{wardId}}",
  "itemId": "{{cannulaItemId}}",
  "quantity": 1
}
```

---

## 15. Emergency & Acuity Triage (Phase 6)

### 15.1 View Live Emergency Waiting Board
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/emergency/board`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 15.2 Perform Emergency Acuity Triage (ESI Classification)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/emergency/{{encounterId}}/triage`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "category": "yellow",
  "chiefComplaint": "Severe abdominal pain radiating to right lower quadrant",
  "mlc": false,
  "painScore": 8,
  "gcs": 15,
  "vitals": {
    "temp": 38.2,
    "pulse": 104,
    "bpSys": 118,
    "bpDia": 76,
    "rr": 20,
    "spo2": 98
  }
}
```

### 15.3 Record Resuscitation / Code Blue Event
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/emergency/{{encounterId}}/code-blue`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "eventAt": "2026-10-29T05:00:00.000Z",
  "initialRhythm": "VF",
  "outcome": "ongoing",
  "cprCycles": [
    {
      "cycleNumber": 1,
      "startedAt": "2026-10-29T05:00:30.000Z",
      "rhythm": "VF",
      "compressionRate": 110,
      "roscChecked": true,
      "roscPresent": false
    }
  ],
  "defibrillations": [
    {
      "shockNumber": 1,
      "shockAt": "2026-10-29T05:01:00.000Z",
      "energyJoules": 200,
      "rhythmPostShock": "VF"
    }
  ],
  "medications": [
    {
      "drug": "Adrenaline",
      "dose": "1mg",
      "route": "IV",
      "givenAt": "2026-10-29T05:01:30.000Z"
    }
  ],
  "notes": "First defibrillation delivered, CPR resumed immediately for 2 minutes"
}
```

### 15.4 Perform Daily Crash Cart Tamper-Seal Inspection
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/emergency/crash-cart/inspection`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "locationId": "{{wardId}}",
  "area": "Emergency Resuscitation Bay A",
  "cartIdentifier": "CART-ER-01",
  "tamperTagNo": "SEAL-2026-9901",
  "sealIntact": true,
  "defibrillatorStatus": "pass",
  "defibrillatorBatteryPercent": 100,
  "oxygenCylinderPsi": 2000,
  "suctionWorking": true,
  "airwayBoxChecked": true,
  "emergencyDrugsChecked": true,
  "checklistNotes": "Daily morning crash cart check completed, seal intact"
}
```

---

## 16. Clinical Alerts & SBAR Shift Handover

### 16.1 List Active Unit Clinical Alerts
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/alerts?status=active`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 16.2 Acknowledge Clinical Alert
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/alerts/{{alertId}}/acknowledge`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "actionNote": "Doctor informed of SpO2 drop to 91%, oxygen started via nasal cannula @ 2L/min"
}
```

### 16.3 Escalate Patient to Doctor (SBAR Format)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/encounters/{{encounterId}}/escalate`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "urgency": "urgent",
  "toRoleCode": "duty_doctor",
  "sbar": {
    "situation": "Patient experiencing sudden sharp chest pain radiating to jaw",
    "background": "Known history of coronary artery disease, Day 2 post-op",
    "assessment": "Pale, diaphoretic, BP 160/98, Pulse 110 bpm, SpO2 93%",
    "recommendation": "Requesting immediate bedside evaluation and urgent 12-lead ECG"
  }
}
```

### 16.4 Get Draft SBAR Shift Handover Summary
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/handovers/draft?shift=Morning`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 16.5 Submit & Sign SBAR Shift Handover
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/handovers`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "wardIds": ["{{wardId}}"],
  "shiftName": "Morning",
  "toUserId": "{{secondNurseUserId}}",
  "content": {
    "patients": [
      {
        "patientId": "{{patientId}}",
        "encounterId": "{{encounterId}}",
        "situation": "Bed 101 - Recovering well post-op",
        "background": "Appendectomy Day 1",
        "assessment": "Pain controlled, afebrile, wound clean",
        "recommendation": "Start soft oral diet this evening"
      }
    ]
  }
}
```

### 16.6 Acknowledge Shift Handover (Incoming Nurse Sign-off)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/handovers/{{handoverId}}/acknowledge`
* **Headers:** `Authorization: Bearer {{secondNurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "patientIds": ["{{patientId}}"],
  "remarks": "Handover received and verified at bedside"
}
```

### 16.7 Close Out Nursing Shift
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/shift/close`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "wardId": "{{wardId}}",
  "shiftName": "Morning",
  "notes": "All medications charted, SBAR handover acknowledged by incoming nurse"
}
```

---

## 17. Operating Theatre (OT) & Recovery — PACU (Phase 7)

### 17.1 View Today's Scheduled Surgeries
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/ot/today`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 17.2 Complete Pre-Op Nursing Checklist
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/preop-checklist`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "identityConfirmed": true,
  "consentScanned": true,
  "surgicalSiteMarked": true,
  "npoStatusHours": 8,
  "allergiesReviewed": true,
  "vitalSignsStable": true,
  "investigationsAvailable": true,
  "prosthesisRemoved": true,
  "jewelleryRemoved": true,
  "voidedOrCatheterized": true,
  "premedicationGiven": true,
  "skinPrepDone": true,
  "belongingsWithAttendant": true,
  "notes": "Pre-op checklist complete, patient prepared for transfer to OT"
}
```

### 17.3 Record WHO Surgical Safety Checklist: Sign-In
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/ot/sign-in`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "signIn": {
    "confirmedIdentityAndSite": true,
    "siteMarked": true,
    "anesthesiaCheckComplete": true,
    "pulseOximeterFunctioning": true,
    "allergyKnown": false,
    "difficultAirwayRisk": false,
    "bloodLossRiskOver500ml": false,
    "lineAccessAdequate": true
  },
  "notes": "Sign-in completed prior to induction"
}
```

### 17.4 Record WHO Surgical Safety Checklist: Time-Out
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/ot/time-out`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "timeOut": {
    "teamIntroduced": true,
    "confirmPatientNameProcedureSite": true,
    "antibioticProphylaxisGivenWithin60min": true,
    "sterilityConfirmed": true,
    "imagingDisplayed": true
  },
  "notes": "Time-out completed prior to skin incision"
}
```

### 17.5 Record WHO Surgical Safety Checklist: Sign-Out
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/ot/sign-out`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "signOut": {
    "procedureRecorded": "Laparoscopic Appendectomy",
    "specimenLabeled": true,
    "specimenSentToLab": true,
    "equipmentIssues": "none",
    "postOpKeyConcerns": "Monitor port sites for ooze, maintain IV fluids"
  },
  "notes": "Sign-out completed prior to patient leaving OT"
}
```

### 17.6 Record Surgical Counts (Sponges / Needles / Instruments)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/counts`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "countPhase": "pre_closure",
  "spongesMops": { "initial": 20, "added": 0, "current": 20 },
  "sharpsNeedles": { "initial": 10, "added": 0, "current": 10 },
  "instruments": { "initial": 45, "added": 0, "current": 45 }
}
```

### 17.7 Log Implants, Intra-Op Times & OT Consumables
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/implants-and-times`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "anesthesiaStartAt": "2026-10-28T09:00:00.000Z",
  "incisionAt": "2026-10-28T09:25:00.000Z",
  "closureAt": "2026-10-28T10:45:00.000Z",
  "implants": [
    {
      "itemName": "Titanium Mesh 10x15cm",
      "serialNo": "SN-MESH-9901",
      "manufacturer": "Ethicon",
      "lotNo": "LOT-8822"
    }
  ]
}
```

### 17.8 PACU Aldrete Recovery Scoring & Ward Clearance
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/surgeries/{{surgeryId}}/recovery-assessment`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "activityScore": 2,
  "respirationScore": 2,
  "circulationScore": 2,
  "consciousnessScore": 2,
  "o2SaturationScore": 2,
  "painScore": 1,
  "surgicalSiteDressing": "dry_and_intact",
  "authorizeWardDischarge": true,
  "pulse": 76,
  "bpSys": 120,
  "bpDia": 80,
  "spo2": 99,
  "rr": 16
}
```

---

## 18. Critical Care — ICU & NICU Flow Sheets (Phase 7)

### 18.1 Chart ICU Ventilator & Sedation Parameters
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/icu/chart/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "ventMode": "simv",
  "fio2": 45,
  "peep": 6,
  "ventRate": 14,
  "tidalVolume": 450,
  "rassScore": -1,
  "cvp": 8
}
```

### 18.2 Get ICU 24-Hour Mechanical Ventilation Flow Sheet
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/icu/chart/{{encounterId}}?hours=24`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 18.3 Chart NICU Neonatal Monitoring (Feeds, Weights & Phototherapy)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/nicu/chart/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "weightGrams": 2150,
  "phototherapyActive": true,
  "feedType": "expressed_breast_milk",
  "feedVolumeMl": 25,
  "gastricResidualMl": 2,
  "feedTolerated": true,
  "incubatorTemp": 36.5
}
```

### 18.4 Get NICU Timeline Monitoring Flow Sheet
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/nicu/chart/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 19. Labour Room & Childbirth Delivery (Phase 8)

### 19.1 Record WHO Partograph Progression Entry
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/labour/partograph/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "cervixCm": 6,
  "fetalHeartRate": 142,
  "liquor": "clear",
  "contractionsFreqPer10Min": 4,
  "contractionDurationSec": 45,
  "maternalBpSys": 120,
  "maternalBpDia": 80,
  "maternalPulse": 84
}
```

### 19.2 Get Digital Partograph Progression Timeline
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/labour/partograph/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 19.3 Record Childbirth Delivery & APGAR Scoring
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/labour/delivery/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "deliveryMode": "normal_vaginal",
  "perineum": "episiotomy",
  "bloodLossMl": 250,
  "placentaComplete": true,
  "oxytocicGiven": true,
  "babyGender": "female",
  "birthWeightGrams": 3250,
  "apgar1Min": 8,
  "apgar5Min": 9,
  "createBabyEncounter": true,
  "resuscitationRequired": false
}
```

---

## 20. Dialysis & Day-Care (Phase 8)

### 20.1 View Scheduled Day-Care & Dialysis Sessions
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/daycare/sessions?date=2026-10-28`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 20.2 Chart Hemodialysis Session Flow Sheet
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/dialysis/session/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "accessType": "av_fistula",
  "accessSite": "Left radiocephalic AVF",
  "accessBruitThrillPresent": true,
  "preDialysisWeightKg": 68.5,
  "dryWeightKg": 66.0,
  "targetUltrafiltrationMl": 2500,
  "bloodFlowRateQb": 300,
  "dialysateFlowRateQd": 500,
  "preDialysisBpSys": 142,
  "preDialysisBpDia": 88,
  "preDialysisPulse": 76,
  "status": "completed",
  "actualFluidRemovedMl": 2500,
  "postDialysisWeightKg": 66.0,
  "postDialysisBpSys": 126,
  "postDialysisBpDia": 80
}
```

### 20.3 Get Past Hemodialysis History
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/dialysis/session/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 21. Discharge, Last Offices & Death Protocol (Phase 8)

### 21.1 Complete Patient Discharge Education Checklist
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/discharge/education/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "medicationsExplained": true,
  "woundCareExplained": true,
  "dietaryAdviceGiven": true,
  "activityRestrictionsExplained": true,
  "emergencyContactGiven": true,
  "summaryHandedToPatient": true,
  "notes": "Patient education given to Jane Doe (Spouse)"
}
```

### 21.2 Grant Nursing Ready Discharge Clearance
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/discharge/nursing-ready/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "devices": [],
  "noReturns": true,
  "dischargeVitalsStable": true,
  "belongingsReturned": true,
  "notes": "All lines removed and patient stable for discharge"
}
```

### 21.3 Record Last Offices Protocol (Death Care)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/death/{{encounterId}}/last-offices`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "deathConfirmedAt": "2026-10-28T13:45:00.000Z",
  "certifyingDoctorId": "{{doctorUserId}}",
  "linesRemoved": true,
  "bodyCleansedAndOrificesPacked": true,
  "identificationTagsApplied": true,
  "shroudApplied": true,
  "notes": "Last offices completed per hospital protocol"
}
```

### 21.4 Release Personal Belongings (Dual Nurse Witness)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/death/{{encounterId}}/belongings`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "recipientName": "Robert Doe",
  "relationship": "Son",
  "idProofType": "Passport",
  "idProofNumber": "A99887766",
  "items": [
    { "category": "valuable", "description": "Gold ring", "count": 1 },
    { "category": "valuable", "description": "Wristwatch", "count": 1 },
    { "category": "general", "description": "Clothing bag", "count": 1 }
  ],
  "witnessNurseConfirmationToken": "{{confirmToken}}"
}
```

### 21.5 Hand Over Deceased Body to Mortuary / Next-of-Kin
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/death/{{encounterId}}/body-handover`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "destination": "mortuary",
  "releasedTo": "K. Sharma",
  "relationshipOrRole": "Mortuary Attendant",
  "deathCertificateHanded": true,
  "mortuaryColdRoomSlot": "Slot B-04",
  "notes": "Deceased moved to cold room B-04"
}
```

---

## 22. Clinical Incident & Safety Event Reporting (Phase 8)

### 22.1 Report a Clinical Incident (Med Error / Fall / Needle-Stick)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/incidents`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "incidentType": "medication_error",
  "harmLevel": "none",
  "patientId": "{{patientId}}",
  "encounterId": "{{encounterId}}",
  "description": "Wrong dose intercepted before administration during double-check verification",
  "immediateAction": "Verified with original doctor order, correct dose prepared and given",
  "informed": [
    { "role": "treating_doctor" }
  ]
}
```

### 22.2 Review and Close Clinical Incident (Supervisor)
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/incidents/{{incidentId}}/review`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "status": "closed",
  "findings": "Two vials with identical blue caps stored adjacent to each other in drug cupboard",
  "actionsTaken": "Separated medications into distinct bins with high-alert warning labels",
  "preventiveMeasures": "Staff re-educated on high-alert medication double-check procedure"
}
```

### 22.3 List Reported Clinical Incidents
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/incidents?status=reported`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 23. Dashboard & Real-Time Polling (Phase 9)

### 23.1 Get Ward Nurse Unit Dashboard
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/dashboard?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 23.2 Real-Time Polling Updates (New Orders, Alarms & Doses)
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/updates?since=2026-10-28T10:00:00.000Z`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 24. Regulatory Clinical Reports & PDF Prints (Phase 9)

### 24.1 Download Ward Census PDF Report
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/reports/ward-census?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 24.2 Download Inpatient 24-Hour MAR Administration Sheet PDF
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/reports/mar/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 24.3 Download SBAR Shift Handover Summary PDF
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/reports/handover/{{handoverId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 24.4 Download Personal Belongings Release Receipt PDF
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/reports/belongings-body/{{encounterId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

---

## 25. Offline Downtime Paper-Chart Recovery (Phase 9)

### 25.1 Get Downtime Ward Roster Snapshot
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/downtime/ward-list?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 25.2 Get Downtime Pre-Print MAR Snapshot
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/downtime/mar?wardId={{wardId}}`
* **Headers:** `Authorization: Bearer {{nurseToken}}`

### 25.3 Batch-Upload Paper Charting Done During Downtime
* **Method & URL:** `POST {{baseUrl}}/api/v1/hospital/nurse/downtime/batch`
* **Headers:** `Authorization: Bearer {{nurseToken}}` | `Content-Type: application/json`
* **Body:**
```json
{
  "entries": [
    {
      "encounterId": "{{encounterId}}",
      "downtimeReason": "Scheduled network maintenance",
      "observations": [
        { "obsType": "bp_sys", "valueNum": 120, "unit": "mmHg", "recordedAt": "2026-10-28T04:00:00.000Z" },
        { "obsType": "bp_dia", "valueNum": 80, "unit": "mmHg", "recordedAt": "2026-10-28T04:00:00.000Z" },
        { "obsType": "pulse", "valueNum": 76, "unit": "bpm", "recordedAt": "2026-10-28T04:00:00.000Z" },
        { "obsType": "temp", "valueNum": 36.6, "unit": "°C", "recordedAt": "2026-10-28T04:00:00.000Z" },
        { "obsType": "spo2", "valueNum": 98, "unit": "%", "recordedAt": "2026-10-28T04:00:00.000Z" }
      ],
      "clinicalNotes": [],
      "medications": [
        {
          "administrationId": "{{administrationId}}",
          "status": "given",
          "doseGiven": "650",
          "doseUnit": "mg",
          "route": "oral",
          "givenAt": "2026-10-28T15:30:00.000Z"
        }
      ]
    }
  ]
}
```

### 25.4 View Downtime Reconciliation Audit Trail
* **Method & URL:** `GET {{baseUrl}}/api/v1/hospital/nurse/downtime/audit-log`
* **Headers:** `Authorization: Bearer {{nurseToken}}`
