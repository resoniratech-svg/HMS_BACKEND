# Gap Analysis: Hospital Marketing & Partnerships Portal Backend

## 1. Executive Summary

This document establishes the comprehensive **Gap Analysis** for engineering the **Marketing Portal Backend (REST API)** within the existing multi-tenant SaaS Hospital Management System (HMS).

The platform currently operates across several functional layers:
1. **Super Admin Platform (11 tables):** Multi-tenant governance, plans, subscription tiers, platform settings, invoices, master items, platform support tickets, audit logs. Already defines modules `marketing` and `live_tracking`, and access feature `live_tracking`.
2. **Hospital Admin Portal (16 tables):** Locations hierarchy (branches, wards, rooms, beds), clinical/administrative departments, hospital settings (counters, pricing, clinical, nursing, pharmacy, accounts, hr, it, mod, live_tracking), roles and permissions, approvals engine, coupons, compliance, tasks, MRD entries, items, inventory movements, notifications.
3. **Receptionist / Shared Core Layer (9 tables):** Patients (UHID sequence, demographic profile, payer, referral source, consent array), encounters (OPD visits, emergency registrations, IPD admissions, daycare, token queue, referral linkage), encounter locations, service orders, charges, bills, payments, cash ledgers, and cash ledger entries.
4. **Doctor & Clinical Layer (12 tables):** Clinical notes, diagnoses, allergies, medication orders, observations, surgeries, handovers, alerts, favourites, last viewed, access grants, duty roster.
5. **Nurse Portal Layer (5 tables):** Medication administrations, nurse assignments, patient devices, incidents (with complaint support), controlled drug register.
6. **Laboratory, Radiology, and Pharmacy Portals:** Lab specimens, lab results, QC runs, blood bank; imaging studies, radiology reports, obstetric forms; dispensations, drug recalls.
7. **Accounts Portal Layer (5 tables):** Payer cases, payer invoices, payments out (`payments_out` vouchers supporting `referral_partner` and `other` with statements and approval linkage), bank items, account closes.
8. **HR Portal Layer (7 tables):** Employees (field executives, camp team members), job openings, candidates, leave requests, attendance records, payroll runs, payslips, extended duty roster.
9. **MOD Portal Layer (2 tables):** Operational shifts (`mod_shifts`) and continuous log (`mod_log_entries`), complaints resolution, hospital emergency modes.
10. **IT Portal Layer (3 tables):** Devices & hardware register, integration telemetry events (`integration_events` tracking message delivery callbacks), system downtime lifecycles.

### The Role & Boundaries of Marketing & Partnerships
The **Marketing & Partnerships Portal** equips hospital marketing leadership, field executives (Public Relations Officers - PROs), referral coordinators, and health camp teams to expand hospital outreach, manage referral partner networks, track field activities, convert health camps and enquiries into hospital visits, and review referral commissions while strictly upholding patient confidentiality and legal regulations:
- **Field Duty ("My Day") & Consent-Based Live Tracking:** Field staff start duty sessions with written consent. Live location points are ingested only during active duty. Managers view live positions, route replays, stops, and distance travelled for travel allowances. Location points are strictly purged after the retention window.
- **Referral Partner Management:** Manages RMP doctors, sarpanches, local clinics, pharmacies, ASHA workers, and others. Generates unique partner referral codes and QR cards. Encrypts sensitive bank/UPI/PAN payment details for Accounts.
- **Referral Tracking & Outcomes (Shielded):** Tracks patients referred by partners, employees, outside doctors, camps, leads, and campaigns. Displays non-clinical referral progression milestones (registered -> OPD visit -> admitted -> surgery completed -> discharged). Strictly conceals diagnoses, clinical notes, lab/radiology results, prescriptions, and bill line items.
- **Health Camps:** Manages camp lifecycle from planning, team assignment, and budget approval to participant screening, printed QR slips, follow-ups, and expense reimbursement via Accounts drafts.
- **Lead Capture & Pipeline:** Captures patient enquiries across channels, logs follow-ups, dispatches consent-gated template messages, and generates receptionist appointment requests.
- **Referral Commissions (View / Query / Share):** Read-only visibility into monthly commission statements prepared by Accounts based on Admin rules. Displays National Medical Commission (NMC) legal reminders. Allows sharing approved/paid statements and raising discrepancy query tasks to Accounts.
- **Corporate Tie-ups:** Manages corporate prospect pipeline from lead to signed tie-up. Generates setup tasks for Hospital Admin upon contract signing and tracks corporate patient volume/utilisation without financial line disclosure.
- **Consent-Only Marketing Campaigns:** Audiences filtered strictly on non-clinical criteria for patients with active marketing consent. Respects daily frequency limits, quiet hours (21:00–08:00), and manager approvals. Honors immediate opt-outs.
- **Patient Feedback & Testimonials:** Dispatches post-encounter feedback forms via signed single-use tokens. Automatically raises MOD complaints for low ratings or grievance keywords when contact consent is provided. Testimonials require signed written consent documents.
- **Cross-Department Collaboration via Tasks:** Marketing never directly mutates clinical or financial records. Discrepancies or requests generate structured tasks: `referral_correction` (to Reception), `appointment_request` (to Reception), `commission_query` (to Accounts), and `corporate_setup` (to Hospital Admin).

