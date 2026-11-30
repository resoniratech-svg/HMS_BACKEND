# Radiology Portal Postman Testing & API Reference Guide

This document contains **all possible actions** that a Radiology user (Radiology Desk, Radiographer / Technician, Radiologist, RSO) can perform within the HMS Backend API.

---

## 1. Postman Environment Configuration

Set up a Postman Environment with the following variables:

```json
{
  "baseUrl": "http://localhost:3000",
  "jwtToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "hospitalId": "59ce86b2-07a9-41c9-9aa3-6648b582c34c",
  "patientId": "b1bfad59-a793-4f9e-b789-cc62396be481",
  "patientNo": "PAT-2026-10023",
  "encounterId": "ea2467b6-e7a2-417e-8812-9a17f254c709",
  "orderId": "fd6c0aa6-bf67-47c4-bdcd-93a0208c7a07",
  "orderId2": "c1e4a473-f8e8-477c-a65b-d2b5cf1b43a4",
  "orderId3": "8c251557-9c09-4b23-accb-ab54791a1584",
  "studyId": "ff729cde-dc9e-46de-b20b-0bef89e06e0d",
  "reportId": "3836de1d-030a-4a47-a873-9982d97556a6",
  "formFId": "77777777-9c0b-4ef8-bb6d-6bb9bd380a77",
  "roomId": "c27c0b32-fdd2-4112-9180-1ea2464334bb",
  "machineCode": "CT_01",
  "technicianId": "454f9895-1dde-49e2-9c3f-816d2aeb6391",
  "procedureCode": "CT_CHEST_CONTRAST",
  "radiologistId": "5ed783dd-6c1b-4f56-abcb-001e78429142",
  "pacsApiKey": "pacs_live_secret_key_xyz123"
}
```

---

## 2. Standard JSON Headers

For all authenticated requests:
```
Authorization: Bearer {{jwtToken}}
Content-Type: application/json
```

For PACS machine-to-machine integrations (bypasses user auth):
```
x-pacs-key: {{pacsApiKey}}
x-hospital-id: {{hospitalId}}
Content-Type: application/json
```

---

## 3. Authentication Action

### 3.1 Staff Login (Acquire JWT Token)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/auth/login`
* **Headers**:
  ```json
  {
    "Content-Type": "application/json"
  }
  ```
* **Request Body (Radiologist)**:
  ```json
  {
    "emailOrMobile": "radiologist@citycare.com",
    "password": "Password@123"
  }
  ```
* **Alternate Seeded Logins**:
  - **Radiology Technician**: `{"emailOrMobile": "technician@citycare.com", "password": "Password@123"}`
  - **Radiology Desk**: `{"emailOrMobile": "desk@citycare.com", "password": "Password@123"}`
* **Postman Test Script (Auto-set Token)**:
  ```javascript
  if (pm.response.code === 200) {
    const res = pm.response.json();
    pm.environment.set("jwtToken", res.data.token || res.data.accessToken);
    pm.environment.set("hospitalId", res.data.user.hospitalId);
  }
  ```

---

## 4. Live Dashboard & Department State (Module 1)

### 4.1 Get Real-Time Radiology Dashboard
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/dashboard`
* **Headers**: Standard Authenticated
* **Description**: Returns live operational KPI cards (scheduled, waiting, in-progress, un-reported, STAT pending, down machines).

---

## 5. Worklist, Queues & STAT Board (Module 2)

### 5.1 Query Multi-Modality Worklist
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/worklist?modality=ct&status=scheduled&page=1&limit=20`
* **Headers**: Standard Authenticated

### 5.2 Get STAT Trauma Emergency Board
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/stat-board`
* **Headers**: Standard Authenticated
* **Description**: Priority list of urgent/stat red-flag studies requiring immediate scan and reporting.

### 5.3 Get Radiologist Reporting Queue
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/reporting-queue?modality=mri`
* **Headers**: Standard Authenticated
* **Description**: Studies with status `scanned`, `images_received`, or `preliminary` waiting for final signature.

