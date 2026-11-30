# Doctor Portal — Complete Postman API Testing Collection & Guide

This document contains every endpoint, HTTP method, header, request JSON body, query parameter, and expected response schema for testing every action a doctor performs across all **23 Doctor Portal Sidebar Modules**.

---

## 1. Postman Environment Variables

Set up a Postman Environment with the following variables:

| Variable | Initial Value | Description |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | The backend API server URL |
| `token` | *(Auto-populated on login)* | JWT Bearer access token |
| `hospitalId` | `73c070fe-523f-4bae-8d79-90ea7181e2e9` | Sunshine City Hospital Tenant UUID |
| `patientId` | `a5d7b779-438b-4954-aaf9-ad4c46a21085` | Active Test Patient UUID |
| `encounterId` | `0a7faa95-38d6-462c-9b84-7f9bd0ce04bd` | Active OPD Encounter UUID |
| `ipdEncounterId` | `27ec88db-75b2-461d-b73a-9d67c261b6a3` | Active Inpatient (IPD) Encounter UUID |
| `erEncounterId` | `02c175c4-7172-4be6-ac67-f557016ff7b7` | Active Emergency (ER) Encounter UUID |
| `orderId` | `aca12c74-26a2-46e8-885a-ab4f6fb3eb35` | Test Service Order UUID |
| `prescriptionNo` | `RX-20261018-001` | Test Prescription Number |
| `medicationOrderId`| `3fa85f64-5717-4562-b3fc-2c963f66afa6` | Medication Order Line UUID |
| `noteId` | `11111111-2222-3333-4444-555555555555` | Test Clinical Note UUID |
| `surgeryId` | `SURG-20261018-001` | Test Surgery UUID |
| `delegationId` | `22222222-3333-4444-5555-666666666666` | Test Delegation Grant UUID |
| `orderSetId` | `33333333-4444-5555-6666-777777777777` | Test Order Set UUID |
| `templateId` | `44444444-5555-6666-7777-888888888888` | Test Template UUID |

---

## 2. Standard Request Headers

Except for the **Public Login** endpoint, **ALL** Doctor Portal requests require these headers:

```http
Authorization: Bearer {{token}}
Content-Type: application/json
Accept: application/json
```

---

## 3. Module 0: Doctor Authentication & Session

### 0.1 Doctor Login
Authenticates the doctor, sets up tenant context, and returns the Bearer JWT token.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:** `Content-Type: application/json`
- **Body (JSON):**
```json
{
  "emailOrMobile": "doctor@hospital.local",
  "password": "Password@123",
  "rememberMe": true,
  "channel": "web"
}
```
- **Postman Tests script to auto-set token:**
```javascript
if (pm.response.code === 200) {
    const res = pm.response.json();
    pm.environment.set("token", res.data.accessToken || res.accessToken);
    pm.environment.set("hospitalId", res.data.user?.hospitalId || res.user?.hospitalId);
}
```

---

## 4. Module 1: Dashboard

### 1.1 Get Consolidated Doctor Dashboard
Aggregates today's OPD workload tokens, Inpatient census, pending unreviewed results, critical alerts, scheduled surgeries, pending co-signs, and today's billing revenue.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/dashboard`
- **Headers:** Standard Headers

---

## 5. Module 2: OPD Queue

### 2.1 Get Doctor Real-Time Queue Updates
Polls for real-time queue count changes, newly arrived patients, and room calls.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/updates`
- **Headers:** Standard Headers

### 2.2 Mark Patient Encounter as Viewed
Tracks doctor review of the patient chart.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/viewed`
- **Headers:** Standard Headers
- **Body (JSON):** `{}`

### 2.3 Get Encounter Vitals
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/vitals`
- **Headers:** Standard Headers

---

## 6. Module 3: Emergency Board

### 3.1 Get Emergency Department Board
Retrieves all patients currently in the Emergency triage bays sorted by acuity rank (Red $\to$ Orange $\to$ Yellow $\to$ Green $\to$ Blue).

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/emergency/board`
- **Headers:** Standard Headers

### 3.2 Doctor Take / Assign Emergency Patient
Doctor accepts clinical responsibility for an incoming emergency case.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/emergency/{{encounterId}}/take`
- **Headers:** Standard Headers
- **Body (JSON):** `{}`