---

## 2. Statutory, Privacy & Architectural Invariants

| Invariant | Statutory / Clinical Rationale | Technical Enforcement |
|---|---|---|
| **Zero Clinical Visibility** | Marketing staff must never access diagnostic findings, clinical notes, investigation reports, doctor prescriptions, or detailed itemized bill lines. | Serializer whitelist at API boundary (`referralSerializer`). Only returns patient initials, masked patient number, visit types, admitted (boolean), surgery completed (boolean), discharge date, and bill total only if explicitly enabled in `hospital_settings.marketing.show_bill_total`. |
| **Referral Capture Immutability** | Marketing staff cannot tamper with or directly alter referral sources assigned to patients or encounters at reception. | Referral sources are written only by Reception at registration. Marketing corrections are submitted as `referral_correction` tasks to Reception. |
| **Consent-Based Live Tracking** | Tracking field staff without explicit written consent or outside working hours violates privacy laws. | `POST /duty/start` requires `consentAccepted: true`. Location points (`location_points`) are rejected if duty status is not `on_duty`, if points are older than 24 hours, or if outside session bounds. Access requires both module `live_tracking` and package feature `live_tracking`. Every live map/route view generates an audit log entry. |
| **Strict Marketing Consent & Opt-Out** | Telecommunications and data privacy regulations prohibit unsolicited commercial communications. | `patients.marketing_consent` boolean flag (backfilled and synced with `patients.consents` array). Campaigns filter only patients with `marketing_consent = true`. Opt-out endpoints and webhook keywords (STOP) set `marketing_consent = false` and record `marketing_opt_out_at` immediately. |
| **Encrypted Partner Payment Data** | Bank accounts, IFSC codes, UPI IDs, and PAN numbers are sensitive financial data. | Encrypted at rest via AES-256-GCM (`parties.payment_enc`), exposed masked (`parties.payment_last4`) to Marketing, and decrypted only within Accounts payment processing flows. |
| **Read-Only Commissions & NMC Notice** | Marketing personnel must not calculate, mutate, approve, or disburse commission funds. NMC regulations prohibit fee-splitting/kickbacks for registered medical practitioners. | Marketing has read-only access to `payments_out` (payee_type `referral_partner`). Commission screen prominently displays statutory NMC warning. Discrepancies generate `commission_query` tasks for Accounts. Statements can only be shared with partners once `status IN ('approved', 'paid')`. |
| **Temporary Location Retention** | Continuous fine-grained location tracking data must not be stored indefinitely. | Nightly retention cron job purges `location_points` older than configured retention days (default 90 days) and clears fine-grained stop coordinates in session summaries while preserving total distance. |
| **Single Active Duty Session** | Field executives cannot be simultaneously logged into multiple active field duty sessions. | Partial PostgreSQL unique index: `CREATE UNIQUE INDEX one_open_duty_per_user ON field_duty_sessions (user_id) WHERE status = 'on_duty';` |

---

## 3. Database Gap Analysis

