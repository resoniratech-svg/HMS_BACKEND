# Complete Laboratory & Blood Bank Portal Postman Testing Guide

This markdown document provides a comprehensive, copy-paste ready reference for testing every single action and endpoint available to a **Lab Technician** (and associated laboratory sub-roles) in the Hospital Management System.

---

## Postman Environment Setup

### ⚡ One-Click Environment Import
A complete, pre-configured Postman environment file has been created at:
[`docs/HMS_Lab_Technician_Postman_Environment.json`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/HMS_Lab_Technician_Postman_Environment.json)

> **In Postman:**
> 1. Click **Import** (top left) -> Select `docs/HMS_Lab_Technician_Postman_Environment.json`.
> 2. In the top-right environment dropdown, select **"HMS - Lab Technician Environment"**.
> 3. All variables (`{{orderId}}`, `{{reportId}}`, `{{specimenBarcode}}`, `{{jwtToken}}`, etc.) will instantly resolve without red dashed outlines.

---

### Manual Environment Variables Table
If entering manually in Postman Environment Settings:

| Variable | Concrete Initial Value | Description |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | Application base server URL |
| `jwtToken` | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhMTExMTExMS0yMjIyLTMzMzMtNDQ0NC01NTU1NTU1NTU1NTEiLCJob3NwaXRhbElkIjoiNzNjMDcwZmUtNTIzZi00YmFlLThkNzktOTBlYTcxODFlMmU5Iiwicm9sZSI6Imhvc3BpdGFsX3N0YWZmIiwic3ViUm9sZSI6ImxhYl90ZWNobmljaWFuIiwiaWF0IjoxNzkzNzA4Nzc0LCJleHAiOjE3OTYzMDA3NzR9.6vNeVfch3bv3eLHlfeeqpjDrkNuzROUSy5wd0bw27i0` | Pre-generated 30-day Bearer JWT for Lab Tech |
| `hospitalId` | `73c070fe-523f-4bae-8d79-90ea7181e2e9` | Sunshine City Hospital UUID |
| `orderId` | `b1111111-2222-3333-4444-555555555551` | Routine CBC Service Order UUID |
| `statOrderId` | `b1111111-2222-3333-4444-555555555552` | Urgent STAT Electrolytes Order UUID |
| `specimenBarcode` | `BC-2026-0001` | Sample accession barcode |
| `reportId` | `faaaaaaa-2222-3333-4444-555555555551` | Final approved diagnostic lab report UUID |
| `patientId` | `a5d7b779-438b-4954-aaf9-ad4c46a21085` | Patient Sunita Sharma UUID |
| `donorId` | `d1111111-2222-3333-4444-555555555551` | Registered blood donor (Karan Malhotra) UUID |
| `bloodUnitId` | `bbbbbbbb-2222-3333-4444-555555555551` | Available PRBC B+ blood unit UUID |
| `crossmatchId` | `c1111111-2222-3333-4444-555555555551` | Blood crossmatch requisition UUID |
| `taskId` | `eeeeeeee-2222-3333-4444-555555555551` | Home phlebotomy collection task UUID |
| `handoverId` | `ffffffff-2222-3333-4444-555555555551` | Lab shift handover record UUID |
| `labInterfaceKey` | `LAB-KEY-SECURE-9988` | Pre-shared key for analyser machine interface |

### Standard Request Headers
For all authenticated laboratory user endpoints:
```json
{
  "Authorization": "Bearer {{jwtToken}}",
  "Content-Type": "application/json"
}
```

---

## 0. Authentication: Login & Token Retrieval

### 0.1 Login as Lab Technician
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/auth/login`
- **Headers:**
  ```json
  {
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "emailOrMobile": "labtech@hospital.com",
    "password": "Password123!",
    "channel": "web"
  }
  ```
- **Postman Tests Script (automatically extracts and sets environment variables):**
  ```javascript
  const response = pm.response.json();
  if (response.success && response.data) {
    pm.environment.set("jwtToken", response.data.accessToken);
    pm.environment.set("hospitalId", response.data.hospital.id);
  }
  ```