### 3.3 Emergency Patient Disposition
Records doctor's clinical disposition decision (admit to ward, admit to ICU, discharge home, transfer, or emergency surgery).

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/emergency/{{encounterId}}/disposition`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "action": "admit",
  "admissionSpeciality": "ICU",
  "clinicalNotes": "Acute pulmonary edema with severe hypoxia; immediate ICU admission required"
}
```
*(Alternative actions: `"discharge_home"`, `"ot"`, `"refer_out"`, or alias `"disposition": "admit_icu"`)*

---

## 7. Module 4: Inpatient Rounds

### 7.1 Get Inpatient Census for Ward Rounds
Lists all admitted patients currently under the doctor's care team with bed locations and last round status.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/rounds/patients`
- **Headers:** Standard Headers

### 7.2 Create Inpatient SOAP Round Note
Records daily structured Subjective, Objective, Assessment, and Plan documentation.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/rounds/notes`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "subjective": "Patient reports pain controlled at 2/10, slept comfortably, taking oral diet",
  "objective": {
    "vitals": { "bp": "120/80", "pulse": 76, "temp": 98.4, "spo2": 99 },
    "examination": "Surgical site dry, healthy granulation, abdomen soft and non-tender, bowel sounds active"
  },
  "assessment": "Post-operative Day 2 - recovering expectedly, no signs of sepsis",
  "plan": "Continue oral antibiotics, step down IV analgesia to oral paracetamol, plan discharge tomorrow",
  "orders": [
    { "type": "diet", "instruction": "Normal soft diet" },
    { "type": "nursing_task", "instruction": "Mobilize in hallway twice daily" }
  ]
}
```

### 7.3 Reply to Ward Round Discussion
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/rounds/notes/{{noteId}}/reply`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "replyText": "Agree with stepping down analgesia. Confirm discharge readiness in evening."
}
```

---

## 8. Module 5: Operating Theater (OT) / Surgery

### 8.1 Book / Schedule Surgery
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "procedureCode": "PROC-LAP-CHOLE",
  "procedureName": "Laparoscopic Cholecystectomy",
  "sideSite": "Right Upper Quadrant",
  "anaesthesiaType": "ga",
  "plannedStart": "2026-10-19T09:00:00.000Z",
  "plannedMinutes": 90,
  "priority": "elective",
  "team": [
    {
      "userId": "fa73473d-96c6-4f10-a211-e98428e9a701",
      "role": "primary_surgeon"
    }
  ],
  "bloodRequired": { "component": "prbc", "units": 2 },
  "implants": []
}
```
*(Convenience: `team` can also be passed as `{ "surgeonUserId": "fa73473d-96c6-4f10-a211-e98428e9a701" }`)*

### 8.2 List Scheduled Surgeries
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries`
- **Headers:** Standard Headers

### 8.3 Update Surgery Status (State Machine)
Transitions surgery through `requested` $\to$ `scheduled` $\to$ `in_preop` $\to$ `in_ot` $\to$ `in_recovery` $\to$ `completed`.

- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries/{{surgeryId}}/status`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "status": "in_ot",
  "reason": "Patient received on OT table, monitoring attached"
}
```

### 8.4 Record Pre-Anaesthetic Clearance (PAC) Note
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries/{{surgeryId}}/pac`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "asaGrade": "ASA II",
  "airwayMallampati": "Class I",
  "fitness": "fit",
  "clinicalNotes": "Controlled hypertension on amlodipine. Cardiovascular clearance granted. NPO past midnight for 09:00 AM OT."
}
```
*(Convenience: `"fitnessDisposition": "fit"` is also accepted)*

