# Manager on Duty (MOD) Settings Specification

This document details the configuration parameters, schemas, default values, operational thresholds, and illustrative examples for the `mod` section in `hospital_settings` within the multi-tenant SaaS Hospital Management System (HMS).

Hospital Administrators and Medical Superintendents configure this section via `GET/PUT /api/v1/hospital/mod/settings` to define administrative boundaries, financial delegation limits, out-of-hours windows, escalation timing, checklists, emergency response teams, and automated morning reporting.

---

## 1. Complete Settings JSON Schema & Example

```json
{
  "section": "mod",
  "limits": {
    "discount": 5000.00,
    "refund": 10000.00,
    "credit_discharge": 50000.00,
    "write_off": 15000.00,
    "emergency_purchase": 25000.00,
    "roster_override": 0.00,
    "cash_difference": 2000.00,
    "bed_release": 0.00
  },
  "out_of_hours_windows": {
    "weekday_nights": {
      "start": "20:00",
      "end": "08:00"
    },
    "weekends": true,
    "holidays": true,
    "allow_office_hours_if_admin_unavailable": true
  },
  "fallback_users": [
    "c8a14b0b-7123-4567-89ab-cdef01234567",
    "d9b25c1c-8234-5678-90bc-def012345678"
  ],
  "acknowledgement_times": {
    "mod_escalation_renotify_minutes": 5,
    "final_fallback_minutes": 15,
    "handover_ack_minutes": 30
  },
  "dashboard_red_thresholds": {
    "bed_cleaning_minutes": 45,
    "discharge_stuck_minutes_per_step": 30,
    "emergency_wait_minutes": {
      "red": 0,
      "yellow": 15,
      "green": 60
    },
    "ot_delay_minutes": 30,
    "stat_delay_minutes": 45
  },
  "round_checklists": [
    {
      "area": "emergency",
      "items": [
        { "code": "ER_TRIAGE", "text": "Triage desk staffed and queue flowing without obstruction" },
        { "code": "ER_RESUS", "text": "Resuscitation bay crash cart checked, sealed, and defibrillator functional" },
        { "code": "ER_WAITING", "text": "No patients waiting > 60 minutes unexamined by medical officer" },
        { "code": "ER_MEDICINE", "text": "Emergency drug cabinet adequately stocked" }
      ]
    },
    {
      "area": "icu",
      "items": [
        { "code": "ICU_VENTILATORS", "text": "All operational ventilators calibrated and backup circuits in place" },
        { "code": "ICU_RATIO", "text": "1:1 or 1:2 nurse-to-patient ratio strictly maintained across all beds" },
        { "code": "ICU_O2_PRESSURE", "text": "ICU central medical gas pipeline alarm panel normal" },
        { "code": "ICU_ISOLATION", "text": "Negative pressure isolation rooms operational" }
      ]
    },
    {
      "area": "wards",
      "items": [
        { "code": "WARD_STAFFING", "text": "Ward nursing staffing matches published shift duty roster" },
        { "code": "WARD_MED_ADMIN", "text": "Scheduled medication administrations on time without delays" },
        { "code": "WARD_CALL_BELLS", "text": "Patient call-bell system fully operational" },
        { "code": "WARD_HYGIENE", "text": "Ward cleanliness and hand hygiene dispensers refilled" }
      ]
    },
    {
      "area": "ot",
      "items": [
        { "code": "OT_STERILE", "text": "OT sterile air pressure and HEPA filtration within limits" },
        { "code": "OT_CASES", "text": "Emergency and scheduled OT cases progressing without unrecorded delays" },
        { "code": "OT_GAS_CYLINDERS", "text": "Anesthesia machine backup nitrous and oxygen cylinders full" }
      ]
    },
    {
      "area": "generator_oxygen",
      "items": [
        { "code": "O2_MANIFOLD", "text": "Liquid Medical Oxygen (LMO) bulk storage tank level > 40%" },
        { "code": "O2_CYLINDER_MANIFOLD", "text": "Emergency manifold bank cylinders pressurized > 130 bar" },
        { "code": "DG_SET", "text": "Diesel Generator fuel tank full and auto-mains failure switch active" },
        { "code": "UPS_BATTERIES", "text": "Central UPS battery room temperature and charge normal" }
      ]
    },
    {
      "area": "security_fire",
      "items": [
        { "code": "FIRE_EXITS", "text": "All emergency fire escape stairways and doors clear and unbolted" },
        { "code": "FIRE_PANEL", "text": "Central fire alarm panel in normal state with zero uninvestigated faults" },
        { "code": "SECURITY_GUARDS", "text": "Security guards posted at all perimeter gates and ER entrance" },
        { "code": "CCTV_MONITOR", "text": "CCTV control room monitors functioning" }
      ]
    }
  ],
  "round_times": ["22:00", "02:00", "06:00"],
  "emergency_codes": [
    {
      "code": "code_blue",
      "name": "Medical Emergency (Adult/Pediatric Cardiac Arrest)",
      "colour": "blue",
      "contact_group_ids": ["grp_code_blue"],
      "sms_text": "EMERGENCY: CODE BLUE activated at {location}. Resuscitation team respond immediately."
    },
    {
      "code": "code_red",
      "name": "Fire & Smoke Hazard",
      "colour": "red",
      "contact_group_ids": ["grp_fire_team", "grp_management", "grp_security"],
      "sms_text": "HAZARD: CODE RED (Fire/Smoke) reported at {location}. Implement evacuation plan immediately."
    },
    {
      "code": "code_pink",
      "name": "Infant / Child Abduction",
      "colour": "pink",
      "contact_group_ids": ["grp_security", "grp_management"],
      "sms_text": "SECURITY: CODE PINK (Child Abduction) at {location}. Seal all exits and inspect all departing bags."
    },
    {
      "code": "code_black",
      "name": "Bomb Threat / Armed Hazard",
      "colour": "black",
      "contact_group_ids": ["grp_security", "grp_management"],
      "sms_text": "CRITICAL: CODE BLACK at {location}. Evacuate quiet zone, initiate cordon, alert law enforcement."
    },
    {
      "code": "code_grey",
      "name": "Workplace Violence / Combative Person",
      "colour": "grey",
      "contact_group_ids": ["grp_security"],
      "sms_text": "ALERT: CODE GREY at {location}. Immediate physical security reinforcement required."
    }
  ],
  "contact_groups": [
    {
      "id": "grp_code_blue",
      "name": "Code Blue Resuscitation Team",
      "user_ids": [
        "e0c36d2d-9345-6789-01cd-ef0123456789",
        "f1d47e3e-0456-7890-12de-f01234567890"
      ],
      "phone_numbers": ["+919876543210", "+919876543211"]
    },
    {
      "id": "grp_fire_team",
      "name": "Hospital Fire Response Team",
      "user_ids": [
        "a2b58f4f-1567-8901-23ef-012345678901"
      ],
      "phone_numbers": ["+919876543220"]
    },
    {
      "id": "grp_security",
      "name": "Hospital Security & Quick Response Force",
      "user_ids": [],
      "phone_numbers": ["+919876543230", "+919876543231"]
    },
    {
      "id": "grp_management",
      "name": "Executive Leadership & Fallback",
      "user_ids": [
        "c8a14b0b-7123-4567-89ab-cdef01234567",
        "d9b25c1c-8234-5678-90bc-def012345678"
      ],
      "phone_numbers": ["+919876543200"]
    }
  ],
  "diversion_reasons": [
    "emergency_full",
    "icu_full",
    "ct_down",
    "mri_down",
    "oxygen_shortage",
    "disaster_overload"
  ],
  "mass_casualty": {
    "hold_electives": true,
    "surge_bed_ids": [
      "b1c2d3e4-1111-2222-3333-444455556666",
      "c2d3e4f5-2222-3333-4444-555566667777"
    ],
    "alert_groups": [
      "grp_code_blue",
      "grp_management",
      "grp_security"
    ]
  },
  "morning_summary": {
    "recipients": [
      "c8a14b0b-7123-4567-89ab-cdef01234567",
      "d9b25c1c-8234-5678-90bc-def012345678"
    ],
    "time": "08:00"
  }
}
```

