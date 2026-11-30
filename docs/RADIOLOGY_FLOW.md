# Radiology Portal API Workflows & Examples (PART F)

This document provides complete end-to-end clinical and operational API workflows with request/response payloads for the multi-tenant Hospital Management System (HMS) Radiology Portal.

---

## 1. Flow F1: Order Release & Compatible Grouping

### 1.1 OPD Order Payment Release
When an outpatient order is placed at reception, it remains in `awaiting_payment` until the bill is settled. Upon payment confirmation, the order-release hook creates the `imaging_studies` record:

* **Endpoint**: `POST /api/v1/hospital/reception/bills/:id/payments`
* **Trigger**: Core hook `onRadiologyOrderReleased` in `src/modules/hospital/core/orders.core.ts`.
* **State Change**:
  * `service_orders.rad_status`: `'awaiting_payment'` $\rightarrow$ `'to_schedule'`.
  * `imaging_studies`: Created with status `'to_schedule'`, linked via `order_ids = [orderId]`.

### 1.2 Multi-Procedure Compatible Order Grouping
Simultaneous orders for compatible anatomy (e.g. CT Chest + CT Abdomen) are grouped into a single accession:
* **Accession**: `ACC-2026/0101`
* **`order_ids`**: `["uuid-ct-chest", "uuid-ct-abdomen"]`
* **Machine Slot**: Single continuous appointment time allocated on the CT scanner.

---

## 2. Flow F2: Slot Scheduling & Machine Downtime

### 2.1 Calculate Available Slots
* **Endpoint**: `GET /api/v1/hospital/radiology/scheduling/slots?room_id=room-uuid&date=2026-11-04`
* **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "data": {
      "room_id": "8939c381-8b29-4592-8092-d61001bc91a1",
      "date": "2026-11-04",
      "available_slots": [
        { "start": "09:00", "end": "09:20", "machine_code": "CT_01" },
        { "start": "09:20", "end": "09:40", "machine_code": "CT_01" },
        { "start": "09:40", "end": "10:00", "machine_code": "CT_01" }
      ]
    }
  }
  ```

### 2.2 Book Study Appointment
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/schedule`
* **Request**:
  ```json
  {
    "room_id": "8939c381-8b29-4592-8092-d61001bc91a1",
    "machine_code": "CT_01",
    "scheduled_start": "2026-11-04T09:20:00.000Z",
    "slot_minutes": 20
  }
  ```
* **Double-Booking Protection**: Any concurrent attempt to overlap on `CT_01` returns HTTP 409 `SLOT_TAKEN` enforced by PostgreSQL `btree_gist` exclusion constraint.

---

## 3. Flow F3: Check-In & Safety Screening Gate

### 3.1 Patient Check-In with Two-Factor Identity Verification
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/check-in`
* **Request**:
  ```json
  {
    "identity_method": "scan",
    "scanned_value": "PAT-10023",
    "weight_kg": 72.5
  }
  ```
* **Response** (`200 OK`): Transitions study to `'checked_in'`.

### 3.2 Pre-Scan Safety Answers & Kidney/eGFR Gate
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/safety/answers`
* **Request (CT with Contrast)**:
  ```json
  {
    "checklist_code": "CT_IV_CONTRAST_V1",
    "answers": {
      "fasting_hours": 4,
      "allergy_history": false,
      "asthma": false,
      "diabetes_metformin": false
    }
  }
  ```
* **Automatic Kidney Gate**: Backend queries `lab_results` for patient's serum creatinine / eGFR within 30 days. If eGFR $< 30\text{ mL/min/1.73m}^2$ or missing, study is placed on hold (`safety.result = 'on_hold'`).
* **Radiologist Override**: Radiologist reviews hydration protocol and unblocks:
  * **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/safety/decision`
  * **Request**:
    ```json
    {
      "decision": "proceed",
      "clinical_justification": "Patient adequately hydrated with IV normal saline pre-scan."
    }
    ```

---

## 4. Flow F4: Scan Execution & Contrast Reaction Emergency

### 4.1 Start Scan
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/start`
* **Request**:
  ```json
  {
    "machine_code": "CT_01",
    "protocol": "Non-contrast Head CT + Contrast Angiography",
    "identity_method": "manual"
  }
  ```

### 4.2 Severe Contrast Reaction Protocol
If patient develops bronchospasm or anaphylaxis:
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/contrast-reaction`
* **Request**:
  ```json
  {
    "severity": "severe",
    "symptoms": ["urticaria", "stridor", "hypotension"],
    "immediate_action_taken": "Injection Adrenaline 0.5mg IM, Hydrocortisone 100mg IV, 100% O2 via NRB mask"
  }
  ```
* **Automatic System Actions**:
  1. Halts scan immediately.
  2. Raises Level 3 escalating alert (`CRITICAL_CONTRAST_REACTION`).
  3. Creates formal incident report in `incidents` (`incident_type = 'contrast_reaction'`).
  4. Prompts care team to update patient allergy records.

### 4.3 End Scan & Log Dose/Consumables
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/end`
* **Request**:
  ```json
  {
    "radiation_dose": {
      "dlp_mgy_cm": 450.5,
      "ctdivol_mgy": 12.4
    },
    "consumables": [
      { "item_code": "CONTRAST_OMNI_350", "quantity": 1 },
      { "item_code": "SYRINGE_50ML_INJECTOR", "quantity": 2 }
    ]
  }
  ```