### 8.5 Record WHO Safe Surgery Checklist Step
Records Sign-In, Time-Out, or Sign-Out phase.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries/{{surgeryId}}/checklist`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "phase": "time_out",
  "checklistData": {
    "team_members_introduced": true,
    "patient_identity_confirmed": true,
    "site_marked_confirmed": true,
    "antibiotic_prophylaxis_given": true,
    "anticipated_critical_events_reviewed": true,
    "sterility_confirmed": true,
    "imaging_displayed": true
  }
}
```

### 8.6 Record Operation Note
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries/{{surgeryId}}/operation-note`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "preopDiagnosis": "Symptomatic cholelithiasis",
  "postopDiagnosis": "Chronic calculous cholecystitis",
  "procedureName": "Laparoscopic Cholecystectomy",
  "incisionTime": "2026-10-19T09:15:00Z",
  "closureTime": "2026-10-19T10:30:00Z",
  "findings": "Distended gallbladder with multiple cholesterol calculi. Cystic duct and artery isolated and clipped with titanium clips. Clean excision from liver bed.",
  "estimatedBloodLossMl": 30,
  "swabCountCorrect": true,
  "instrumentCountCorrect": true,
  "complications": "None",
  "postopInstructions": "NPO for 4 hours, then sips of water. IV analgesics PRN."
}
```

### 8.7 Record Anaesthesia Record
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/surgeries/{{surgeryId}}/anaesthesia-record`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "anaesthesiaType": "ga",
  "inductionAgents": "Propofol 150mg + Fentanyl 100mcg + Vecuronium 6mg",
  "airwayManagement": "ETT 7.5mm cuffed, Cormack-Lehane Grade 1",
  "maintenance": "Isoflurane in O2/Air mixture",
  "extubationTime": "2026-10-19T10:35:00Z",
  "pacuAldreteScore": 10
}
```

---

## 9. Module 6: ICU / NICU

### 9.1 Create ICU Daily Multi-Organ Assessment Note
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/icu/daily-assessment`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "neuro": { "gcs": 14, "rass": -1, "pupils": "3mm equal and reactive" },
  "cardio": { "map": 72, "inotropes": "Noradrenaline 0.05 mcg/kg/min", "rhythm": "NSR" },
  "resp": { "ventMode": "SIMV", "peep": 8, "fio2": 40, "pao2Fio2Ratio": 280 },
  "renal": { "urineOutput24h": 1800, "creatinine": 1.1, "fluidBalance": 350 },
  "giNutrition": { "feedType": "Enteral via Ryle tube", "tolerating": true },
  "infectionHeme": { "wbc": 10500, "procalcitonin": 0.4, "platelets": 185000 },
  "linesDevices": [
    { "type": "CVC", "site": "Right Internal Jugular", "day": 3, "bundleCompliant": true },
    { "type": "Arterial Line", "site": "Left Radial", "day": 2, "bundleCompliant": true }
  ],
  "dailyGoals": ["Wean noradrenaline off", "Trial of spontaneous breathing (SBT) at 14:00"]
}
```

### 9.2 Log Invasive Device Tracking
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/icu/device-tracking`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "deviceType": "central_venous_catheter",
  "insertionSite": "Right Subclavian Vein",
  "insertedAt": "2026-10-16T10:00:00Z",
  "bundleChecklist": {
    "hand_hygiene": true,
    "chlorhexidine_skin_prep": true,
    "full_barrier_precautions": true,
    "dressing_clean_dry": true
  },
  "action": "maintain"
}
```

### 9.3 Log Inotrope / Vasopressor Titration
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/icu/titration`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "drugName": "Noradrenaline",
  "doseMcgKgMin": 0.08,
  "rateMlHr": 3.6,
  "targetParameter": "MAP > 65 mmHg",
  "currentValue": "MAP 68 mmHg",
  "clinicalRationale": "Blood pressure stabilized; initiating downward weaning protocol"
}
```