### 5.4 Get Service Order Radiology View
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/orders/{{orderId}}`
* **Headers**: Standard Authenticated

### 5.5 Cancel Radiology Service Order
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/orders/{{orderId}}/cancel`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "reason": "Patient clinically deteriorated and shifted to OT for emergency surgery"
  }
  ```

---

## 6. Discrete Slot Engine & Scheduling (Module 3)

### 6.1 Check Available Discrete Room & Machine Slots
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/scheduling/slots?room_id={{roomId}}&date=2026-11-06`
* **Headers**: Standard Authenticated

### 6.2 Check Available Slots for a Specific Study
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/slots?room_id={{roomId}}&date=2026-11-06`
* **Headers**: Standard Authenticated

### 6.3 Create Diagnostic Imaging Study Manually
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "order_ids": ["{{orderId}}"],
    "procedure_code": "CT_CHEST_CONTRAST",
    "procedure_name": "CT Chest with IV Contrast",
    "modality": "ct",
    "body_part": "chest",
    "side": "na",
    "walk_in": false
  }
  ```

### 6.4 Get Full Imaging Study Details
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}`
* **Headers**: Standard Authenticated

### 6.5 Schedule Study Slot (Double-Booking Protected)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/schedule`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "room_id": "{{roomId}}",
    "machine_code": "{{machineCode}}",
    "scheduled_start": "2026-11-06T10:00:00.000Z"
  }
  ```

### 6.6 Reschedule Study (Dynamic Slot Move)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/reschedule`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "room_id": "{{backupRoomId}}",
    "machine_code": "CT_02",
    "scheduled_start": "2026-11-06T11:30:00.000Z",
    "reason": "Primary scanner under maintenance; transferred to backup CT suite"
  }
  ```

### 6.7 Cancel Scheduled Study
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/cancel`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "reason": "Patient requested postponement due to fever"
  }
  ```

### 6.8 Mark Study as No-Show
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/no-show`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "reason": "Patient did not arrive within 30 minutes of scheduled slot"
  }
  ```

### 6.9 Direct Walk-In Registration (Immediate Slot)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/walk-in`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "order_ids": ["{{orderId}}"],
    "procedure_code": "XR_CHEST_PA",
    "procedure_name": "X-Ray Chest PA View",
    "modality": "xray",
    "room_id": "{{roomId}}",
    "machine_code": "XR_01"
  }
  ```

### 6.10 Dispatch Patient Preparation Instructions (SMS / WhatsApp)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/preparation/send`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "channels": ["sms", "whatsapp"],
    "custom_instructions": "Fast for 4 hours prior to scan. Drink 500ml water 1 hour before appointment."
  }
  ```

---

## 7. Patient Check-In & Pre-Scan Safety Screening (Module 4)

### 7.1 Patient Arrival Check-In & Identity Verification
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/check-in`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "identity_method": "scan",
    "scanned_value": "PAT-2026-10023",
    "confirmedFields": {
      "name": "Rajesh Kumar",
      "patientNo": "PAT-2026-10023",
      "dob": "1985-06-15"
    },
    "weight_kg": 72.5,
    "preparation_followed": true,
    "old_films_received": false
  }
  ```

### 7.2 Fetch Modality Safety Checklist & Alerts
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/safety-checklist`
* **Headers**: Standard Authenticated
* **Description**: Returns dynamic questionnaire, kidney eGFR lab lookback, contrast allergies, and pregnancy alerts.

### 7.3 Submit Pre-Scan Multi-Modality Safety Screening
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/safety/answers`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "checklist_code": "CT_CONTRAST_SAFETY_V1",
    "answers": {
      "fasting_hours": 4,
      "asthma": false,
      "previous_contrast_allergy": false
    },
    "kidney": {
      "test": "eGFR",
      "value": 24.5,
      "unit": "mL/min/1.73m2",
      "below_threshold": true
    },
    "pregnancy": {
      "status": "not_applicable",
      "lmp": null
    },
    "mri": {
      "device_found": false
    },
    "sedation": {
      "needed": false
    }
  }
  ```

