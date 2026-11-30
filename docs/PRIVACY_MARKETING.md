# Marketing & Partnerships Portal: Privacy, Consent & Data Governance Architecture

## 1. Statutory & Regulatory Context

The Marketing & Partnerships Portal operates under strict statutory standards governing health information privacy, consumer communications consent, and ethical medical outreach:
1. **Clinical Data Shielding (Digital Personal Data Protection & Health Data Ethics):** Marketing personnel must never access sensitive personal health information (SPHI), including diagnostic classifications (ICD-10), doctor consultation notes, surgical procedures, nursing care charts, lab specimens/values, radiology imaging, or detailed pharmacy prescriptions.
2. **Consent-Based Telecommunications (TRAI Commercial Communications Regulations):** Promotional messages must never be transmitted without explicit opt-in consent. Commercial communications must honor quiet hours (21:00–08:00) and provide frictionless, instant opt-out mechanisms.
3. **Workplace Telemetry & Executive Privacy:** Continuous real-time location monitoring is restricted strictly to active, on-duty working hours with documented consent. Continuous fine-grained location tracking points must be deleted after a statutory retention window.
4. **National Medical Commission (NMC) Ethics Regulations:** Referral commissions to registered medical practitioners raise serious statutory compliance concerns regarding fee-splitting and commercial kickbacks. The portal provides read-only transparency and displays permanent statutory notices.

---

## 2. The 5 Pillars of Marketing Privacy

### Pillar 1: Field Duty Live Tracking Privacy
- **Voluntary & Written Consent:** Live location transmission is refused unless the executive confirms written tracking consent (`field_duty_sessions.consent`). The consent record captures the agreement text, template version, and timestamp.
- **On-Duty Temporal Gating:** Location breadcrumbs are ingested only during an open `on_duty` shift. Attempts to push coordinates outside an active duty session or after manual/auto check-out are rejected with `409 NOT_ON_DUTY` or `409 POINT_REJECTED`.
- **Statutory Retention Purge:** Continuous GPS coordinates stored in `location_points` are automatically hard-deleted after `hospital_settings.marketing.location_retention_days` (default 90 days). Detailed stop coordinates in `field_duty_sessions.summary` are cleared while preserving aggregated distance totals.
- **Audited Access Logging:** Every map rendering (`GET /tracking/live`) and route replay (`GET /tracking/routes`) generates an audit log record identifying the viewing user, the targeted field executive, and the timestamp.

### Pillar 2: Clinical Data Shielding & Serializer Whitelisting
- **Zero Direct Relations:** Marketing models maintain zero foreign keys or Prisma relations to clinical entities (`ClinicalNote`, `Diagnosis`, `MedicationOrder`, `Observation`, `LabResult`, `RadiologyReport`, `BillItem`).
- **Whitelisted Operational Milestones:** Referral outcomes and conversion tracking queries strictly whitelist safe non-clinical attributes:
  - Patient initials and masked UHID (e.g., `S. R. (UHID-****42)`).
  - Encounter date and visit type (`opd`, `emergency`, `ipd`, `daycare`).
  - Admitted flag (`true` / `false`).
  - Completed surgery flag (`true` / `false`) indicating clinical progression without procedure details.
  - Discharge date.
  - Bill totals and surgical procedure names remain masked unless explicitly enabled by Hospital Admin in `hospital_settings.marketing`.

### Pillar 3: Marketing Communications Consent Architecture
- **Dual-State Consent Tracking:** Every patient record maintains both:
  1. `patients.consents` JSON array: Append-only ledger of consent changes with timestamps and channel metadata.
  2. `patients.marketing_consent` boolean: High-performance indexed flag for rapid campaign filtering.
- **Independent Camp & Lead Consent:** Camp attendees and phone leads maintain individual communication consent flags (`consent.messages = true`). These records do not conflate with hospital patient consents until formal registration.
- **Immediate Opt-Out Processing:** Calling the public opt-out endpoint (`POST /public/hospital/:hospitalCode/opt-out/:token`) or receiving an inbound provider webhook with keyword `STOP` flips `patients.marketing_consent = false`, logs `marketing_opt_out_at`, and unchecks open lead/camp attendee message flags.
- **Send-Time Validation:** Campaign dispatchers perform a mandatory re-check of recipient consent immediately prior to sending batches. If a patient opted out between campaign scheduling and dispatch, their message is discarded.

### Pillar 4: Non-Clinical Audience Segmentation
- **Permitted Audience Filters:** Campaign query builders may filter solely on demographic and operational criteria:
  - Geographical attributes: City, town, village, or postal code.
  - Demographic attributes: Age group bracket, gender.
  - Administrative attributes: Payer category (`cash`, `corporate`), referral channel, last visit date range, or specific health camp attended.
- **Prohibited Audience Filters:** Querying by diagnosis code, symptom, lab investigation result, doctor specialty, or prescribed pharmaceutical is blocked at the schema validation layer.

### Pillar 5: Banking & Financial Data Protection
- **AES-256-GCM Encryption:** Partner bank account numbers, IFSC codes, UPI handles, and PAN numbers are encrypted using tenant-isolated keys prior to database persistence (`parties.payment_enc`).
- **Masked Interface:** The marketing API returns only the last 4 characters (`payment_last4`), e.g., `••••••••7890`. Full plaintext decryption is confined exclusively to the Accounts voucher settlement engine.