### 9.4 Record Maternity Delivery Note & APGAR Scores
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/maternity/delivery`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "deliveryType": "normal_vaginal",
  "deliveryDateTime": "2026-10-18T10:20:00Z",
  "babyGender": "female",
  "birthWeightKg": 3.15,
  "apgar1Min": { "appearance": 2, "pulse": 2, "grimace": 2, "activity": 1, "respiration": 2, "total": 9 },
  "apgar5Min": { "appearance": 2, "pulse": 2, "grimace": 2, "activity": 2, "respiration": 2, "total": 10 },
  "requiresNicu": false,
  "maternalCondition": "Stable, minimal perineal tear sutured under local anaesthesia"
}
```

### 9.5 Record Newborn Ballard Gestational Maturity Exam
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/maternity/newborn-exam`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "headCircumferenceCm": 34.0,
  "lengthCm": 49.5,
  "ballardScore": 38,
  "calculatedGestationalWeeks": 39,
  "physicalMaturity": "Full term mature skin, plantar creases over entire sole",
  "neuromuscularMaturity": "Good square window 0 deg, arm recoil prompt",
  "congenitalAnomalies": "None detected"
}
```

---

## 10. Module 7: Day-Care

### 10.1 Record Day-Care Procedure Plan
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/daycare/plan`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "plannedProcedure": "Excision Biopsy of Left Forearm Lipoma",
  "scheduledDate": "2026-10-18",
  "estimatedDurationMinutes": 45,
  "dischargeTargetHours": 4,
  "preopChecklist": { "consent_verified": true, "fasting_confirmed": true, "companion_present": true }
}
```

### 10.2 Record Day-Care Procedure Note
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/daycare/procedure-note`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "procedureName": "Excision Biopsy of Lipoma",
  "anaesthesiaType": "local",
  "findings": "Well-circumscribed subcutaneous lobulated lipoma 3x2 cm excised in toto",
  "specimenSentForBiopsy": true,
  "hemostasis": "Achieved, skin closed with Ethilon 4-0"
}
```

### 10.3 Day-Care PADSS Discharge Scoring Assessment
Evaluates vital signs, ambulation, nausea, pain, surgical bleeding, and escort presence. Requires $\ge 9$ with escort to clear discharge.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/daycare/discharge-assessment`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "vitalSignsScore": 2,
  "activityScore": 2,
  "nauseaVomitingScore": 2,
  "painScore": 2,
  "surgicalBleedingScore": 2,
  "escortPresent": true,
  "voided": true,
  "toleratedOralFluids": true,
  "clinicalSummary": "Patient fully awake, ambulating steadily, wound clean. Escorted by spouse."
}
```

---

## 11. Module 8: Patient Workspace

### 11.1 Get Patient Header
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/patients/{{patientId}}/header`
- **Headers:** Standard Headers

### 11.2 Get Full Patient Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/patients/{{patientId}}/summary`
- **Headers:** Standard Headers

### 11.3 Request Emergency Break-Glass Access
Grants 4-hour emergency full access to an unassigned patient chart with mandatory audit logging.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/patients/{{patientId}}/break-glass`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "reason": "Emergency cardiac arrest resuscitation in corridor; urgent allergy and past medical history required"
}
```

### 11.4 Add Doctor to Care Team
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/care-team`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "userId": "be90fd01-2675-4b63-9def-cc295b13ea33",
  "careRole": "consultant"
}
```
*(Convenience: `"role": "consulting"` and test UUIDs are also accepted)*

### 11.5 Get Patient Encounter Billing Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/billing-summary`
- **Headers:** Standard Headers

### 11.6 Request Doctor Professional Fee Discount
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/discounts`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "discountPercent": 15,
  "reason": "Doctor professional courtesy discount for senior citizen patient"
}
```

---

## 12. Module 9: Diagnoses & Problem List

### 12.1 Get Patient Diagnoses
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/diagnoses`
- **Headers:** Standard Headers

### 12.2 Add Diagnosis (ICD-10)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/diagnoses`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "code": "I10",
  "text": "Essential (Primary) Hypertension",
  "dxType": "final",
  "isPrimary": true,
  "status": "active"
}
```

### 12.3 Update Diagnosis Status
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/diagnoses/{{diagnosisId}}`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "status": "resolved"
}
```

---

## 13. Module 10: Allergies

### 13.1 Get Patient Allergies
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/patients/{{patientId}}/allergies`
- **Headers:** Standard Headers

