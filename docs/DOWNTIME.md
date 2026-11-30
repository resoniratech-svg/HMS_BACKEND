# Hospital Downtime Protocol, Emergency Continuity & Back-Entry Window

## 1. Overview & Clinical Context

In a modern 24/7 hospital environment, IT downtime—whether planned for server upgrades or unplanned due to network failure, power outage, or hardware crash—poses severe risks to clinical workflows (inability to view patient histories, dispense medication, verify lab results, or process admissions).

The **HMS Downtime Protocol** provides a resilient continuity framework across three distinct phases:
1. **Pre-Outage Preparation & Scheduling:** Advance notification, hourly ward chart printouts, and disaster drills.
2. **Outage Continuity:** Immediate system-wide banner broadcast via shared `system-status`, offline paper form procedures, and operational timeline logging.
3. **Post-Outage Recovery (Back-Entry Window):** Controlled retroactive digital data entry with temporal boundary validation, summary audit tallies, and automatic clinical incident registration.

---

## 2. Downtime Lifecycle State Machine

```
[ Scheduled ] ───( Start )───► [ Active ] ───( End )───► [ Back-Entry ] ───( Close )───► [ Closed ]
      │                            ▲
      │ (Cancel)                   │ (Declare)
      ▼                            │
 [ Cancelled ]              [ Unplanned ]
```

### State Definitions
- **`scheduled`**: Planned maintenance registered in advance with scheduled start and expected end timestamps.
- **`active`**: Hospital is in active outage mode. System-status exposes live downtime banners to Doctor, Nurse, MOD, Pharmacy, Lab, Radiology, and Reception portals.
- **`back_entry`**: Systems have been restored online. The post-outage back-entry grace window is active (default 24 hours). Staff enter offline paper records marked `downtime_entry: true`.
- **`closed`**: Back-entry window has closed. Summary statistics are compiled. An incident record may be created in the clinical `incidents` register.
- **`cancelled`**: Scheduled planned downtime cancelled before activation.

### Concurrency Invariant (`one_open_downtime`)
The system strictly prohibits overlapping active outages. Attempting to declare an unplanned outage or start a scheduled downtime while another downtime is in `active` or `back_entry` state returns HTTP 409 (`DOWNTIME_ALREADY_ACTIVE`).

---

## 3. Downtime Operations

### 3.1 Planned Downtime Scheduling
- **Endpoint:** `POST /api/v1/hospital/it/downtime/schedule` (`it_admin` only)
- **Parameters:** `reason` (`maintenance`, `upgrade`, `relocation`, `hardware`, `other`), `scheduledStart`, `expectedEnd`, `areaIds` (optional specific locations), and `description`.
- **Numbering:** Uses the hospital's financial-year sequence generator producing identifiers such as `DT-2026-27/00001`.
- **Reminders:** Scheduled background cron tasks scan for upcoming downtimes and alert staff 2.5 hours prior to the scheduled start.

### 3.2 Immediate Outage Declaration
- **Endpoint:** `POST /api/v1/hospital/it/downtime/declare` (`it_admin` only)
- **Parameters:** `reason` (`network`, `power`, `database`, `hardware`, `cyber`, `isp`, `other`), `description`, `areaIds` (optional).
- **Behavior:**
  - Status immediately set to `active`.
  - Dispatches high-priority in-app and email alerts to the Medical Officer of Day (MOD) and clinical nursing leads.
  - Broadcasts operational banner text across all web and tablet interfaces via `/api/v1/hospital/core/system-status`.

### 3.3 Real-Time Timeline Logging
- **Endpoint:** `POST /api/v1/hospital/it/downtime/:id/note` (accessible to `it_admin` and `it_helpdesk`)
- **Behavior:** Appends immutable timestamped log entries (`by`, `at`, `text`) to the downtime's JSON `timeline` array, recording switch reboots, ISP updates, database restores, and operational notes.

---

