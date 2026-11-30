# Radiology PACS & Modality Worklist Integration Guide

## 1. Overview
The Hospital Management System (HMS) Radiology Portal does **not** store or render full volumetric DICOM image series directly when an external Picture Archiving and Communication System (PACS) or vendor-neutral archive (VNA) exists.

Instead, the backend provides:
1. **Modality Worklist (MWL) Feed** (`GET /api/v1/hospital/radiology/pacs/worklist`): An interface queried by PACS brokers and modality machines using accession numbers.
2. **Study Received Webhook** (`POST /api/v1/hospital/radiology/pacs/study-received`): Receives automated notifications from the PACS when image acquisition and transfer are completed.
3. **Signed Web Viewer Resolver** (`GET /api/v1/hospital/radiology/studies/:id/viewer-link`): Generates time-limited, signed URLs pointing to the hospital's web-based DICOM viewer.
4. **Direct File Upload Fallback**: Facilities without PACS can upload DICOM/JPG/PNG/PDF files to S3-compatible object storage via `POST /api/v1/hospital/radiology/studies/:id/images/upload`.

---

## 2. Authentication & Security
* PACS endpoints (`/pacs/*`) operate without an interactive user session.
* Authentication is enforced via an HTTP header:
  ```http
  x-pacs-key: <hospital-pacs-api-key>
  ```
* The key is verified against a bcrypt/HMAC hash stored in `hospital_settings` where `section = 'pacs'`.
* Optional IP allowlisting (`ip_allowlist`) is supported to restrict broker access to internal network gateways.
* All access is recorded in `audit_logs` under `userRole = 'pacs'`.

---

## 3. Endpoints Specification

### 3.1 Modality Worklist (MWL) Feed
Retrieves scheduled and checked-in imaging studies ready for acquisition on a given machine or room.

* **Method & Path**: `GET /api/v1/hospital/radiology/pacs/worklist`
* **Query Parameters**:
  * `machine`: (Optional) Machine code (e.g. `CT_01`, `MRI_3T`).
  * `modality`: (Optional) Modality filter (e.g. `CT`, `MR`, `XR`).
* **Headers**: `x-pacs-key: <secret>`
* **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "data": [
      {
        "accession_no": "ACC-2026/0101",
        "study_id": "e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55",
        "patient": {
          "patient_no": "PAT-10023",
          "full_name": "Rajesh Sharma",
          "gender": "male",
          "dob": "1982-05-14",
          "weight_kg": 72.5
        },
        "procedure": {
          "code": "CT_CHEST_PLAIN",
          "name": "CT Chest Plain (High Resolution)",
          "modality": "ct",
          "body_part": "chest"
        },
        "scheduled_start": "2026-11-04T10:00:00.000Z",
        "machine_code": "CT_01",
        "room_name": "CT Suite 1",
        "walk_in": false,
        "priority": "routine"
      }
    ]
  }
  ```

---

### 3.2 Study Received Notification (Webhook)
Called by PACS when a study has been successfully archived.

* **Method & Path**: `POST /api/v1/hospital/radiology/pacs/study-received`
* **Headers**:
  * `Content-Type: application/json`
  * `x-pacs-key: <secret>`
* **Request Body**:
  ```json
  {
    "accession_no": "ACC-2026/0101",
    "study_instance_uid": "1.2.840.113619.2.55.3.6046883.890.1730701200.123",
    "series_count": 4,
    "image_count": 520,
    "viewer_url": "https://pacs.hospital.org/viewer?studyUID=1.2.840.113619.2.55.3.6046883.890.1730701200.123"
  }
  ```
* **Processing Workflow**:
  1. Locates `imaging_studies` by `(hospital_id, accession_no)`.
  2. Updates `images` JSON:
     ```json
     {
       "study_instance_uid": "1.2.840.113619.2.55.3.6046883.890.1730701200.123",
       "series_count": 4,
       "image_count": 520,
       "viewer_url": "https://pacs.hospital.org/viewer?studyUID=1.2.840.113619.2.55.3.6046883.890.1730701200.123",
       "received_at": "2026-11-04T10:35:12.000Z"
     }
     ```
  3. Transitions study status to `'images_received'`.
  4. Updates associated `service_orders.rad_status` to `'images_received'`.
  5. Places study onto the radiologist **Reporting Queue** (`GET /radiology/reporting-queue`).
* **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "message": "Study images registered successfully",
    "data": {
      "accession_no": "ACC-2026/0101",
      "status": "images_received"
    }
  }
  ```

---

### 3.3 Short-Lived Signed Viewer Link Resolver
Used by the Doctor Portal, Nurse Station, and Patient App to open DICOM web viewers securely.

* **Method & Path**: `GET /api/v1/hospital/radiology/studies/:id/viewer-link`
* **Authentication**: User Bearer JWT session
* **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "data": {
      "viewer_url": "https://pacs.hospital.org/viewer?studyUID=1.2.840.113619.2.55.3.6046883.890.1730701200.123&token=eyJhbGciOi...",
      "expires_at": "2026-11-04T11:05:12.000Z",
      "mode": "pacs"
    }
  }
  ```