### 13.2 Document Patient Allergy
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/patients/{{patientId}}/allergies`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "category": "drug",
  "substance": "Penicillin",
  "severity": "severe",
  "reaction": "Anaphylaxis and generalized urticarial rash within 15 minutes",
  "source": "patient_told",
  "status": "active"
}
```

### 13.3 Inactivate Allergy
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/allergies/{{allergyId}}`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "status": "inactive"
}
```

---

## 14. Module 11: Prescriptions / Medication Orders

### 14.1 Check Pre-Prescribing Drug Safety
Checks allergies, drug interactions, duplicate therapies, and renal dosing.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/prescriptions/check-safety`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "patientId": "{{patientId}}",
  "medications": [
    { "name": "Amoxicillin 500mg", "composition": "Amoxicillin" },
    { "name": "Warfarin 5mg", "composition": "Warfarin" },
    { "name": "Aspirin 150mg", "composition": "Aspirin" }
  ]
}
```

### 14.2 Create and Sign Prescription
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/prescriptions`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "context": "ipd",
  "medications": [
    {
      "name": "Tablet Paracetamol 650mg",
      "formPrefix": "TAB",
      "dose": "650",
      "doseUnit": "mg",
      "route": "oral",
      "frequencyCode": "TDS",
      "durationValue": 5,
      "durationUnit": "days",
      "quantity": 15,
      "instruction": "Take after meals with a glass of water",
      "orderKind": "scheduled"
    },
    {
      "name": "Injection Ceftriaxone 1g",
      "formPrefix": "INJ",
      "dose": "1",
      "doseUnit": "g",
      "route": "iv",
      "frequencyCode": "BD",
      "durationValue": 3,
      "durationUnit": "days",
      "quantity": 6,
      "instruction": "Administer IV slow over 5 minutes after test dose",
      "orderKind": "scheduled"
    }
  ]
}
```

### 14.3 Download Official Signed Prescription PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/prescriptions/{{prescriptionNo}}/pdf`
- **Headers:** Standard Headers

### 14.4 Modify Active Medication Order
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/prescriptions/orders/{{medicationOrderId}}/modify`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "frequencyCode": "BD",
  "reason": "Dose titrated downwards based on improved symptoms"
}
```

### 14.5 Hold Active Medication Order
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/prescriptions/orders/{{medicationOrderId}}/hold`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "reason": "Patient NPO for surgery tomorrow morning"
}
```

### 14.6 Stop / Discontinue Active Medication Order
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/prescriptions/orders/{{medicationOrderId}}/stop`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "reason": "Course completed; patient afebrile"
}
```

---

## 15. Module 12: Diagnostic & Clinical Orders

### 15.1 Place Single Diagnostic Order
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "orderType": "lab",
  "serviceCode": "LAB-CBC",
  "serviceName": "Complete Blood Count with Platelets",
  "clinicalQuestion": "Evaluate fever and leukocytosis",
  "priority": "urgent"
}
```

### 15.2 Place Bulk Orders
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/bulk`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "orders": [
    { "orderType": "lab", "serviceCode": "LAB-LFT", "serviceName": "Liver Function Tests", "priority": "routine" },
    { "orderType": "lab", "serviceCode": "LAB-KFT", "serviceName": "Kidney Function Tests", "priority": "routine" },
    { "orderType": "radiology", "serviceCode": "RAD-CXR-PA", "serviceName": "Chest X-Ray PA View", "priority": "routine" },
    { "orderType": "diet", "serviceCode": "DIET-DIAB", "serviceName": "Diabetic 1800 KCal Diet", "priority": "routine" }
  ]
}
```

---

## 16. Module 13: Results & Reports

### 16.1 View Diagnostic Order Details & Results
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/{{orderId}}`
- **Headers:** Standard Headers

### 16.2 Acknowledge Critical Lab Result
Statutory acknowledgment of critical panic values (e.g., Potassium > 6.0 mEq/L, Platelets < 20,000).

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/{{orderId}}/critical-ack`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "comment": "Informed by lab tech; IV Calcium Gluconate administered stat"
}
```