### 7.4 Radiologist Clinical Override for Held Study
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/safety/decision`
* **Headers**: Standard Authenticated (Requires Radiologist MCI Credential)
* **Request Body**:
  ```json
  {
    "decision": "proceed",
    "reason": "Pre-hydration protocol completed with 1L Normal Saline over 4 hours. Benefit of scan outweighs risk."
  }
  ```

### 7.5 Upload Signed High-Risk Consent Document
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/consents`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "type": "contrast",
    "notes": "Signed high-risk consent obtained from patient in presence of attending relative",
    "file": {
      "fileName": "consent_contrast_signed.pdf",
      "fileUrl": "https://storage.example.com/hms/consents/contrast_7712.pdf"
    }
  }
  ```

### 7.6 Radiologist Scanning Protocol Definition
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/protocol`
* **Headers**: Standard Authenticated (Requires Radiologist Sub-role)
* **Request Body**:
  ```json
  {
    "protocol": "HRCT Thorax Inspiratory + Expiratory slices with 1.25mm collimation",
    "contrast_needed": true,
    "notes": "Acquire arterial phase at 25s post-injection, venous phase at 65s"
  }
  ```

---

## 8. Scan Execution, Contrast, Radiation & Consumables (Module 5)

### 8.1 Start Imaging Scan
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/start-scan`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "identity_method": "scan",
    "scanned_value": "PAT-2026-10023",
    "machine_code": "{{machineCode}}",
    "technician_id": "{{technicianId}}",
    "protocol": "CT Chest with IV Contrast"
  }
  ```

### 8.2 Log IV Contrast Media Administration
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/contrast`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "agent": "Omnipaque 350 (Iohexol)",
    "dose": 85.0,
    "unit": "mL",
    "route": "IV",
    "batch": "OMN-2026-BATCH-091",
    "given_by": "{{technicianId}}"
  }
  ```

### 8.3 Report Contrast Adverse Reaction (Severe Anaphylaxis)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/contrast-reaction`
* **Headers**: Standard Authenticated
* **Description**: Automatically halts scan, triggers Level 3 Alert, and records an incident in `incidents` table.
* **Request Body**:
  ```json
  {
    "severity": "severe",
    "symptoms": ["urticaria", "stridor", "severe hypotension", "bronchospasm"],
    "immediate_action_taken": "Scan halted immediately. Adrenaline 0.5mg IM injected, high-flow oxygen administered via non-rebreather mask, CPR resuscitation team alerted.",
    "physician_notified": "Dr. Sameer Sen (Duty Medical Officer)"
  }
  ```

### 8.4 Record Sedation Monitoring
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/sedation`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "agent": "Midazolam",
    "dose": "2.5mg IV",
    "administered_by": "Dr. Ananya Roy (Anaesthetist)",
    "vitals": {
      "bp": "118/76",
      "hr": 78,
      "spo2": 99,
      "rr": 16
    }
  }
  ```

### 8.5 Record Radiation Dose Metrics
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/dose`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "dlp_mgy_cm": 420.5,
    "ctdivol_mgy": 12.8,
    "kvp": 120,
    "mas": 250,
    "exposure_time_ms": 1200
  }
  ```

### 8.6 Log Repeated View / Technical Reject
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/repeats`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "views_count": 1,
    "reason": "Severe patient breathing artifact on high-resolution inspiratory slice",
    "corrective_action": "Re-coached patient breath-holding technique before re-exposure"
  }
  ```