---

## 2. Configuration Field Definitions & Rules

### 2.1 Approval Limits (`limits`)
Defines the maximum monetary amount or authorization threshold for approval types that the Manager on Duty is permitted to decide:
- `discount`: Maximum patient bill discount allowed out-of-hours (e.g., ₹5,000). Above this amount, only forwarding to Admin is permitted.
- `refund`: Maximum immediate patient refund authorization (e.g., ₹10,000).
- `credit_discharge`: Maximum uncollected bill balance permitted for conditional patient discharge pending payer or corporate settlement (e.g., ₹50,000).
- `write_off`: Maximum compassion or indigent waiver/write-off authorized upon patient demise or financial hardship (e.g., ₹15,000).
- `emergency_purchase`: Maximum out-of-hours store/pharmacy procurement limit for lifesaving medication or surgical consumables (e.g., ₹25,000).
- `roster_override`: Numeric ceiling (default `0.00`) representing authorization to waive staffing rest/credential rules with mandatory audited reason.
- `cash_difference`: Maximum cash counter variance sign-off permitted during late counter reconciliation (e.g., ₹2,000).
- `bed_release`: Permission ceiling (`0.00`) governing the release of non-repair blocked beds.

### 2.2 Out-of-Hours Windows (`out_of_hours_windows`)
Restricts MOD approval decisioning to operational timeframes when daytime administrative departments are closed:
- `weekday_nights`: Defines the overnight shift window, typically `"20:00"` to `"08:00"`.
- `weekends`: When `true`, enables MOD decisioning 24 hours a day on Saturdays and Sundays.
- `holidays`: When `true`, enables MOD decisioning 24 hours a day on recognized hospital/public holidays.
- `allow_office_hours_if_admin_unavailable`: When `true`, permits MOD approvals during daytime office hours if the Hospital Admin is explicitly flagged as unavailable in `hospital_settings`.