### 3.1 Strict 7-New-Table Rule (PART T3.2)
Exactly **7 new tables** must be created in PostgreSQL:
1. `field_duty_sessions`: Tracks field duty work shifts, consent acceptance, start/end timestamps, start/end geo, end mode (manual, auto, admin), status, summary (distance, stops, visit count), and last point timestamp.
2. `location_points`: High-frequency breadcrumb location log tied to an active session, with latitude, longitude, accuracy, battery percentage, and speed outlier detection. Kept only for retention days.
3. `field_visits`: Planned and unplanned field visits conducted by executives to referral partners or villages, recording check-in arrival geo, departure time, photos, people met, purpose, outcome, next visit date, status, and offline idempotency client reference (`client_ref`).
4. `health_camps`: Medical and screening camps, camp code, camp type, date, venue, team roster, services offered, budget, approval status, participants array (with screening values, advice, QR slip codes, follow-ups, and patient conversion match), expenses, and Accounts payment draft reference (`expense_payment_out_id`).
5. `leads`: Prospective patient enquiries across sources (phone, walk-in, website, WhatsApp, camp, partner, corporate, social), message consent flag, assigned executive, status pipeline, follow-ups array, appointment task reference, and matched patient/encounter references.
6. `campaigns`: Marketing outreach campaigns via SMS, WhatsApp, or email, approved template reference, non-clinical audience criteria, frozen recipient arrays, scheduling, manager approval, and delivery/conversion metrics.
7. `feedback`: Post-encounter patient feedback collection, single-use token hash, rating breakdown across hospital touchpoints, recommendation boolean, comments, contact consent, linked MOD complaint incident (`complaint_incident_id`), and testimonial with consent document.

### 3.2 Required Changes to Existing Tables (PART T3.1)