### 8.7 Record Consumables Usage (Automatic Billing & Stock Movement)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/consumables`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "items": [
      {
        "item_id": "40eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
        "qty": 1,
        "batch_no": "SYR-2026-081"
      },
      {
        "item_id": "50eebc99-9c0b-4ef8-bb6d-6bb9bd380a22",
        "qty": 1,
        "batch_no": "OMN-2026-BATCH-091"
      }
    ]
  }
  ```

### 8.8 Attach Key Diagnostic Slice Images
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/key-images`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "key_images": [
      {
        "url": "https://pacs.example.com/wado?study=1.2.3&series=4&instance=10",
        "description": "Right lower lobe subpleural consolidation with air bronchograms",
        "series": 4,
        "instance": 10
      }
    ]
  }
  ```

### 8.9 End Scan (Complete Technical Acquisition)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/end-scan`
* **Headers**: Standard Authenticated
* **Request Body**: `{}`

---

## 9. PACS Integration & Direct File Upload (Module 6)

### 9.1 DICOM Modality Worklist (MWL) Broker Feed
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/pacs/worklist?modality=CT&date=2026-11-06`
* **Headers**:
  ```json
  {
    "x-pacs-key": "{{pacsApiKey}}",
    "x-hospital-id": "{{hospitalId}}"
  }
  ```

### 9.2 PACS Study-Received Webhook Notification
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/pacs/study-received`
* **Headers**:
  ```json
  {
    "x-pacs-key": "{{pacsApiKey}}",
    "x-hospital-id": "{{hospitalId}}",
    "Content-Type": "application/json"
  }
  ```
* **Request Body**:
  ```json
  {
    "accession": "ACC-2026-0001",
    "study_instance_uid": "1.2.840.113619.2.55.3.2831174.20261106.1001",
    "modalities": ["CT"],
    "series_count": 6,
    "instances_count": 520,
    "viewer_url": "https://pacs.example.com/viewer/1.2.840.113619.2.55.3.2831174"
  }
  ```

### 9.3 Get Signed Web PACS Viewer Link
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/viewer-link`
* **Headers**: Standard Authenticated

### 9.4 Multipart Direct File Upload (DICOM / JPEG / PDF)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/upload`
* **Headers**:
  ```
  Authorization: Bearer {{jwtToken}}
  Content-Type: multipart/form-data
  ```
* **Body (form-data)**:
  - `files`: `[Select file(s)]` (.dcm, .jpg, .png, .pdf)

---

## 10. Bedside / Portable ICU Radiography (Module 7)

### 10.1 List Active Portable Requests
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/portable/requests?priority=urgent`
* **Headers**: Standard Authenticated

### 10.2 Create Bedside Portable Imaging Request
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/portable/requests`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "patient_id": "{{patientId}}",
    "encounter_id": "{{encounterId}}",
    "procedure_code": "XR_CHEST_PORTABLE",
    "priority": "urgent",
    "bed_location": "ICU Bed 4",
    "clinical_indication": "Post-intubation ETT tip position and central line tip verification",
    "oxygen_dependent": true,
    "isolation_precautions": "contact",
    "notes": "Patient on mechanical ventilation. Portable machine required at bedside."
  }
  ```

### 10.3 Assign Portable Technician & Mobile Machine
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/portable/requests/{{studyId}}/assign`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "technician_id": "{{technicianId}}",
    "machine_code": "PORT_XR_01",
    "battery_status_pct": 94
  }
  ```

---

## 11. Radiologist Structured Reporting & Critical Panic Finding (Module 8)

### 11.1 Draft Structured Diagnostic Report
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/reports`
* **Headers**: Standard Authenticated (Requires Radiologist Role)
* **Request Body**:
  ```json
  {
    "technique": "Axial CT of the thorax performed with 85mL IV Omnipaque 350. Multiplanar reformations reviewed.",
    "comparison": "Compared with prior chest radiograph dated 2026-10-15.",
    "findings": "Lungs demonstrate bilateral clear lung parenchyma. No focal consolidation, pneumothorax, or pleural effusion. Trachea and major bronchi are patent. Mediastinal and hilar lymph nodes are not enlarged. Heart size is normal. Visualized bones and soft tissues are unremarkable.",
    "impression": "No acute cardiopulmonary disease identified. Normal contrast-enhanced CT of the thorax.",
    "recommendations": "Routine clinical follow-up as indicated.",
    "is_critical": false
  }
  ```