---

## 1. Dashboard & Live Updates (Module 1)

### 1.1 Get Lab Command Centre Counters
Returns real-time counters for pending collection, samples in transit, received, in process, entered awaiting verification, verified awaiting approval, critical pending acknowledgment, and active STAT orders.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/dashboard`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 1.2 Poll Real-Time Live Updates
Incremental delta polling to refresh live updates for orders, critical results, and urgent status changes without reloading the whole dashboard.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/updates?since=2026-11-03T04:00:00.000Z`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

---

## 2. Order Worklist & STAT Tracking (Module 2)

### 2.1 Get Master Lab Worklist
Filters pending lab orders by status, section, priority, encounter type, or doctor.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/worklist?status=ordered&priority=routine&section=hematology`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 2.2 Get STAT 60-Minute Countdown Board (Rule 6)
Monitors high-priority emergency orders, color-coded countdown timers, and escalation status.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/stat-board`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 2.3 Get Order Full Details by UUID
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 2.4 Cancel a Duplicate or Inappropriate Order
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}/cancel`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "reason": "Duplicate clinical order entered in error by ward doctor"
  }
  ```

---

## 3. Sample Collection & Phlebotomy (Module 3)

### 3.1 Get Phlebotomy Collection Queue
Displays all patients waiting for sample collection across OPD counters and inpatient wards.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/collection/queue?encounterType=ipd`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 3.2 Plan Tube Types & Volumes Before Drawing (Rule 3)
Calculates container types, cap colors, minimum volumes, and draw order for single or batched orders.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/collection/plan`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "orderIds": ["{{orderId}}"]
  }
  ```

### 3.3 Print / Generate Barcode Labels
Generates unique accession barcodes and formatted print layouts for specimen vacutainers.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/collection/labels`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "orderIds": ["{{orderId}}"],
    "sampleTypes": ["Whole Blood (EDTA)"]
  }
  ```

### 3.4 Record Sample Collection with Positive Patient Identity (Rule 2)
Verifies patient wristband or national ID, registers drawn specimen, and transitions order status.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/collection/record`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "orderIds": ["{{orderId}}"],
    "identity": {
      "identityMethod": "scan",
      "scannedValue": "PAT-9001"
    },
    "specimens": [
      {
        "barcode": "{{specimenBarcode}}",
        "sampleType": "Whole Blood (EDTA)",
        "container": "Lavender Top EDTA Vacutainer",
        "section": "hematology",
        "drawnVolumeMl": 3.0
      }
    ],
    "notes": "Venipuncture clean, first attempt right cubital fossa"
  }
  ```

### 3.5 Mark Specimen Collected (Single Barcode Scan)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/specimens/{{specimenBarcode}}/collected`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "notes": "Collected in OPD phlebotomy room 3"
  }
  ```

### 3.6 Mark Patient Refusal / Difficult Draw
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/specimens/{{specimenBarcode}}/refused`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "reason": "Patient refused venipuncture due to anxiety; ward nurse notified"
  }
  ```

### 3.7 Dispatch Batch of Samples to Central Processing
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/specimens/send`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "barcodes": ["{{specimenBarcode}}"],
    "courierOrStaff": "Ward Runner Raj"
  }
  ```

---

## 4. Central Receipt & Accessioning (Module 4)

### 4.1 Scan Barcode at Receipt Desk
Validates transit time, patient association, and requested tests upon physical arrival at accessioning desk.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/receipt/scan`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "barcode": "{{specimenBarcode}}"
  }
  ```

### 4.2 Accept Specimen & Record Cold Storage Rack
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/specimens/{{specimenBarcode}}/accept`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "storage": {
      "location": "RACK-HEMATOLOGY-01",
      "shelf": "Shelf A",
      "slot": "A12",
      "temperature": "2-8C"
    }
  }
  ```

### 4.3 Reject Specimen (Triggers Auto-Recollection Task - Rule 4)
Rejects unsuitable samples (e.g., hemolyzed, clotted, insufficient quantity) and automatically dispatches a recollection task.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/specimens/BC-2026-0001/reject` *(or `{{baseUrl}}/api/v1/hospital/lab/specimens/{{specimenBarcode}}/reject`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "reason": "Grossly hemolyzed sample (4+)",
    "notes": "Red blood cell lysis invalidates potassium and LDH tests",
    "autoRecollect": true
  }
  ```

### 4.4 Batch Accession Multiple Tubes
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/receipt/batch`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "barcodes": ["{{specimenBarcode}}", "BC-2026-0002"]
  }
  ```

### 4.5 Update Specimen Archive Storage Location
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/specimens/{{specimenBarcode}}/storage`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "location": "COLD-ROOM-02 / TRAY-4",
    "temperature": "-20C",
    "shelfLifeDays": 7
  }
  ```

---

## 5. Result Entry, Calculation & Delta Verification (Module 5)

### 5.1 Fetch Result Entry Worksheet & Parameters
Returns parameter templates, input types, biological reference ranges, and previous historical values.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/b1111111-2222-3333-4444-555555555551/entry` *(or `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}/entry`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 5.2 Submit Test Results (Auto-flags Reference Range & Sandboxed Formulas - Rules 11 & 12)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/b1111111-2222-3333-4444-555555555551/results` *(or `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}/results`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "results": [
      {
        "parameterCode": "HB",
        "valueNum": 14.2,
        "comments": "Normal hemoglobin"
      },
      {
        "parameterCode": "WBC",
        "valueNum": 7800,
        "comments": "Normal total leukocyte count"
      },
      {
        "parameterCode": "PLT",
        "valueNum": 240,
        "comments": "Adequate on smear examination"
      }
    ]
  }
  ```