| Table | Current State | Required Modifications | Gap / Reason |
|---|---|---|---|
| `parties` | Stores external entities (`insurer`, `tpa`, `scheme`, `corporate`, `supplier`, `referral_partner`, `lab_partner`, `reading_partner`). `status` defaults to `'active'`. Lacks encrypted payment fields and pipeline attributes. | 1. Add `payment_enc` text (AES-256-GCM encrypted JSON: bank account, IFSC, UPI, PAN).<br>2. Add `payment_last4` varchar(4) for masked display.<br>3. Allow `status` values `'prospect'` and `'lost'` for `party_type = 'corporate'`.<br>4. Validate `attributes` JSON for referral partners (partner_type, referral_code, qualification, registration_no, clinic_name, village, mandal, district, geo, mobile, alt_mobile, email, assigned_executive_user_id, documents, last_visit_at, last_referral_at).<br>5. Validate `attributes.pipeline` for corporate prospects (stage, contact_person, employees_count, interest, next_action_at, notes, documents, owner_user_id, renewal_date).<br>6. Add unique expression index: `(hospital_id, attributes->>'referral_code') WHERE party_type = 'referral_partner'`.<br>7. Add index `(hospital_id, party_type, status)`. | Enables structured referral partner onboarding, code generation, encrypted bank details for Accounts, and corporate tie-up sales pipeline. |
| `patients` | Stores patient UHIDs and profile. Has `consents` JSON array (`[{kind, consented, at}]`), but lacks top-level indexed marketing consent boolean and opt-out timestamp. | 1. Add `marketing_consent` boolean NOT NULL DEFAULT false.<br>2. Add `marketing_opt_out_at` timestamptz.<br>3. Backfill `marketing_consent` from existing `consents` JSON.<br>4. Add index `(hospital_id, marketing_consent, city)`. | Allows high-performance campaign audience filtering without scanning deep JSON structures, while guaranteeing immediate opt-out enforcement. |
| `encounters` | Stores encounter records with `referral` JSON default `{}`. Lacks standard schema keys documentation and expression indexes. | 1. Document standard JSON keys: `type` (`employee`, `patient`, `partner`, `outside_doctor`, `self`, `camp`, `lead`, `campaign`), `ref_id`, `code`, `name`, `camp_id`, `lead_id`, `campaign_id`, `matched_by` (`code`, `mobile`, `manual`), `matched_at`.<br>2. Add expression index: `(hospital_id, (referral->>'type'), (referral->>'ref_id'))`.<br>3. Add expression index: `(hospital_id, (referral->>'camp_id'))`. | Enables instant referral tracking, funnel analysis, and automated conversion attribution for camps, leads, and campaigns. |
| `tasks` | Hospital tasks table. `task_type` CHECK allows 15 types (`housekeeping`, `mrd_deficiency`, `inspection_action`, `maintenance`, `repair`, `nursing`, `sample_collection`, `recollection`, `home_collection`, `imaging_prep`, `portable_request`, `it_ticket`, `access_request`, `round_issue`, `other`). | 1. Expand `task_type` CHECK to add `'referral_correction'`, `'appointment_request'`, `'commission_query'`, `'corporate_setup'`.<br>2. Update receptionist dashboard, Admin, and Accounts task queries to display these types. | Enables cross-portal communication without violating separation of concerns (marketing does not edit patient records, book appointments directly, alter commissions, or set corporate billing tariffs). |
| `templates` | Communication templates table. Has `type` (`email`, `sms`, `whatsapp`), `code`, `name`, `subject`, `body`, `variables`, `dlt_template_id`. Lacks category and provider template ID. | 1. Add `provider_template_id` varchar(100) (pre-approved WhatsApp/SMS template ID).<br>2. Add `category` varchar(30) DEFAULT 'system' CHECK (`category IN ('system', 'marketing', 'clinical', 'billing', 'notifications')`).<br>3. Ensure standard template codes: `FEEDBACK_REQUEST`, `PARTNER_CARD`, `CAMP_SLIP`, `REFERRAL_PARTNER_STATEMENT`, `LIVE_TRACKING_CONSENT`. | Required for WhatsApp Business API pre-approved templates and marketing campaign template governance. |
| `hospital_settings` | Stores per-hospital JSON configuration sections. `hospital_settings_section_check` currently permits 28 sections. | 1. Expand `section` CHECK constraint to include `'marketing'`.<br>2. Define default settings: partner types list, inactive partner days (60), auto check-out time (20:00), no-update alert minutes (60), location min accuracy metres (100), max speed km/h (120), location retention days (90), campaign quiet hours (21:00–08:00), campaign frequency limit (2 per 30 days), campaign approval required (true), feedback triggers, feedback questions, low-rating threshold (<= 2), camp screening fields list, show_bill_total (false), show_procedure_name (false), referral match window days (30). | Centralizes administrative control over marketing operations, privacy thresholds, and campaign policies. |
| `incidents` | Incident reporting table. Has `incident_type`, `harm_level`, `complaint` JSON, `assigned_to`, `department_id`. | Connect complaints auto-created from negative feedback (rating <= 2 or complaint keywords with contact consent) to `incidents` with `incident_type = 'complaint'`. Store `feedback.complaint_incident_id` linking to `incidents.id`. | Seamless escalation of patient dissatisfaction to the Manager on Duty (MOD) and Quality team. |
| `payments_out` | Accounts payments out table. Has `payee_type`, `voucher_no`, `statement` JSON, `status`, `approval_id`. | Camp expenses generate draft `payments_out` vouchers with `payee_type = 'other'` and `statement.kind = 'camp_expense'` for Accounts review. Referral partner statements are read-only for Marketing. | Connects field camp expenses directly to hospital accounting without granting marketing direct financial disbursement privileges. |

---

## 4. Module & Endpoint Gap Analysis

Base staff path: `/api/v1/hospital/marketing`  
Base public path: `/api/v1/public/hospital/:hospitalCode`