### 16.3 Doctor Clinical Result Review & Sign-Off
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/{{orderId}}/review`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "comment": "Reviewed with patient. Renal parameters normalized. Continue current management."
}
```

---

## 17. Module 14: Consults

### 17.1 List Pending Consult Requests
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/consults/pending`
- **Headers:** Standard Headers

### 17.2 Doctor Reply to Speciality Consult Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/{{orderId}}/consult-reply`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "findings": "Patient evaluated for new-onset atrial fibrillation. Rate controlled at 82 bpm.",
  "recommendations": "Start Tab Metoprolol 25mg BD, perform 2D Echocardiogram, and monitor ECG telemetry."
}
```

---

## 18. Module 15: Clinical Notes (22 Note Types)

### 18.1 Create and Sign Clinical Note
Supports all 22 statutory types: `opd_consultation`, `emergency`, `admission`, `round`, `consult_request`, `consult_reply`, `pre_anaesthesia`, `operation`, `anaesthesia_record`, `procedure`, `transfer`, `death`, `resuscitation`, `lama_advice`, `referral_out`, `discharge_summary`, `delivery`, `newborn_exam`, `icu_daily`, `daycare_plan`, `daycare_session`, `addendum`.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/notes`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "noteType": "admission",
  "content": {
    "admittingDiagnosis": "Acute Appendicitis with Localized Peritonitis",
    "admittingWard": "Male Surgical Ward Bed 4",
    "consultant": "Dr. Senior Surgeon",
    "history": "Right iliac fossa pain for 24 hours with nausea and low-grade fever",
    "examination": "Guarding and rebound tenderness present at McBurney point"
  },
  "freeText": "Admit under General Surgery. Keep NPO. Prepare for Laparoscopic Appendectomy.",
  "status": "signed"
}
```

### 18.2 Create Note Addendum (Amend Signed Note)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/notes/{{noteId}}/amend`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "amendReason": "Addendum: Histopathology report received confirming suppurative appendicitis without malignancy",
  "content": {
    "histopathologyReport": "Suppurative appendicitis, clear resection margin"
  }
}
```

### 18.3 Download Official Clinical Note PDF
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/notes/{{noteId}}/pdf`
- **Headers:** Standard Headers

---

## 19. Module 16: Co-Sign Queue

### 19.1 List Notes Awaiting Consultant Co-Signature
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/notes/cosign-pending`
- **Headers:** Standard Headers

### 19.2 Approve & Co-Sign Note
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/notes/{{noteId}}/cosign`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "action": "cosign",
  "comment": "Reviewed and approved. Diagnosis and treatment orders verified."
}
```

### 19.3 Return Note to Resident for Corrections
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/notes/{{noteId}}/cosign`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "action": "return",
  "comment": "Please record baseline blood pressure and document surgical swab counts."
}
```

---

## 20. Module 17: Discharge Management

### 20.1 Record Discharge Advice (Routine / LAMA / Death / Referral)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/discharge/advice`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "dischargeType": "normal",
  "dischargeInstructions": "Rest at home for 5 days. Keep dressing clean and dry. Follow up in Surgical OPD after 1 week.",
  "conditionAtDischarge": "Stable",
  "followUpDate": "2026-10-25"
}
```

### 20.2 LAMA Discharge (Left Against Medical Advice)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/discharge/advice`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "dischargeType": "lama",
  "lamaReason": "Attendant insists on taking patient home due to family function",
  "lamaRiskCounseling": "Life-threatening risks of incomplete antibiotic therapy explained. Attendant signed informed refusal waiver.",
  "lamaAttendantName": "Mr. Relative (Brother)"
}
```

### 20.3 Generate and Sign Discharge Summary
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/discharge/summary`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "encounterId": "{{encounterId}}",
  "hospitalCourse": "Patient admitted with acute appendicitis. Underwent successful laparoscopic appendectomy on Day 1. Post-op recovery was uneventful. Tolerating normal diet, vitals stable.",
  "investigationsSummary": "Hb 13.2 g/dL, WBC dropped from 14,200 to 7,800. USG showed resolved inflammatory changes.",
  "treatmentGiven": "IV Ceftriaxone, IV Metronidazole, IV Paracetamol, IV Fluids",
  "conditionAtDischarge": "Clinically cured and stable",
  "dischargeMedications": [
    { "name": "Tab Cefixime 200mg", "frequency": "BD", "duration": "5 days" },
    { "name": "Tab Paracetamol 650mg", "frequency": "SOS", "duration": "3 days" }
  ],
  "followUpPlan": "Suture removal in OPD on 2026-10-26"
}
```

---

## 21. Module 18: Clinical Alerts & Updates

### 21.1 Get Active Clinical Alerts Snapshot
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/duty/snapshot`
- **Headers:** Standard Headers