### 11.2 Get All Reports and Versions for a Study
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/reports`
* **Headers**: Standard Authenticated

### 11.3 Get Report by Report ID
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/reports/{{reportId}}`
* **Headers**: Standard Authenticated

### 11.4 Sign Preliminary Report
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/reports/{{reportId}}/preliminary`
* **Headers**: Standard Authenticated (Requires Radiologist Credential)
* **Request Body**: `{}`

### 11.5 Final Sign Report (Lock Immutably & Release Results)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/reports/{{reportId}}/sign`
* **Headers**: Standard Authenticated (Requires Radiologist Credential)
* **Request Body**: `{}`

### 11.6 Append Post-Signing Addendum
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/reports/{{reportId}}/addendum`
* **Headers**: Standard Authenticated (Requires Radiologist Credential)
* **Request Body**:
  ```json
  {
    "text": "Addendum: Prior 2024 chest CT retrieved from outside archives for comparison. The tiny 3mm right lower lobe granuloma is stable and unchanged."
  }
  ```

### 11.7 Issue Version 2 Amendment
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/reports/{{reportId}}/amend`
* **Headers**: Standard Authenticated (Requires Radiologist Credential)
* **Request Body**:
  ```json
  {
    "reason": "Magnified bone window review revealed subtle non-displaced fracture through the right 6th rib",
    "technique": "Axial CT of the thorax with IV contrast, reviewed on bone and lung algorithms.",
    "findings": "Cortical break noted in right 6th rib lateral aspect with minimal adjacent soft tissue swelling.",
    "impression": "Subtle non-displaced acute fracture of the right lateral 6th rib. No pneumothorax.",
    "is_critical": false
  }
  ```

### 11.8 Log Critical Finding Verbal Read-Back Call (Panic Finding)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/critical-call`
* **Headers**: Standard Authenticated
* **Description**: Raises Level 3 Alert immediately to ordering physician.
* **Request Body**:
  ```json
  {
    "called_to_name": "Dr. Vikram Malhotra (Trauma ICU Lead)",
    "called_to_phone": "+919876500001",
    "read_back_confirmed": true,
    "findings_communicated": "Acute large left-sided tension pneumothorax with mediastinal shift to the right",
    "notes": "Advised immediate needle thoracostomy and intercostal chest tube insertion"
  }
  ```

### 11.9 Clinician Positive Acknowledgment of Critical Finding
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/critical-ack`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "notes": "Chest tube placed immediately in Trauma Bay; left lung re-expanded. Patient vitals stabilized."
  }
  ```

---

## 12. Obstetric Ultrasound & PC-PNDT Compliance (Module 9)

### 12.1 Get Drafted Form F by Study ID
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/form-f`
* **Headers**: Standard Authenticated

### 12.2 Draft Statutory PC-PNDT Form F
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/form-f`
* **Headers**: Standard Authenticated
* **Important**: Zero-tolerance guard rejects any foetal sex/gender keyword with HTTP 422.
* **Request Body**:
  ```json
  {
    "spouse_name": "Rajesh Sharma",
    "address": "12-A Model Town, Civil Lines, New Delhi 110054",
    "mobile": "9876543210",
    "gravida": 2,
    "para": 1,
    "living_children": [
      {
        "sex": "female",
        "age": 4
      }
    ],
    "gestational_age_weeks": 20,
    "gestational_age_days": 3,
    "indication": "Anomaly scan for routine obstetric evaluation of foetal structural anatomy",
    "invasive_procedure": "none",
    "referring_doctor_name": "Dr. Sunita Gupta",
    "referring_doctor_address": "Gupta Maternity Clinic, Delhi"
  }
  ```