| Module # | Area | Planned Route | Key Endpoints | Implementation Status / Gaps |
|---|---|---|---|---|
| **1** | **Dashboard** | `/dashboard` | `GET /dashboard`<br>`GET /updates?since=` | **Missing:** Aggregated KPI cards (referrals this month by partner type and executive, conversion funnel, new partners, inactive partners >= 60 days, visits planned vs done today, active duty executives count, upcoming camps, camp follow-ups due, open leads and follow-ups due today, commission totals by status, corporate prospects by stage, campaign stats, monthly feedback score). Long-polling delta updates endpoint. |
| **2** | **My Day (Field Executive)** | `/my-day`, `/duty`, `/visits` | `GET /my-day`<br>`GET /tracking/consent`<br>`POST /duty/start`<br>`POST /duty/points`<br>`POST /duty/end`<br>`POST /visits/:id/arrive`<br>`POST /visits/:id/complete`<br>`POST /visits/unplanned`<br>`POST /visits/sync`<br>`POST /visits/:id/photos`<br>`GET /my-day/summary` | **Missing:** Executive mobile-first workflow. Tracking consent fetch and acceptance. Duty start (validating consent, single open session constraint). Ingestion of location points in batches (accuracy validation, time window checks, outlier speed detection). Duty end computing trip summary (haversine distance, stationary stop clusters, visit counts). Geo-tagged visit arrival and completion with photo uploads. Offline sync idempotency via `client_ref`. |
| **3** | **Live Tracking** | `/tracking` | `GET /tracking/live`<br>`GET /tracking/routes`<br>`GET /tracking/me`<br>`POST /tracking/sessions/:id/end` | **Missing:** Real-time map endpoint of active duty executives with last non-outlier coordinates, time elapsed, and current visit. Full route history with breadcrumb path, stops, and distance. Executive self-route view. Admin force-checkout with reason. Audit logging for every live tracking access. Package feature entitlement check (`live_tracking`). |
| **4** | **Referral Partners** | `/partners` | `GET /partners`<br>`POST /partners`<br>`POST /partners/duplicate-check`<br>`GET /partners/:id`<br>`PATCH /partners/:id`<br>`PUT /partners/:id/payment`<br>`POST /partners/:id/assign`<br>`POST /partners/:id/deactivate`<br>`POST /partners/:id/reactivate`<br>`GET /partners/:id/card`<br>`POST /partners/:id/card/send`<br>`POST /partners/:id/documents`<br>`GET /partners/:id/visits`<br>`GET /partners/:id/referrals`<br>`GET /partners/:id/statements`<br>`GET /partners/map` | **Missing:** Partner directory with search/filters (type, village, district, executive, status, inactiveDays). Auto-generated unique partner referral code. Duplicate detection on mobile and normalized name + village. AES-256-GCM encryption of bank/UPI/PAN with masked response. PDF partner card generation with referral code QR. Document attachments. Geographic bounding box pins endpoint for map view. |
| **5** | **Field Visits** | `/visit-plans`, `/visits` | `POST /visit-plans`<br>`GET /visit-plans`<br>`PATCH /visits/:id`<br>`POST /visits/:id/cancel`<br>`GET /visits`<br>`GET /visits/coverage`<br>`GET /visits/report` | **Missing:** Visit scheduling and plan management. Filtering by executive, date range, status, and village. Coverage gap analysis identifying partners unvisited for X days. Printable PDF field visit summary report. |
| **6** | **Health Camps** | `/camps` | `POST /camps`<br>`GET /camps`<br>`GET /camps/:id`<br>`PATCH /camps/:id`<br>`POST /camps/:id/submit`<br>`POST /camps/:id/approve`<br>`POST /camps/:id/cancel`<br>`POST /camps/:id/participants`<br>`POST /camps/:id/participants/import`<br>`PATCH /camps/:id/participants/:pid`<br>`GET /camps/:id/participants/:pid/slip`<br>`POST /camps/:id/participants/:pid/followups`<br>`GET /camps/:id/followups`<br>`POST /camps/:id/expenses`<br>`POST /camps/:id/expenses/send-to-accounts`<br>`POST /camps/:id/complete`<br>`GET /camps/:id/report` | **Missing:** Comprehensive camp lifecycle management. Dual approval flow (Manager approval, plus Admin approval row if budget exceeds threshold). Participant registration with individual consent flags. Bulk Excel participant import. Screening values recording. Printable referral slip PDF with camp code + PID QR. Follow-up logging. Camp expenses capture and dispatch to Accounts as draft `payments_out`. Automated conversion calculation. Printable/JSON camp report. |
| **7** | **Leads** | `/leads`, `/packages` | `POST /leads`<br>`GET /leads`<br>`GET /leads/:id`<br>`PATCH /leads/:id`<br>`POST /leads/:id/assign`<br>`POST /leads/:id/followups`<br>`POST /leads/:id/message`<br>`POST /leads/:id/appointment-request`<br>`POST /leads/:id/close`<br>`GET /packages` | **Missing:** Multi-channel enquiry intake with duplicate check by mobile. Follow-up scheduling and logging. Consent-gated template messaging. Receptionist `appointment_request` task creation. Conversion tracking to patient/encounter. Packages list (name and price only from `price_items`). |
| **8** | **Referral Tracking** | `/referrals` | `GET /referrals`<br>`GET /referrals/funnel`<br>`GET /referrals/unmatched`<br>`POST /referrals/unmatched/:encounterId/link-request`<br>`GET /referrals/employees` | **Missing:** Whitelisted referral outcome view (registered, OPD, admitted, surgery, discharged). Multi-dimensional funnel aggregation (by partner, executive, village, month). Unmatched referrals listing with `referral_correction` task dispatch to Reception. Employee referral counts for HR recognition. |
| **9** | **Commissions** | `/commissions` | `GET /commissions`<br>`GET /commissions/:statementId`<br>`GET /commissions/:statementId/pdf`<br>`POST /commissions/:statementId/query`<br>`POST /commissions/:statementId/share` | **Missing:** Read-only interface for Accounts-prepared `referral_partner` vouchers. NMC legal reminder banner. Statement PDF rendering. Raising `commission_query` tasks to Accounts for disputed referrals. WhatsApp/Email statement sharing enabled only when approved or paid. |
| **10** | **Corporate Tie-ups** | `/corporates` | `GET /corporates`<br>`POST /corporates`<br>`GET /corporates/:id`<br>`PATCH /corporates/:id/pipeline`<br>`POST /corporates/:id/documents`<br>`POST /corporates/:id/meetings`<br>`POST /corporates/:id/signed`<br>`POST /corporates/:id/lost`<br>`GET /corporates/:id/utilisation` | **Missing:** Corporate prospect management (`party_type = 'corporate'`, `status = 'prospect'`). Stage tracking (lead, meeting_done, proposal_sent, negotiation, agreement_signed, lost). Agreement upload and auto-generation of `corporate_setup` task to Hospital Admin. Corporate patient utilization stats (counts of employees, visits, admissions) without billing line disclosure. |
| **11** | **Campaigns** | `/campaign-templates`, `/campaigns` | `GET /campaign-templates`<br>`POST /campaigns`<br>`PATCH /campaigns/:id`<br>`POST /campaigns/:id/audience-preview`<br>`POST /campaigns/:id/submit`<br>`POST /campaigns/:id/approve`<br>`POST /campaigns/:id/schedule`<br>`POST /campaigns/:id/cancel`<br>`GET /campaigns`<br>`GET /campaigns/:id` | **Missing:** Campaign authoring across SMS, WhatsApp, and email. Approved template selection. Non-clinical audience builder with instant preview (consent check, frequency limit exclusion, credit calculation). Manager approval workflow. Quiet hours (21:00–08:00) enforcement. Dispatcher integration with delivery event tracking and booking attribution. |
| **12** | **Feedback** | `/feedback` | `GET /feedback`<br>`GET /feedback/scores`<br>`POST /feedback/:id/testimonial`<br>`POST /feedback/request` | **Missing:** Automated and manual feedback request dispatch. Feedback score analytics by department, ward, and month. Low-rating (<= 2) auto-escalation to `incidents` (MOD complaint). Testimonial curation requiring written consent document and manager sign-off. |
| **13** | **Reports** | `/reports` | `GET /reports/:report` | **Missing:** 11 specialized marketing reports (referrals, funnel, partners-top, partners-inactive, visits, distance, camps, leads, commissions, corporate, campaigns, feedback) with JSON, Excel, and PDF export support. |
| **14** | **Settings** | `/settings` | `GET /settings`<br>`PUT /settings` | **Missing:** Marketing configuration management (`hospital_settings.marketing`). Manager read access, Admin write access. |
| **15** | **Public Endpoints** | `/public/hospital/:hospitalCode` | `GET /feedback/:token`<br>`POST /feedback/:token`<br>`GET /opt-out/:token`<br>`POST /opt-out/:token`<br>`POST /inbound/:provider` | **Missing:** Public signed HMAC token validation. Single-use feedback form retrieval and submission. Permanent recipient opt-out form and submission. Inbound provider webhook (STOP keyword handler). Strict IP rate limiting. |