## 4. Post-Outage Recovery: The Back-Entry Window (Rule G7)

When IT services are restored, clinical staff must digitize orders, vitals, nursing notes, and administrations that were recorded on paper during the outage.

### 4.1 Opening the Back-Entry Window
- **Endpoint:** `POST /api/v1/hospital/it/downtime/:id/end`
- **Behavior:**
  1. Sets `status: 'back_entry'` and records `endedAt: now`.
  2. Sets `backEntryUntil = now + (backEntryHoursOverride || hospital_settings.it.downtime.back_entry_hours)`. Default is 24 hours.
  3. Updates the shared `system-status` banner to indicate that the system is online and the back-entry window is open.

### 4.2 Back-Entry Permission Validator (`isBackEntryPermitted`)
Every clinical endpoint accepting retroactive entries (Nurse MAR administrations, Doctor clinical notes, Patient vitals) calls the core shared helper:
```ts
isBackEntryPermitted(hospitalId, locationId, performedAt)
```
The validator enforces four non-bypassable constraints:
1. **Downtime Existence:** An open downtime must exist for the hospital in `active` or `back_entry` status.
2. **Area Containment:** If the downtime specified `area_ids`, the patient's ward or care location must match one of those areas (if `area_ids` is empty, whole hospital is assumed).
3. **Grace Period Timing:** If the status is `back_entry`, the current wall-clock time must not have exceeded `backEntryUntil`.
4. **Outage Interval Constraint:** The record's clinical `performedAt` timestamp must fall inside the actual outage interval:
   $$\text{startedAt} \le \text{performedAt} \le \text{endedAt}$$
   Entries with `performedAt` before the outage or after the outage restoration are rejected with HTTP 400 (`PERFORMED_AT_OUTSIDE_OUTAGE`).

### 4.3 Closing the Back-Entry Window & Clinical Incident Linkage
- **Endpoint:** `POST /api/v1/hospital/it/downtime/:id/close-back-entry`
- **Behavior:**
  1. Status updates to `closed`.
  2. The system queries clinical entries recorded during the outage and compiles summary metrics: total observations, medications administered, clinical notes, and bed movements flagged with `downtime_entry: true`.
  3. **Accreditation & Governance Incident Registration:** If `createIncident: true` is requested, the system automatically creates a linked record in the `incidents` table:
     - `incident_type: 'it_downtime'`
     - Links `incident_id` back to the `downtime_events` record.
     - Logs the downtime number, total outage duration in minutes, affected areas, and back-entry counts.

---

## 5. Offline Preparedness & Ward Printouts

### 5.1 Ward Printout Freshness Verification
- **Endpoint:** `GET /api/v1/hospital/it/downtime/printouts`
- **Behavior:**
  - Evaluates inpatient wards for recent offline emergency chart printouts (nurse hourly MAR and patient roster snapshots).
  - Evaluates age against `hospital_settings.it.downtime.printout_max_age_min` (default 60 minutes):
    - `fresh`: Snapshot generated within the last 60 minutes.
    - `stale`: Snapshot exists but is older than 60 minutes.
    - `missing`: No recent printout record exists for the ward.
  - Background scheduled tasks flag missing or stale printouts if an active outage is triggered.

### 5.2 Quarterly Disaster Readiness Checklist
- **Endpoint:** `POST /api/v1/hospital/it/downtime/readiness-check`
- **Behavior:**
  - IT and nursing leadership conduct periodic disaster recovery drills.
  - Records verification of emergency paper forms, backup battery power, and paper stock per ward.
  - Stores audit details in `hospital_settings` under key `downtime_readiness`.

### 5.3 PDF Downtime Summary Report
- **Endpoint:** `GET /api/v1/hospital/it/downtime/:id/summary`
- **Behavior:** Generates and streams a formatted PDF summary via `pdfkit` containing outage duration, affected wards, technician timeline notes, and retroactive back-entry statistics for regulatory compliance.