### 12.3 Sign Patient Statutory Non-Disclosure Declaration (Section D)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/form-f/patient-declaration`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "consent_text": "I declare that I do not want to know the sex of my unborn child and have not been told the same by anyone.",
    "signature_type": "digital"
  }
  ```

### 12.4 Sign Doctor Statutory Non-Disclosure Declaration (Section E)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/form-f/doctor-declaration`
* **Headers**: Standard Authenticated (Requires Radiologist Credential)
* **Request Body**:
  ```json
  {
    "declaration_text": "I, Dr. Rohit Roy, declare that in conducting the ultrasonography, I have neither detected nor disclosed the sex of the foetus to anybody in any manner.",
    "registration_no": "MCI-2015-88392"
  }
  ```

### 12.5 Download Official Printable Form F PDF
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/form-f/pdf`
* **Headers**: Standard Authenticated

### 12.6 Query Statutory PC-PNDT Register
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/pcpndt/register?month=2026-11`
* **Headers**: Standard Authenticated

### 12.7 Export Statutory Monthly PC-PNDT Return PDF (Landscape)
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/pcpndt/register/pdf?month=2026-11`
* **Headers**: Standard Authenticated

### 12.8 Export Statutory Monthly PC-PNDT Register CSV
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/pcpndt/register/csv?month=2026-11`
* **Headers**: Standard Authenticated

---

## 13. Master Catalog: Procedures, Rooms & Equipment (Module 10)

### 13.1 Create Procedure Master
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/procedures`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "code": "MRI_LUMBAR_SPINE",
    "name": "MRI Lumbar Spine with Screening Whole Spine",
    "modality": "mri",
    "body_part": "lumbar_spine",
    "contrast_default": "none",
    "slot_minutes": 30,
    "fasting_hours": 0,
    "consent_required": false,
    "ionising": false,
    "obstetric": false,
    "preparation_text": "Remove all metal items, jewellery, watch, and credit cards before entering the MRI scanner room."
  }
  ```

### 13.2 List All Radiology Procedures
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/procedures?modality=ct`
* **Headers**: Standard Authenticated

### 13.3 Get Procedure Details by Code
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/procedures/{{procedureCode}}`
* **Headers**: Standard Authenticated

### 13.4 Update Procedure Master
* **Method & URL**: `PATCH {{baseUrl}}/api/v1/hospital/radiology/procedures/{{procedureCode}}`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "slot_minutes": 25,
    "preparation_text": "Fasting for 4 hours required for contrast studies."
  }
  ```

### 13.5 Create Imaging Room & Register Machines
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/rooms`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "code": "ROOM_CT_01",
    "name": "CT Scanner Suite 1 (Ground Floor Diagnostic Block)",
    "modality": "ct",
    "working_hours": {
      "start": "08:00",
      "end": "20:00"
    },
    "breaks": [
      {
        "start": "13:00",
        "end": "14:00",
        "label": "Lunch & Daily Calibration"
      }
    ],
    "emergency_slots": 4,
    "machines": [
      {
        "code": "CT_01",
        "make": "GE Healthcare",
        "model": "Revolution ACTs 128-Slice",
        "status": "working"
      }
    ]
  }
  ```

### 13.6 List All Imaging Rooms
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/rooms?modality=ct`
* **Headers**: Standard Authenticated

### 13.7 Get Single Room Details
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/rooms/{{roomId}}`
* **Headers**: Standard Authenticated

### 13.8 Update Imaging Room Attributes
* **Method & URL**: `PATCH {{baseUrl}}/api/v1/hospital/radiology/rooms/{{roomId}}`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "emergency_slots": 6
  }
  ```

### 13.9 Mark Machine Down (Downtime Event)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/rooms/{{roomId}}/machines/{{machineCode}}/down`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "reason": "Tube arc vacuum breakdown during high-kVp exposure",
    "estimated_recovery": "2026-11-06T18:00:00.000Z"
  }
  ```

### 13.10 Restore Machine to Working Status
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/rooms/{{roomId}}/machines/{{machineCode}}/up`
* **Headers**: Standard Authenticated
* **Request Body**: `{}`