### 5.3 Order Rerun with Reason (Preserves Original Measurement - Rule 5)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/results/13/rerun` *(or replace `13` with any result ID like `10`, or leave `your_result_uuid`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "rerunReason": "delta_check_deviation",
    "comment": "Sudden 50% drop compared to previous day; repeating on Sysmex XN550"
  }
  ```

### 5.4 Upload Result Graph / Instrument Attachment
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/b1111111-2222-3333-4444-555555555551/results/attachments` *(or `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}/results/attachments`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "fileUrl": "/uploads/lab/cbc_histogram_101.png",
    "fileName": "CBC Histogram Curve",
    "mimeType": "image/png"
  }
  ```

### 5.5 Verify Results for Pathologist Approval Queue (Rule 1 Two-Person Rule)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/b1111111-2222-3333-4444-555555555551/verify` *(or `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}/verify`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "notes": "All parameters checked; smear correlation complete; sent to pathologist"
  }
  ```

---

## 6. Add-On Tests & Patient App Visibility (Module 6)

### 6.1 Request Add-On Test on Existing Accessioned Specimen
Inherits existing specimen tube without re-bleeding patient if stability and volume permit.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/orders/b1111111-2222-3333-4444-555555555551/addon` *(or `{{baseUrl}}/api/v1/hospital/lab/orders/{{orderId}}/addon`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "testCode": "HS_CRP",
    "reason": "Doctor requested inflammatory marker on the same serum sample"
  }
  ```

### 6.2 Release Report to Patient Mobile Portal
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reports/faaaaaaa-2222-3333-4444-555555555551/release-patient` *(or `{{baseUrl}}/api/v1/hospital/lab/reports/{{reportId}}/release-patient`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

---

## 7. Critical Values Governance & Panic Call Read-Back (Module 7)

### 7.1 View Open Critical Panic Values
Lists all panic lab values awaiting physician telephone communication and read-back acknowledgment.
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/critical/orders`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 7.2 Log Mandatory Telephone Read-Back Call to Clinician (Rule 7)
Records mandatory telephone communication including doctor's name, timestamp, and read-back confirmation.
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/critical/orders/b1111111-2222-3333-4444-555555555551/call-log` *(or `{{baseUrl}}/api/v1/hospital/lab/critical/orders/{{orderId}}/call-log`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "calledTo": "Dr. Ramesh Gupta (Senior Resident ICU)",
    "contactNumber": "+919876543210",
    "readBackConfirmed": true,
    "notes": "Communicated Potassium 6.9 mEq/L at 10:15 AM. Doctor acknowledged and initiated calcium gluconate"
  }
  ```

### 7.3 Acknowledge Critical Alert
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/critical/orders/b1111111-2222-3333-4444-555555555551/ack` *(or `{{baseUrl}}/api/v1/hospital/lab/critical/orders/{{orderId}}/ack`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "notes": "Acknowledged by Lab Supervisor on duty"
  }
  ```

### 7.4 Re-Alert / Escalate Unacknowledged Critical Value
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/critical/b1111111-2222-3333-4444-555555555551/escalate` *(or `{{baseUrl}}/api/v1/hospital/lab/critical/{{orderId}}/escalate`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "reason": "No answer on ICU desk phone after 15 minutes; escalating to Medical Superintendent"
  }
  ```

---

## 8. Diagnostic Reports, Cumulative Trends & PDF (Module 8)

### 8.1 List Diagnostic Reports
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reports?status=approved`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 8.2 Get Report Full Details with Result History
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reports/{{reportId}}`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 8.3 Download / View Print-Ready Report Data
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reports/{{reportId}}/pdf`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 8.4 Dispatch Report via WhatsApp / SMS / Email
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reports/{{reportId}}/send`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "channels": ["sms", "email"],
    "recipientEmail": "patient@example.com",
    "recipientPhone": "+919876543210"
  }
  ```

### 8.5 Get Patient Cumulative Parameter Trend
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/patients/a5d7b779-438b-4954-aaf9-ad4c46a21085/cumulative?parameterCode=HB` *(or `?parameter=HB`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

---

## 9. Microbiology Staged Workflow & AST (Module 9)

### 9.1 View Active Microbiology Cases
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases?status=in_process`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 9.2 Record Interim Culture Stage (Gram Stain / Colony Morphology)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases/b1111111-2222-3333-4444-555555555551/stage` *(or `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases/{{orderId}}/stage`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "stage": "gram_stain",
    "findings": "Gram-negative bacilli seen in pairs and chains, pus cells 10-15/hpf",
    "interimNotes": "Preliminary report sent to treating physician"
  }
  ```

### 9.3 Release Preliminary Growth Report
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/microbiology/specimens/BC-2026-0001/preliminary` *(or `{{baseUrl}}/api/v1/hospital/lab/microbiology/specimens/{{specimenBarcode}}/preliminary`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "stage": "preliminary_growth",
    "findings": "Lactose-fermenting mucoid colonies observed on MacConkey agar after 24h"
  }
  ```

### 9.4 Record Organism Identification
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases/b1111111-2222-3333-4444-555555555551/organism` *(or `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases/{{orderId}}/organism`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "organismName": "Klebsiella pneumoniae",
    "colonyCount": "> 10^5 CFU/mL",
    "notes": "VITEK-2 identification 99% probability"
  }
  ```

### 9.5 Record Antibiotic Susceptibility Panel (Auto-triggers MDR Alert - Rule 13)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases/b1111111-2222-3333-4444-555555555551/sensitivity` *(or `{{baseUrl}}/api/v1/hospital/lab/microbiology/cases/{{orderId}}/sensitivity`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "organismName": "Klebsiella pneumoniae",
    "panel": [
      { "antibiotic": "Amikacin", "mic": 2.0, "interpretation": "sensitive" },
      { "antibiotic": "Ceftriaxone", "mic": 32.0, "interpretation": "resistant" },
      { "antibiotic": "Ciprofloxacin", "mic": 16.0, "interpretation": "resistant" },
      { "antibiotic": "Meropenem", "mic": 16.0, "interpretation": "resistant" },
      { "antibiotic": "Colistin", "mic": 0.5, "interpretation": "sensitive" }
    ]
  }
  ```

---

## 10. Histopathology & Tissue Archival (Module 10)

### 10.1 View Histopathology Cases
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/cases`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 10.2 Create Paraffin Blocks & Cassettes
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/cases/{{orderId}}/blocks`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "blockCount": 3,
    "blockLabels": ["BLK-A1", "BLK-A2", "BLK-B1"],
    "cassetteDetails": "Grossed tissue processed in automated tissue processor overnight"
  }
  ```

