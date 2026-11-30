# Referral Matching Architecture: Rules, Algorithms & Examples

## 1. Overview

The **Referral Matching Service** (`src/modules/hospital/core/referral-matching.core.ts`) serves as the central intelligence engine that connects patient intake and registrations to marketing channels (referral partners, health camps, marketing leads, and promotional campaigns).

---

## 2. Fundamental Rules of Referral Matching

### Rule 1: Reception Referral Immutability
- **Primary Invariant:** Referral data entered manually by a receptionist at the time of patient intake has absolute precedence.
- **Enforcement:** The automated referral matching service will **never** overwrite, replace, or alter an explicit referral entered by reception staff.

### Rule 2: Deterministic Partner Code Resolution
- **Trigger:** An encounter is registered where `referral.code` is provided.
- **Matching Logic:** Resolves the code against active `parties` of type `referral_partner` within the tenant.
- **Linkage:**
  - `referral.type` set to `'partner'`.
  - `referral.ref_id` set to `parties.id`.
  - `referral.name` set to `parties.name`.
  - `referral.matched_by` set to `'code'`.
  - `referral.matched_at` set to current timestamp.
  - Updates partner record: sets `last_referral_at = now()`.

### Rule 3: Health Camp Participant Slip Matching
- **Trigger:** A patient presents a health camp QR slip or code (format `CAMPCODE-PID`, e.g., `CMPKOTH-P001`) at registration.
- **Matching Logic:** Locates the health camp with matching `camp_code` and finds participant matching `pid`.
- **Linkage:**
  - Encounter: sets `referral.type = 'camp'`, `referral.camp_id = health_camps.id`, `referral.matched_by = 'code'`, `referral.matched_at = now()`.
  - Health Camp: inside `participants` array, updates the participant object:
    - `matched_patient_id` = `patient.id`.
    - `matched_at` = current timestamp.
    - If the encounter is an IPD admission, sets `admitted = true`.

### Rule 4: Marketing Lead Mobile Matching
- **Trigger:** A patient is registered at reception with no partner referral code.
- **Matching Logic:** Searches `leads` within the tenant where:
  - `mobile` matches `patient.mobile` or `patient.alt_mobile`.
  - `status` is in `('new', 'contacted', 'interested', 'appointment_requested', 'appointment_booked')`.
  - Lead was created or had follow-up within the configured match window (`hospital_settings.marketing.referral_match_window_days`, default 30 days).
- **Linkage:**
  - Lead: status transitions to `'visited'`, sets `matched_patient_id = patient.id`, `matched_encounter_id = encounter.id`.
  - Encounter: sets `referral.type = 'lead'`, `referral.lead_id = lead.id`, `referral.matched_by = 'mobile'`.

### Rule 5: Promotional Campaign Booking Attribution
- **Trigger:** A patient registers for an encounter within N days (default 7 days) following a marketing campaign broadcast.
- **Preconditions:**
  - The encounter has no other explicit referral (partner, camp, employee, or outside doctor).
  - The patient's mobile number exists within the campaign's frozen recipients list.
- **Linkage:**
  - Encounter: sets `referral.type = 'campaign'`, `referral.campaign_id = campaign.id`, `referral.matched_by = 'mobile'`.
  - Campaign: increments `results.bookings = results.bookings + 1`.

---

## 3. Discrepancy Resolution & Task Queuing

When an encounter requires referral correction that cannot be resolved automatically without overriding staff input:
- The system prevents direct mutation by marketing staff.
- A `referral_correction` task is created for the Receptionist queue containing:
  - Encounter ID and current referral status.
  - Requested target partner ID and code.
  - Audit trail rationale submitted by the marketing coordinator.
- Reception reviews the task, verifies patient physical records/slips, and approves or rejects the change.