### 13.11 Get Bookings Impacted by Machine Downtime
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/rooms/{{roomId}}/affected-bookings?machine_code={{machineCode}}`
* **Headers**: Standard Authenticated

### 13.12 Daily Morning Machine Startup Check
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/equipment/{{machineCode}}/startup-check`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "interlocks_ok": true,
    "warming_up_ok": true,
    "emergency_stop_ok": true,
    "laser_light_ok": true,
    "notes": "Morning tube warm-up routine completed successfully; zero faults"
  }
  ```

### 13.13 Phantom Quality Calibration Check
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/equipment/{{machineCode}}/quality-check`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "test_type": "phantom",
    "rule_result": "pass",
    "details": {
      "ct_number_water": 0.2,
      "ct_number_air": -998.4,
      "noise_sd": 3.8
    },
    "action_taken": "Within baseline tolerance; ready for clinical imaging"
  }
  ```

### 13.14 Daily Contrast Emergency Crash Cart Check
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/equipment/kit-check`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "kit_location": "CT_Control_Room_Crash_Cart",
    "adrenaline_available": true,
    "hydrocortisone_available": true,
    "chlorpheniramine_available": true,
    "oxygen_available": true,
    "resuscitation_equipment_ok": true,
    "seals_intact": true,
    "all_within_expiry": true,
    "rule_result": "pass"
  }
  ```

### 13.15 Get Equipment Quality & Maintenance Logs
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/equipment/logs?machine_code={{machineCode}}`
* **Headers**: Standard Authenticated

---

## 14. Radiation Safety & Staff TLD Badge Monitoring (Module 11)

### 14.1 Record Staff TLD Badge Dose Reading
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/radiation-safety/dose-records`
* **Headers**: Standard Authenticated (Requires Radiologist Role)
* **Request Body**:
  ```json
  {
    "user_id": "{{technicianId}}",
    "badge_no": "TLD-RAD-2026-088",
    "period_from": "2026-07-01",
    "period_to": "2026-09-30",
    "dose_msv": 5.8,
    "notes": "Quarterly TLD badge report from Avantec BARC accredited laboratory"
  }
  ```

### 14.2 Bulk Upload Staff TLD Badge Doses
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/radiation-safety/dose-records/bulk`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "records": [
      {
        "user_id": "{{technicianId}}",
        "badge_no": "TLD-RAD-2026-088",
        "period_from": "2026-07-01",
        "period_to": "2026-09-30",
        "dose_msv": 1.2
      },
      {
        "user_id": "{{radiologistId}}",
        "badge_no": "TLD-RAD-2026-004",
        "period_from": "2026-07-01",
        "period_to": "2026-09-30",
        "dose_msv": 0.4
      }
    ]
  }
  ```

### 14.3 Query Staff Dose Records
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/radiation-safety/dose-records?year=2026`
* **Headers**: Standard Authenticated

### 14.4 Get Department Annual Cumulative Dose Summary vs AERB Limits
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/radiation-safety/dose-summary?year=2026`
* **Headers**: Standard Authenticated

---

## 15. Teleradiology & Outsourced Reading Partners (Module 12)

### 15.1 Register External Reading Partner Vendor
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/teleradiology/partners`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "code": "TELERAD_DIRECT",
    "name": "Teleradiology Solutions Pvt Ltd",
    "gstin": "07AAAAA0000A1Z5",
    "contact": {
      "email": "reports@teleradsol.com",
      "phone": "+911145678900",
      "contact_person": "Operations Desk"
    },
    "attributes": {
      "modalities": ["ct", "mri", "xray"],
      "default_tat_hours": 4,
      "telerad_ae_title": "TELERAD_AE",
      "api_endpoint": "https://api.teleradsol.com/v1"
    }
  }
  ```

### 15.2 List Registered Reading Partners
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/teleradiology/partners`
* **Headers**: Standard Authenticated