### 10.3 Create Glass Slides & Record Stains
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/cases/{{orderId}}/slides`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "blockId": "BLK-A1",
    "slideCount": 2,
    "stainingMethod": "Hematoxylin & Eosin (H&E)"
  }
  ```

### 10.4 List Archived Tissue Blocks
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/blocks`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 10.5 Record Block Loan / Retrieval for Second Opinion (Rule 17)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/blocks/{{reportId}}/retrieval`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "blockNo": "BLK-001",
    "requestedBy": "Tata Memorial Centre Oncopathology",
    "reason": "HER2 / Neu IHC & FISH testing",
    "expectedReturnDate": "2026-11-20"
  }
  ```

### 10.6 Record Block Return to Archival Cabinet (Rule 17)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/blocks/{{reportId}}/return`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "blockNo": "BLK-001",
    "notes": "Returned intact via DHL Courier, no section loss"
  }
  ```

### 10.7 Update Block Cabinet Coordinates
- **Method:** `PATCH`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/histopathology/blocks/{{reportId}}/location`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "blockNo": "BLK-001",
    "cabinet": "CABINET-03",
    "drawer": "DRAWER-B",
    "rack": "RACK-14",
    "slot": "SLOT-05"
  }
  ```

---

## 11. Outsourced Reference Lab Tests (Module 11)

### 11.1 Dispatch Samples to Reference Lab
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/outsourced/dispatch`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "specimenBarcodes": ["{{specimenBarcode}}"],
    "partnerName": "Dr Lal PathLabs",
    "courierName": "Blue Dart Healthcare",
    "trackingNo": "BD-77889900",
    "expectedReportDate": "2026-11-06T18:00:00.000Z"
  }
  ```

### 11.2 List Dispatched Outsourced Orders
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/outsourced`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 11.3 Ingest Partner Lab Result
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/outsourced/orders/b1111111-2222-3333-4444-555555555551/result` *(or `{{baseUrl}}/api/v1/hospital/lab/outsourced/orders/{{orderId}}/result`)*
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "partnerReportRef": "LAL-2026-998811",
    "results": [
      {
        "parameterCode": "VIT_D",
        "value": 18.5,
        "referenceRange": "30 - 100 ng/mL",
        "flag": "low"
      }
    ]
  }
  ```