* **Stock & Billing**: Automatically creates `stock_movements` deducting inventory and posts billing `charges`.

---

## 5. Flow F5: Structured Reporting & Critical Findings

### 5.1 Save Draft Report
* **Endpoint**: `POST /api/v1/hospital/radiology/reports/draft`
* **Request**:
  ```json
  {
    "study_id": "e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55",
    "technique": "High-resolution axial volumetric CT of the chest without IV contrast.",
    "findings": "Clear bilateral lung fields. No focal consolidation, pneumothorax, or pleural effusion.",
    "impression": "Normal non-contrast CT study of the thorax.",
    "recommendations": "No further imaging required."
  }
  ```

### 5.2 Sign Report
* **Endpoint**: `POST /api/v1/hospital/radiology/reports/:id/sign`
* **Credential Verification**: Radiologist's `users.profile.clinical.registration_no` must have a future `registration_expiry`.
* **Immutability**: Report is locked by PostgreSQL trigger (`trg_radiology_report_immutability`).
* **Results Gating**: Order marked `'final'`, triggering notification to ordering doctor and ward nurse.

### 5.3 Verbal Critical Findings Communication
When an acute abnormality (e.g. tension pneumothorax, aortic dissection) is discovered:
* **Endpoint**: `POST /api/v1/hospital/radiology/reports/:id/critical-call`
* **Request**:
  ```json
  {
    "informed_doctor_name": "Dr. R. K. Sharma (ICU In-Charge)",
    "informed_doctor_phone": "+919876543210",
    "read_back_confirmed": true,
    "findings_communicated": "Acute large left-sided tension pneumothorax with mediastinal shift",
    "notes": "Immediate chest drain insertion recommended"
  }
  ```

---

## 6. Flow F6: Obstetric Ultrasound & PC-PNDT Form F

### 6.1 Draft Form F
* **Endpoint**: `POST /api/v1/hospital/radiology/pcpndt/form-f/draft`
* **Statutory Check**: Ultrasound machine must have active licence in `compliance_records`, and radiologist must be registered in `hospital_settings.radiology.pcpndt_authorised_user_ids`.
* **Zero Foetal Sex Concealment**: Any mention of foetal gender/sex in clinical indication or findings is rejected with HTTP 422 `FOETAL_SEX_DISCLOSURE_PROHIBITED`.

### 6.2 Patient & Doctor Statutory Declarations
* **Patient Declaration**: `POST /api/v1/hospital/radiology/pcpndt/form-f/:id/patient-declaration`
* **Doctor Declaration**: `POST /api/v1/hospital/radiology/pcpndt/form-f/:id/doctor-declaration`
* **PDF Export**: `GET /api/v1/hospital/radiology/pcpndt/form-f/:id/pdf` generates statutory Form F PDF.

---

## 7. Flow F7: Radiation Safety & Staff Dose Monitoring

### 7.1 Record TLD Badge Reading
* **Endpoint**: `POST /api/v1/hospital/radiology/radiation-safety/dose-records`
* **Request**:
  ```json
  {
    "user_id": "c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33",
    "badge_no": "TLD-RAD-2026-088",
    "period_from": "2026-07-01",
    "period_to": "2026-09-30",
    "dose_msv": 5.8
  }
  ```
* **AERB Escalation**: Since $5.8\text{ mSv} > 5.0\text{ mSv}$ quarterly threshold, backend automatically sets `over_limit = true`, creates a Level 3 escalating alert (`AERB_DOSE_LIMIT_EXCEEDED`), and notifies the Radiation Safety Officer (RSO).

---

## 8. Flow F8: Teleradiology & Shift Handover

### 8.1 Outsource Study to Reading Partner
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/teleradiology/dispatch`
* **Request**:
  ```json
  {
    "partner_party_id": "d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44",
    "tat_committed_hours": 3,
    "fee": 350.0,
    "notes": "Emergency outsourced read requested"
  }
  ```

### 8.2 Ingest Partner Report (Policy Gate)
* **Endpoint**: `POST /api/v1/hospital/radiology/studies/:id/teleradiology/receive`
* **Co-Sign Policy**: If `teleradiology_cosign_required` is true, report is ingested as `'draft'` requiring in-house radiologist co-signature; if false, it auto-signs and releases directly.

### 8.3 Radiology Shift Handover
* **Endpoint**: `POST /api/v1/hospital/radiology/handover`
* **Auto-Summary**: Aggregates active patients, pending scans, un-reported studies, down equipment, and contrast kit checks.
* **Acknowledgment**: Incoming staff acknowledges within 30 minutes via `POST /api/v1/hospital/radiology/handover/:id/acknowledge`.