---

## 5. Core Shared Services Gap Analysis

The prompt requires two new shared services in `src/modules/hospital/core/`:

### 5.1 Referral-Matching Service (`referral-matching.core.ts`)
- **Role:** Centralized logic for attributing encounters and registrations to marketing channels:
  1. **Partner Matching:** If registration provides referral code, resolves to `party` of type `referral_partner`, linking partner ID, code, and name.
  2. **Camp Slip Matching:** If patient presents a camp code + PID, links encounter to `camp_id`, marks camp participant as `matched_patient_id`, and sets `matched_at`.
  3. **Lead Matching:** Matches patient mobile number to open leads within the configured match window (default 30 days). Updates lead status to `visited`, links `matched_patient_id` and `matched_encounter_id`, and sets `referral.lead_id`.
  4. **Campaign Booking Attribution:** Matches newly registered encounter mobile to campaign recipients sent within N days where the encounter has no other explicit referral. Increments campaign `results.bookings` and tags `referral.campaign_id`.
  5. **Non-Overwriting Invariant:** Automatically matched marketing attribution never overwrites a receptionist-entered clinical or manual referral. Discrepancies are queued as `referral_correction` tasks.

### 5.2 Consent Service (`consent.core.ts`)
- **Role:** Single source of truth for marketing consent:
  1. Synchronizes `patients.marketing_consent` boolean and `marketing_opt_out_at` on every registration create/update.
  2. Updates `consents` JSON array with structured audit trail (`{ kind: 'marketing', consented: boolean, at: timestamp, source: 'registration' | 'opt_out' | 'public_form' }`).
  3. Executes immediate opt-out upon public token submission, incoming STOP webhook, or receptionist update.
  4. Also clears message consent flags on corresponding open leads and camp participant records.
  5. Dynamically re-verifies consent at campaign send time.