---

## 12. Quality Control & Equipment Maintenance (Module 12)

### 12.1 Log Daily QC Run (Evaluates Westgard Rules - Rule 8)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/qc/run`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "analyserCode": "SYSMEX_XN550",
    "testCode": "CBC",
    "parameterCode": "HB",
    "controlLotNo": "LOT-QC-HB-2026",
    "level": "level1",
    "measuredValue": 10.1,
    "targetMean": 10.0,
    "standardDeviation": 0.25
  }
  ```

### 12.2 Get Levey-Jennings Chart Data
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/qc/levey-jennings?analyserCode=SYSMEX_XN550&parameterCode=HB&days=30`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 12.3 Check Today's QC Status Across Analysers
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/qc/status-today`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 12.4 Record EQAS (External Quality Assurance Survey) Result
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/qc/eqas`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "program": "CMC Vellore EQAS Biochemistry Cycle 2026",
    "analyserCode": "COBAS_6000",
    "sampleId": "EQAS-SAMPLE-03",
    "results": { "GLU": 124, "UREA": 34, "CREAT": 0.9 },
    "submittedAt": "2026-11-03T09:00:00.000Z"
  }
  ```

### 12.5 Log Equipment Daily Maintenance & Temperatures
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/equipment/log`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "equipmentCode": "FRIDGE-LAB-01",
    "logType": "temperature",
    "readings": {
      "temperatureCelsius": 4.1,
      "humidityPercent": 48
    },
    "notes": "Daily morning check OK, within 2-8 C range"
  }
  ```

---

## 13. Reagents & Inventory Management (Module 13)

### 13.1 Check Reagent Stock Levels & Stability
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reagents/stock`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 13.2 Raise Reagent Indent to Hospital Pharmacy / Store
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reagents/indent`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "itemCode": "RGT-CBC-DILUENT",
    "quantity": 10,
    "priority": "urgent"
  }
  ```