### 15.3 Get Partner Details by ID
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/teleradiology/partners/{{partnerId}}`
* **Headers**: Standard Authenticated

### 15.4 Dispatch Study to Teleradiology Partner
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/teleradiology/dispatch`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "partner_party_id": "{{partnerId}}",
    "tat_committed_hours": 3,
    "fee": 650.0,
    "notes": "Night emergency trauma CT brain; immediate urgent tele-read requested"
  }
  ```

### 15.5 Ingest Partner Report (Preliminary Gating for Co-Signature)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/studies/{{studyId}}/teleradiology/receive`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "partner_radiologist_name": "Dr. Ramesh Nair, MD Radiodiagnosis",
    "partner_registration_no": "KMC-2012-77192",
    "technique": "Axial NCCT Brain 5mm slices",
    "findings": "Normal gray-white matter differentiation. No acute intracranial hemorrhage, mass effect, or midline shift. Ventricles and basal cisterns are normal.",
    "impression": "Normal non-contrast CT brain. No acute intracranial abnormality.",
    "is_critical": false
  }
  ```

---

## 16. Shift Continuity & Handover Governance (Module 13)

### 16.1 Compile Automated Real-Time Shift Summary
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/handover/summary`
* **Headers**: Standard Authenticated
* **Description**: Returns live active patients, pending scans, un-reported studies, down equipment, and kit check status.

### 16.2 Issue Shift Handover (Starts 30-Minute Acknowledgment Timer)
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/handover`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "to_user_id": "{{radiologistId}}",
    "shift_name": "Evening to Night Shift Handover",
    "shift_date": "2026-11-06",
    "notes": "CT 01 operating normally. Three trauma CT head scans pending final report signing.",
    "critical_followups": [
      "Trauma CT head in ICU Bed 2 pending post-decompression follow-up scan"
    ],
    "equipment_concerns": [],
    "custom_data": {}
  }
  ```

### 16.3 List Recent Department Handovers
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/handover`
* **Headers**: Standard Authenticated

### 16.4 Incoming Staff Acknowledge Handover
* **Method & URL**: `POST {{baseUrl}}/api/v1/hospital/radiology/handover/{{handoverId}}/acknowledge`
* **Headers**: Standard Authenticated
* **Request Body**:
  ```json
  {
    "notes": "Handover accepted. Checked status of three trauma head CTs and ICU Bed 2 patient."
  }
  ```

---

## 17. Operational Analytics & Audit Intelligence (Module 14)

### 17.1 Modality Volume Analytics
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/volume?from=2026-11-01&to=2026-11-30&group_by=modality`
* **Headers**: Standard Authenticated

### 17.2 Turnaround Time (TAT) Compliance Metrics
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/tat?from=2026-11-01&to=2026-11-30`
* **Headers**: Standard Authenticated

### 17.3 Machine Utilization & Downtime Statistics
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/machine-utilization?from=2026-11-01&to=2026-11-30`
* **Headers**: Standard Authenticated

### 17.4 Repeat Exposure & Technical Reject Analytics
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/repeats?from=2026-11-01&to=2026-11-30`
* **Headers**: Standard Authenticated

### 17.5 Contrast Adverse Event Frequency
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/contrast-reactions?from=2026-11-01&to=2026-11-30`
* **Headers**: Standard Authenticated

### 17.6 Radiation Dose Trends (DLP / DAP)
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/radiation-dose?modality=ct&from=2026-11-01&to=2026-11-30`
* **Headers**: Standard Authenticated

### 17.7 Critical Findings Alert & Acknowledgment Metrics
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/radiology/analytics/critical-findings?from=2026-11-01&to=2026-11-30`
* **Headers**: Standard Authenticated

---

## 18. Shared Clinical Imaging Results (Clinician & Nurse Portal)

### 18.1 Get All Released Imaging Results for an Encounter
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/clinical/imaging-results/encounters/{{encounterId}}`
* **Headers**: Standard Authenticated

### 18.2 Get Single Imaging Study Result with Signed Viewer URL
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/clinical/imaging-results/studies/{{studyId}}`
* **Headers**: Standard Authenticated

### 18.3 Longitudinal Patient Imaging History
* **Method & URL**: `GET {{baseUrl}}/api/v1/hospital/clinical/imaging-results/patients/{{patientId}}`
* **Headers**: Standard Authenticated