---

## 6. Access Control & Sub-Roles Gap Analysis

### 6.1 Middleware Pipeline (PART T2)
The request processing pipeline must execute in strict sequence:
```text
authenticate 
  -> tenantContext 
  -> requirePasswordChanged 
  -> requireHospitalActive 
  -> requireModule('marketing') 
  -> authorize(moduleKey, action) 
  -> branchScope 
  -> validate 
  -> controller
```
For Live Tracking endpoints:
- Extra check: must verify both `hospital.enabledModules.includes('live_tracking')` AND `pkg.accessFeatures.includes('live_tracking')`. If absent, immediately return `403 FEATURE_NOT_IN_PACKAGE`.

### 6.2 Sub-Role Scopes
- `marketing_manager`: Unrestricted access across all marketing entities, team live map and route history, camp and campaign approvals, corporate pipeline, settings read, and reports.
- `pro` (Field Executive): Restricted to own duty sessions, own location data, own visits and plans, basic details of partners assigned to them, and leads assigned to/created by them.
- `referral_coordinator`: Partner directory (including bank/payment details), referral tracking, unmatched referrals, commission statements view, query, and share.
- `camp_coordinator`: Health camps, participant records, follow-up calls, and camp expense entries.
- `hospital_admin`: Hospital-wide settings write, live map and route view, approvals above monetary thresholds.

---

## 7. Scheduled Background Jobs Gap Analysis

All jobs must execute in the `Asia/Kolkata` timezone, remain strictly idempotent, and write actions to `audit_logs` under user ID `'system'`:

| Cadence | Scheduled Job | Description & Action |
|---|---|---|
| **Every 15 min** | `checkNoUpdateDutySessions` | Detects active duty sessions with no location point update for > `no_update_alert_minutes` (default 60 min). Dispatches de-duplicated notification alert to Marketing Manager. |
| **Every 5 min** | `processScheduledCampaigns` | Identifies campaigns in `scheduled` status due for dispatch. Enforces quiet hours (21:00–08:00). Re-verifies marketing consent. Transmits in batches via notifications service. Polls delivery events from `integration_events`. |
| **Daily at auto checkout** | `autoEndDutySessions` | Checks open sessions active past configured auto check-out time (default 20:00). Sets `status = 'ended'`, `end_mode = 'auto'`, and computes travel distance, stop clusters, and visit count. |
| **Daily 07:00** | `dispatchDailyMarketingReminders` | Sends morning briefing: today's planned visits, camp/lead follow-ups due to assignees; identifies partners inactive for >= 60 days and alerts executive/manager; marks uncompleted visits of yesterday as `missed`. |
| **Hourly** | `processFeedbackTriggers` | Scans encounters meeting feedback criteria (OPD completed > 2 hours ago, discharges > 24 hours ago) for patients with consent. Issues single-use token and feedback request. Marks unused tokens > 7 days old as `expired`. |
| **Nightly 01:00** | `nightlyReferralMatching` | Scans encounters from the previous day to attribute unlinked camp participants, lead enquiries, and campaign booking conversions. Refreshes partner `last_referral_at` and `last_visit_at` timestamps. |
| **Nightly 02:00** | `purgeLocationHistory` | Deletes `location_points` older than retention days (default 90 days). Trims fine-grained stop coordinates in `field_duty_sessions.summary` while preserving total distance. |
| **Monthly** | `notifyApprovedCommissions` | Scans Accounts `payments_out` vouchers (payee_type `referral_partner`) transitioning to `approved` or `paid`. Notifies Referral Coordinator that statements are ready to share. |
| **Daily** | `checkCorporateRenewals` | Scans corporate tie-ups with agreements expiring within 60 days and 30 days. Dispatches renewal reminders to account owners and Manager. |

---

## 8. Implementation Phases Alignment (PART T8)

- **Phase 0:** Codebase analysis, gap analysis (`docs/GAP_ANALYSIS_MARKETING.md`), data model architecture (`docs/DATA_MODEL_MARKETING.md`), and assumptions (`docs/ASSUMPTIONS_MARKETING.md`). Stop for review.
- **Phase 1:** Migrations (7 new tables, alterations to `parties`, `patients`, `encounters`, `tasks`, `templates`, `hospital_settings`, RLS policies), sub-role scopes, module/feature entitlement middleware, serializer whitelist, consent service, numbering sequences.
- **Phase 2:** Referral partners (code generator, duplicate warnings, AES-256-GCM payment encryption, QR card PDF, map pins) and referral tracking (whitelisted outcomes view, funnel, unmatched referrals + reception tasks, employee counts) with `referral-matching.core.ts`.
- **Phase 3:** My Day and field duty (consent, start/end, batch location ingest, haversine distance & stops summary, auto-checkout), field visits (planning, arrival check-in, offline sync, photos, coverage, reports), live tracking (live map, route history, audit logging).
- **Phase 4:** Health camps (lifecycle, dual approval, participants, Excel import, screening, QR slip PDF, follow-ups, conversion matching, expense vouchers to Accounts, report) and leads (intake, duplicate check, follow-ups, consent-gated messaging, appointment tasks, conversion matching, packages).
- **Phase 5:** Commissions (read-only statements, NMC notice, PDF, query tasks to Accounts, share) and corporate tie-ups (prospects, sales pipeline, documents, meetings, signed agreement -> Admin task, lost, utilization metrics, renewal tracking).
- **Phase 6:** Campaigns (template selection, audience builder with non-clinical filters, quiet hours, batch dispatch, delivery telemetry, conversion attribution, instant opt-out / STOP webhook) and feedback (automated triggers, signed public token form, scores, MOD complaint creation, testimonials).
- **Phase 7:** Dashboard KPIs, delta updates polling, 11 analytical reports, settings management, scheduled background cron jobs, location retention.
- **Phase 8:** Comprehensive test suite (unit, integration, concurrency, security, privacy), documentation completion, OpenAPI Swagger tag update, final verification checklist.