### 13.3 Open New Lot & Initialize On-Board Stability Timer (Rule 16)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reagents/a2222222-2222-3333-4444-555555555551/open`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "lotNumber": "LOT-DIL-2026-B",
    "stabilityDays": 30
  }
  ```

### 13.4 Log Daily Reagent Consumption
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/reagents/consume`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "itemCode": "RGT-CBC-DILUENT",
    "quantity": 2,
    "reason": "Routine analyzer test runs and daily wash cycle"
  }
  ```

---

## 14. Test Master Catalog Lookup (Module 14)

### 14.1 List All Configured Tests in Master Catalog
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/test-master`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 14.2 Inspect Parameters, Ranges & Specimen Requirements by Code
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/test-master/CBC`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

---

## 15. Blood Bank & Transfusion Medicine (Module 15)

### 15.1 Register Voluntary Blood Donor
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/donors`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "name": "Karan Malhotra",
    "gender": "male",
    "dob": "1994-08-15",
    "mobile": "9811223344",
    "bloodGroup": "O_POSITIVE",
    "address": "B-42 Vasant Kunj, New Delhi"
  }
  ```

### 15.2 Record Pre-Donation Medical Screening
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/donors/{{donorId}}/screening`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "weightKg": 68,
    "hbGdl": 14.2,
    "bpSystolic": 120,
    "bpDiastolic": 80,
    "questionnairePassed": true,
    "notes": "Healthy, eligible to donate 450 mL whole blood"
  }
  ```

### 15.3 Record Whole Blood Bleed Donation
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/donors/{{donorId}}/bleed`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "bagType": "triple_cda",
    "volumeMl": 450,
    "bleedStartTime": "2026-11-03T10:00:00.000Z",
    "bleedEndTime": "2026-11-03T10:09:00.000Z"
  }
  ```

### 15.4 Record Statutory 5-Panel TTI Testing (Rule 14)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/units/{{bloodUnitId}}/tests`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "hiv": "non_reactive",
    "hbsag": "non_reactive",
    "hcv": "non_reactive",
    "syphilis": "non_reactive",
    "malaria": "negative",
    "antibodyScreen": "negative"
  }
  ```

### 15.5 Separate Whole Blood into Components
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/units/{{bloodUnitId}}/components`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "components": ["prbc", "ffp", "platelets"]
  }
  ```

### 15.6 View Available Blood Bank Inventory
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/inventory?component=prbc&status=available`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 15.7 View Ward Blood Requisitions
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/requests?status=requested`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 15.8 Accept Blood Requisition
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/requests/{{crossmatchId}}/accept`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 15.9 Link Recipient Compatibility EDTA Sample
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/crossmatch/{{crossmatchId}}/link-sample`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "specimenBarcode": "{{specimenBarcode}}"
  }
  ```

### 15.10 Record Recipient Forward & Reverse Blood Grouping
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/crossmatch/{{crossmatchId}}/group`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "bloodGroup": "O_POSITIVE",
    "forwardGroup": "Anti-A: 0, Anti-B: 0, Anti-D: 4+",
    "reverseGroup": "A cells: 4+, B cells: 4+"
  }
  ```