---

## 22. Module 19: Shift Handovers (SBAR)

### 22.1 Get Duty Covered Shift Snapshot
Returns covered wards, incoming handovers awaiting acknowledgement, and open alerts.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/duty/snapshot`
- **Headers:** Standard Headers

---

## 23. Module 20: Duty Roster & Shifts

### 23.1 Get Doctor Current Duty Status
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/duty/current`
- **Headers:** Standard Headers

---

## 24. Module 21: Delegations

### 24.1 List Active Doctor Delegations
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/delegations`
- **Headers:** Standard Headers

### 24.2 Create Clinical Delegation Grant
Delegates patient coverage, co-sign permissions, and alerts to another doctor.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/delegations`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "toUserId": "88888888-7777-6666-5555-444444444444",
  "validFrom": "2026-10-18T14:00:00Z",
  "validTo": "2026-10-19T08:00:00Z",
  "scope": {
    "patients": true,
    "cosign": true,
    "alerts": true
  },
  "reason": "Off-duty rest period coverage"
}
```

### 24.3 End Delegation Early
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/delegations/{{delegationId}}/end`
- **Headers:** Standard Headers
- **Body (JSON):** `{}`

---

## 25. Module 22: Order Sets & Favourites

### 25.1 List Doctor Order Sets (Care Bundles)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/order-sets`
- **Headers:** Standard Headers

### 25.2 Save Custom Order Set (e.g. Sepsis Bundle)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/orders/order-sets`
- **Headers:** Standard Headers
- **Body (JSON):**
```json
{
  "name": "Severe Sepsis 1-Hour Protocol",
  "description": "Standard diagnostic and resuscitative orders for severe sepsis",
  "orders": [
    { "orderType": "lab", "serviceCode": "LAB-LACTATE", "serviceName": "Serum Lactate Level", "priority": "stat" },
    { "orderType": "lab", "serviceCode": "LAB-BC", "serviceName": "Blood Cultures x 2 Sets", "priority": "stat" },
    { "orderType": "lab", "serviceCode": "LAB-CBC", "serviceName": "Complete Blood Count", "priority": "urgent" },
    { "orderType": "nursing_task", "serviceCode": "NURSE-IO", "serviceName": "Strict Hourly Urine Output Charting", "priority": "stat" }
  ]
}
```

### 25.3 Apply Order Set to Patient Encounter
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/encounters/{{encounterId}}/order-sets/{{orderSetId}}`
- **Headers:** Standard Headers
- **Body (JSON):** `{}`

---

## 26. Module 23: My Revenue

### 26.1 View Today's Doctor Revenue in Dashboard
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/doctor/dashboard`
- **Headers:** Standard Headers
- **Response Key:** Inspect `data.revenue.revenueAmountToday` and `data.revenue.chargesCountToday`.

---

## 27. How to Import and Run in Postman

1. Open Postman.
2. Click **Environments** $\to$ **New**.
3. Name it **HMS Doctor Portal**.
4. Add the variable `baseUrl` with value `http://localhost:3000`.
5. Execute request **0.1 Doctor Login** — the test script will automatically populate `{{token}}` and `{{hospitalId}}`.
6. Run any of the 23 module requests in order.