### 2.3 Fallback Chain (`fallback_users`)
An ordered array of User UUIDs (typically the Medical Superintendent, Chief Medical Officer, and Hospital Administrator). When no rostered MOD is on duty, alerts, emergency escalations, and unacknowledged handover notifications automatically cascade to these recipients.

### 2.4 Acknowledgement & Fallback Timing (`acknowledgement_times`)
- `mod_escalation_renotify_minutes`: Cadence in minutes (default `5`) at which unacknowledged MOD-level escalations re-alert the on-duty MOD.
- `final_fallback_minutes`: Elapsed duration (default `15`) after which unacknowledged escalations bypass the MOD and trigger alerts to `fallback_users`.
- `handover_ack_minutes`: Timeout window (default `30`) post-shift for the incoming MOD to acknowledge the handover before an alert escalates to the Medical Superintendent.

### 2.5 Dashboard Red-Item Thresholds (`dashboard_red_thresholds`)
Configures threshold boundaries beyond which operational flow bottlenecks turn **RED** on the dashboard and trigger notifications:
- `bed_cleaning_minutes`: Maximum acceptable turnover duration for housekeeping bed terminal cleaning (default `45` min).
- `discharge_stuck_minutes_per_step`: Maximum time a patient can remain waiting at any single discharge step (e.g., billing, pharmacy returns, TPA approval) before escalating (default `30` min).
- `emergency_wait_minutes`: Triage-specific maximum unexamined waiting times:
  - `red` (Resuscitation): `0` min (immediate).
  - `yellow` (Urgent): `15` min.
  - `green` (Non-urgent): `60` min.
- `ot_delay_minutes`: Maximum unrecorded surgical case start delay (default `30` min).
- `stat_delay_minutes`: Maximum permissible turnaround time for STAT laboratory or radiology diagnostic orders (default `45` min).

### 2.6 Physical Rounds Checklist (`round_checklists`)
Array of inspection checklists grouped by physical area. For each area, standardized checkpoint items define what the MOD must inspect during mandatory physical walkthroughs. Identified defects automatically generate `round_issue` tasks assigned to departmental heads or charge nurses.

### 2.7 Emergency Codes (`emergency_codes`)
Hospital-wide emergency code activations. Each definition specifies:
- `code`: System identifier (`code_blue`, `code_red`, `code_pink`, `code_black`, `code_grey`).
- `name`: Official emergency title.
- `colour`: Visual representation color for UI banners.
- `contact_group_ids`: Contact groups to alert immediately via in-app push, SMS, and WhatsApp.
- `sms_text`: Broadcast notification template supporting `{location}` token interpolation.

### 2.8 Ambulance Diversion & Mass Casualty (`diversion_reasons`, `mass_casualty`)
- `diversion_reasons`: Standardized reasons permitting emergency ambulance diversion (capped at a maximum of 4 hours per episode).
- `mass_casualty`: Hospital surge disaster protocols:
  - `hold_electives`: When `true`, automatically issues a hold flag to reception on elective admissions.
  - `surge_bed_ids`: Pre-designated emergency surge beds (daycare, pre-op, endoscopy) automatically released for acute casualty triage.
  - `alert_groups`: Contact groups mobilized upon disaster declaration.

### 2.9 Morning Summary (`morning_summary`)
Automated daily reporting dispatched at `"08:00"` (Asia/Kolkata):
- `recipients`: User UUIDs receiving the executive morning PDF summary.
- `time`: Scheduled delivery time in 24-hour HH:mm format.