### 15.11 Perform Major & Minor Crossmatch Test
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/crossmatch/{{crossmatchId}}/test`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "unitId": "{{bloodUnitId}}",
    "result": "compatible",
    "method": "gel_card",
    "notes": "Negative for agglutination in AHG phase"
  }
  ```

### 15.12 Reserve Compatible Units (48h Auto-Expiry Timer)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/crossmatch/{{crossmatchId}}/reserve`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "unitIds": ["{{bloodUnitId}}"],
    "reserveHours": 48
  }
  ```

### 15.13 Issue Blood Unit to Ward Nurse with Recipient Verification (Rule 14)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/crossmatch/{{crossmatchId}}/issue`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "unitId": "{{bloodUnitId}}",
    "issuedToStaffName": "Nurse Preeti Kaur",
    "issuedToStaffId": "preeti-nurse-uuid",
    "verificationMethod": "scan",
    "verifiedRecipientBarcode": "PAT-9001"
  }
  ```

### 15.14 Evaluate Ward Blood Unit Return (30-Minute Cold Chain Rule 15)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/units/{{bloodUnitId}}/return`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "minutesOut": 22,
    "temperatureOk": true,
    "portPunctured": false,
    "reason": "Patient developed sudden fever before transfusion began; returned in cold box"
  }
  ```

### 15.15 Discard Compromised Unit
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/units/{{bloodUnitId}}/discard`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "reason": "Exceeded 30 minutes at room temperature outside blood bank refrigerator"
  }
  ```

### 15.16 Log Adverse Transfusion Reaction Investigation
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/crossmatch/{{crossmatchId}}/reaction`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "reactionType": "febrile_non_hemolytic",
    "symptoms": "Chills and fever 101.4 F 30 min into transfusion",
    "postTransfusionUrine": "Clear, no hemoglobinuria",
    "repeatDirectCoombTest": "Negative"
  }
  ```

### 15.17 View Statutory Blood Bank Registers
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/blood-bank/registers?type=donor_register`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

---

## 16. Home Phlebotomy Collection (Module 16)

### 16.1 List Scheduled Home Collections
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/home-collections?status=pending`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 16.2 Book New Home Phlebotomy Request
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/home-collections`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "patientId": "a5d7b779-438b-4954-aaf9-ad4c46a21085",
    "orderIds": ["{{orderId}}"],
    "scheduledAt": "2026-11-04T07:30:00.000Z",
    "contactPhone": "+919876543210",
    "address": {
      "line1": "Flat 302, Green Glen Apartments",
      "city": "Bengaluru",
      "pincode": "560103",
      "landmark": "Near Bellandur Lake"
    },
    "instructions": "Fasting sample required; ring the front bell",
    "fastingRequired": true
  }
  ```

### 16.3 Assign Phlebotomist to Task
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/home-collections/{{taskId}}/assign`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "phlebotomistId": "a1111111-2222-3333-4444-555555555551"
  }
  ```

### 16.4 Start Trip
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/home-collections/{{taskId}}/start`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 16.5 Record Doorstep Collection with Positive Patient Identity (Rule 2)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/home-collections/{{taskId}}/collect`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "identity": {
      "identityMethod": "manual",
      "confirmedFields": {
        "name": "Suresh Menon",
        "dob": "1968-12-04"
      }
    },
    "specimens": [
      {
        "barcode": "BC-HOME-9901",
        "orderIds": ["{{orderId}}"],
        "sampleType": "Fluoride Plasma",
        "container": "Gray Top Tube",
        "section": "biochemistry",
        "conditions": {
          "coldBoxTempCelsius": 4.5
        }
      }
    ],
    "notes": "Fasting confirmed for 10 hours",
    "paymentCollected": {
      "amount": 450,
      "paymentMode": "upi",
      "referenceNo": "UPI-IND-778899"
    }
  }
  ```

### 16.6 Handover Home Samples to Central Lab Reception
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/home-collections/{{taskId}}/handover`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "notes": "Returned with cold box at 4.2 C. 1 Fluoride tube handed over."
  }
  ```

---

## 17. Shift Handover & Continuity (Module 17)

### 17.1 Generate Shift Handover Auto-Draft Summary
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/handover/draft`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 17.2 Create Outgoing Shift Handover
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/handover`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "shiftName": "Morning to Evening Handover (08:00 - 16:00)",
    "toUserId": "a1111111-2222-3333-4444-555555555552",
    "outgoingNotes": "4 pending CBCs in process. 1 critical potassium phoned to ICU. All daily QC passed.",
    "equipmentNotes": "Sysmex XN550 diluent replaced at 14:00. Cobas 6000 running smoothly.",
    "includedSections": ["hematology", "biochemistry", "blood_bank"]
  }
  ```

### 17.3 List Past Lab Handovers
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/handover`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 17.4 Get Handover Details by UUID
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/handover/{{handoverId}}`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 17.5 Acknowledge Incoming Handover (Enforces 30-Minute Window)
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/handover/{{handoverId}}/acknowledge`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "notes": "Reviewed all open STAT orders, pending critical calls, and confirmed reagent levels"
  }
  ```

---

## 18. Laboratory Operational & Governance Analytics (Module 18)

### 18.1 Turnaround Time (TAT) Adherence Report
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/analytics/tat?from=2026-10-01&to=2026-11-03`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 18.2 Specimen Rejection Analytics & Causes
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/analytics/rejections?from=2026-10-01&to=2026-11-03`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 18.3 Critical Panic Values Read-Back Latency Audit
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/analytics/critical?from=2026-10-01&to=2026-11-03`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 18.4 Re-run Rate & Clinical Justification Audit
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/analytics/reruns?from=2026-10-01&to=2026-11-03`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 18.5 QC Pass Rate & Westgard Violations by Analyser
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/analytics/qc?from=2026-10-01&to=2026-11-03`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

### 18.6 Blood Bank Inventory & Discard Audit
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/analytics/blood-bank?from=2026-10-01&to=2026-11-03`
- **Headers:**
  ```json
  {
    "Authorization": "Bearer {{jwtToken}}"
  }
  ```

---

## 19. Analyser Machine Interface Bridge (Module 19)

> **Important:** Analyser interface endpoints use machine authentication headers (`x-hospital-id` and `x-lab-interface-key`) instead of user JWT tokens.

### 19.1 Analyser Queries Worklist for Pending Samples
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/interface/worklist?analyser=SYSMEX_XN550`
- **Headers:**
  ```json
  {
    "x-hospital-id": "{{hospitalId}}",
    "x-lab-interface-key": "{{labInterfaceKey}}",
    "Content-Type": "application/json"
  }
  ```

### 19.2 Analyser Ingests Patient Test Results
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/interface/results`
- **Headers:**
  ```json
  {
    "x-hospital-id": "{{hospitalId}}",
    "x-lab-interface-key": "{{labInterfaceKey}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "analyserCode": "SYSMEX_XN550",
    "barcode": "{{specimenBarcode}}",
    "results": [
      { "parameterCode": "HB", "value": 13.8 },
      { "parameterCode": "WBC", "value": 6900 },
      { "parameterCode": "PLT", "value": 210 }
    ]
  }
  ```

### 19.3 Analyser Ingests Quality Control (QC) Measurements
- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/v1/hospital/lab/interface/qc`
- **Headers:**
  ```json
  {
    "x-hospital-id": "{{hospitalId}}",
    "x-lab-interface-key": "{{labInterfaceKey}}",
    "Content-Type": "application/json"
  }
  ```
- **Body (raw JSON):**
  ```json
  {
    "analyserCode": "SYSMEX_XN550",
    "controlLotNo": "QC-SYS-2026-1",
    "level": "level1",
    "parameterCode": "HB",
    "measuredValue": 9.95,
    "targetMean": 10.0,
    "standardDeviation": 0.2
  }
  ```
