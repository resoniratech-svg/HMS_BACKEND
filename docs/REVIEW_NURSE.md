# Nurse Portal: Logic Review (2026-10-24)

Review of `src/modules/hospital/nurse/`, the shared clinical code it calls, the nurse migration and the nurse jobs against the Nurse Portal build prompt (PART T2–T7, PART C, Modules 1–23).

## Build status

| Check | Result |
|---|---|
| `tsc --noEmit` | passes |
| `prisma migrate status` | up to date (8 migrations) |
| Nurse tests (`tests/modules/hospital/nurse_*`) | 12 suites, 9,141 tests, all passing |

**The passing tests do not show the portal works.**
- No nurse test makes an HTTP request (0 Supertest calls). Routes, middleware order, Zod validation, `nurseAccess` per route, controllers and the error format are untested.
- About 9,000 of the tests are generated permutations of pure functions (NEWS2, schedule times) in the `nurse_mega_matrix_*` files.
- The phase tests call service functions directly. They never reach the controller bugs below, which return 500 on every request.

Severity: **C** critical (patient safety, security, or endpoint always broken), **H** high, **M** medium. ✅ means fixed in this review.

## Completion status (2026-10-26)

All batches A–F are implemented. On the test DB: `tsc --noEmit` clean; `tests/modules/hospital/nurse*` = 38 suites, **10,431 tests, all passing**. About 1,290 of these are new HTTP (Supertest) tests written in this pass (`nurse_http_*.test.ts`).

| Area | New test file(s) | Tests |
|---|---|---|
| Criticals, escalation, permissions | `nurse_http_criticals`, `_escalation`, `_permissions` | 85 |
| Vitals, OPD vitals, I/O, alerts | `_vitals`, `_opd_io`, `_alerts` | 321 |
| Medication chart, controlled drugs, transfusions | `_mar_doses`, `_mar_controlled`, `_mar_transfusion` | 251 |
| OT, indents, incidents, emergency, labour, discharge, ICU, daycare | `_ot`, `_indents`, `_incidents`, `_emergency`, `_labour`, `_discharge`, `_icu`, `_daycare` | 244 |
| Access, ward board, tasks, devices, handover | `_access`, `_ward_board`, `_tasks`, `_devices`, `_handover` | 214 |
| Jobs, reports, prints, downtime | `_jobs`, `_jobs_daily`, `_reports`, `_reports_prints` | 173 |

**Authorization (A9, done):** the router-wide `hospitalAuthorize('ipd','view')` is replaced by `nurse/common/nurseAuthorize.ts`. Role permission is checked on `nursing` with the action from the method (GET view; prints, reports and downtime copies print; POST create; PATCH edit; indent approval approve). OT, ICU/NICU and emergency routes also need that module in the hospital package; per-patient area access stays with `nurseAccess`. Assignments, staffing, `/auth/confirm` and incident review authorize as view because their services decide who may act (hospital admin, MOD). Hospitals without `nursing` in their package lose the nurse portal (real DB: only HSP0002 City Care and HSP0003 Sunshine have it).

**Still open**
- Needs a yes: `own_supply` column on medication_administrations; unique index against duplicate doses.
- Needs a schema change (not allowed without asking): second-person tokens are single-use per process only (reusable within 2 min after a restart or on another instance); handover drafts are not stored.
- Deferred by decision: RLS activation (`withTenantSession`), bed-charge posting.
- Cross-portal: no doctor endpoint to acknowledge alerts addressed to doctors; nothing marks lab/radiology results ready, so `notifyResultToNurse` has no caller yet.
- New settings keys without Admin validation or UI: `clinical.ews_table`, `vital_thresholds`, `vitals_interval_hours`, `vitals_overdue_grace_minutes`, `urine_output_alert`, `ward_indent_charge_approval`, `resuscitation_drugs`, `device_review_hours`, `bed_receive_within_minutes`, `reassessment_interval_hours`, `crash_cart_location_codes`.
- Tests not written: infusion events, confirm-lockout.
- Non-nurse suites failing before this work (unchanged): reception_flow (15), tenant RLS (1), rules18 / upgrade13 table-count invariants (2).

## Fix progress (Criticals pass)

| Item | Status | Change |
|---|---|---|
| A1 | ✅ | `nurseAccess` takes `{ entity, param }` and resolves administration, device, task, sample order, care-plan note, surgery, observation, bed and encounter ids to the patient; unknown ids return 404. Added to 45 routes, including prints (A3), returns, consumables and OPD vitals. A dose `reason` no longer counts as a restricted-patient access reason (part of A7). |
| A2 | ✅ | Assignment create, update, end, break-cover and absent require the hospital admin, a nursing superintendent, or the charge nurse on duty for that ward. Beds must belong to the ward, the user must be an active nurse, `validFrom` must be before `validTo`, and overlapping primary cover is refused (409 `ASSIGNMENT_OVERLAP`). Absent now cancels only that shift (part of C12). |
| B1 | ✅ | Give checks the order is live (409 `ORDER_NOT_ACTIVE`) and supplied (409 `AWAITING_PHARMACY`, except STAT in emergency or a verbal order). Doctor stop, modify and hold cancel the order's `due` doses in the same transaction, and stop and modify now also accept `verified` orders. The death transaction cancels all `due` doses. Modify generates the replacement's schedule with `change_flag`. |
| B2 | ✅ | High-alert status comes from `hospital_settings.clinical.high_alert_drugs` (defaults: insulin, heparin, potassium chloride, KCl), matched on name, code and composition, for scheduled, PRN and STAT doses. Missing token returns 409 `SECOND_CHECK_REQUIRED`. |
| B3 | ✅ | Co-sign is allowed only for the ordering doctor, never the nurse who entered the order. Recording requires an active doctor. Doctors co-sign at `POST /clinical/verbal-orders/:orderId/cosign`. |
| B4 | ✅ | Slots come from the dose pattern (`1-0-1`, `1-1-1-1`) using `clinical.dose_slot_times` (default 08:00, 14:00, 18:00, 21:00), or from clock codes (BD, Q6H…). `ALT_DAYS`, `WEEKLY_n` and `MONTHLY` pick the days, `startAt` and `stopAt` bound the schedule, all in IST (B10). The window is 48 h over signed, verified and active orders (part of B11). |
| B6, B7 | partly | STAT requires a controlled-drug witness, refuses completed orders, completes atomically and cancels its placeholder `due` row. A concurrent double give now returns 409 under a row lock, and tokens are not burned. The controlled-drug `give` entry is written in the same transaction, to the open register, with the real quantity, for scheduled, PRN and STAT doses. Not-given is unchanged. |
| B8 | ✅ | PRN maximum per 24 h is enforced (409 `PRN_MAX_REACHED`); the order must belong to the encounter. |
| C1 | ✅ | Accept occupies the bed reception reserved for this encounter. Without a reservation it returns 409 `BED_NOT_RESERVED`; a different bed returns 409 `PATIENT_MISMATCH`. |
| C2 | ✅ | `receiveBedCore` takes the expected encounter; a bed reserved for someone else returns 409 `PATIENT_MISMATCH`. |
| C4 | ✅ | Code blue `declared_dead` raises a level-3 alert to the treating doctor and no longer closes the encounter. Last offices and body handover require the doctor's death record (409 `DEATH_NOT_RECORDED`). |
| C3 | deferred | Bed charges: cross-portal task. |
| V1 | ✅ | **Found while writing HTTP tests:** every nurse schema is `z.object({ body })` (one is `{ query }`), but the shared `validate()` parses `req.body` itself. So every validated nurse write route, 93 uses in all, rejected every real request with 400 `VALIDATION_ERROR`. `nurse.routes.ts` now passes the inner schema. |

### Tests and test safety

- **Separate test database.** `TEST_DATABASE_URL` now points at `hms_platform_test` (`ALLOW_TESTS_ON_MAIN_DB=false`); the previous `.env` is backed up in the session scratchpad. The doctor and nurse phase suites pick `hospital.findFirst({ status: 'active' })` and their cleanups deleted whole-hospital clinical rows, so on the main database they could wipe a real hospital's data. Runs on 2026-10-24 touched only the leftover fixture hospital HEC875C.
- **Shared test hospitals.** `tests/setup/globalSetup.ts` runs `tests/setup/ensureTestHospitals.ts` in a child process to create two shared test hospitals. The child process keeps Prisma out of Jest's parent context, which under `--runInBand` caused cross-realm `Date` / `Error` failures. Setup also marks SMTP configured and tested in the test DB, because hospital creation requires it.
- **No real email.** `tests/setup/noRealEmail.ts` stubs `nodemailer` in every test file. The seed copies the real Gmail SMTP credentials into the test DB, and suites without the mailer mock were sending real email. A "Email sent" log line now means the stub accepted it.
- **Connection exhaustion.** `tests/setup/prisma-environment.js` closes each test file's Prisma client after its hooks. Each file gets its own `globalThis`, so the client and its pool were created once per file and never closed. A full run hit Postgres `max_connections` (100) and failed about 2,300 tests with "too many clients".
- **Jest exits.** `jobs.test.ts` now stops the cron schedules `startHospitalJobs()` registers. `forceExit` covers servers leaked by the stale reception flow suite.
- **Suite cleanups scoped.** The phase 6, 7 and 8 cleanups now delete only their own encounters' rows and newborns.
- **Stale unique keys.** `prisma/seed.ts` and six super-admin test files looked up `templates` by `code` and `master_items` by `(master_type, code)`, neither of which is unique any more. These six files failed to compile; they now find the system row (`hospital_id` NULL), adding 93 passing tests.
- **Fixtures updated to the corrected rules.** Phase 2: charge nurse rostered; transfer done by reception first. Phase 4: orders dispensed. Phases 6 and 8: nurse does not close the encounter on death.
- **New HTTP suite.** `tests/modules/hospital/nurse_http_criticals.test.ts` has 34 tests through Supertest on an isolated fixture hospital, one or more per Critical item.
- **Random mobiles.** 69 test fixtures drew mobiles from 90,000 values (`98765` plus 5 digits), which collided with leftover users. They now use `9` plus 9 digits.

### Full suite (2026-10-24, test DB)

16,216 tests: **16,198 pass, 18 fail**. All nurse and doctor suites pass. The 18 failures are in four suites outside the nurse portal, and none involves nurse code:

| Suite | Failing | Cause |
|---|---|---|
| `reception_flow_inch_by_inch` | 15 | Stale: calls endpoints that no longer exist (quick registration 404, changed search response), so later steps cascade. |
| `tenant` (RLS isolation) | 1 | `withTenantSession` switches to a role with no grants on `hms_platform_test` ("permission denied for table locations"). Part of the deferred RLS task. |
| `rules18` rule 1, `upgrade13` rule 1 | 2 | Stale invariants ("exactly 11 tables", "13-role migration creates no tables") written before the later portal migrations added tables. |

---

## Batch A: Access control and identity (PART T2)

| # | Sev | Defect | Where |
|---|---|---|---|
| A1 | C | Routes keyed by an entity id skip `nurseAccess`. `nurseAccess` calls `next()` when it cannot resolve a patient, and services never call `evaluateNurseAccess`. Affected: `/mar/:administrationId/*`, `/transfusions/:id/*`, `/devices/:id/*`, `/tasks/:id/*`, `/sample-collections/:orderId/*`, `/care-plans/:noteId/evaluate`, `/surgeries/:id/*`, `/observations/:id/correct`, `/transfers/:id/accept`, `/beds/:bedId/receive`, `/opd-vitals/:encounterId`, `/downtime/back-entry`, `/alerts/:id/*`, `/handovers/:id/*`. | `common/nurseAccess.ts:270`, `nurse.routes.ts` |
| A2 | C | Any nurse can create assignments, including for themselves, which then grants full access through path 1. No charge-nurse or superintendent check, and beds are not checked against the ward. | `staffing/staffing.service.ts:121`, `nurse.routes.ts:192-196` |
| A3 | H | Prints are ungated: `/encounters/:id/prints/:template`, `/reports/mar/:encounterId`, `/reports/belongings-body/:encounterId`. | `nurse.routes.ts:1038,1095,1101` |
| A4 | H | `nurseAccess('summary_only')` routes return full data. No controller reads `req.nurseAccess.mode`. Affected: assessments, ICU/NICU chart, partograph, code blue, dialysis. | `nurse.routes.ts` |
| A5 | H | Area-role paths are too broad. OPD: any ward nurse sees every open OPD encounter, with no today or department filter. Day-care: no today filter. OT: `requested`/`scheduled` treated as in progress. Emergency: roster area ignored. Grants are patient-wide, not per encounter. | `nurseAccess.ts:165-216` |
| A6 | H | Ward board shows full name, patient no, age and flags for every bed, including VIP and MLC patients. Spec: bed, initials and status only, unless access applies. Dashboard, updates and alerts are hospital-wide, not "my beds". | `wardBoard.service.ts:194`, `updates.service.ts:13`, `dashboard.service.ts:7`, `alerts.service.ts:8` |
| A7 | M | An MLC set at triage (`encounter.mlc`) does not make the patient restricted, because only `patient.flags` is checked. Any `body.reason` (e.g. "NPO" on a not-given dose) counts as the restricted-access reason. | `nurseAccess.ts:289,295` |
| A8 | M | Second-person tokens: the used-token list is in process memory (replayable after a restart or on another instance), `purpose` is not checked, and the token is not bound to the action or patient. `/auth/confirm` has no failed-attempt lockout. | `common/secondPersonToken.ts`, `auth/authConfirm.controller.ts` |
| A9 | M | Every route is authorised with `hospitalAuthorize('ipd','view')`. No per-route module or action, so writes need only view permission. | `nurse.routes.ts:164` |
| A10 | M | Identity: `identityMethod` defaults to `manual` (spec: required); the wristband code setting is ignored; the mismatch error reveals the expected patient no. | `identityConfirmation.ts:31,46`, `mar.schemas.ts:11` |
| A11 | M | Break-glass notification queries `role = 'nursing_superintendent'`, but superintendents have `role='nurse'` and `subRole='nursing_superintendent'`. | `breakGlass.service.ts:62` |

## Batch B: Medication chart (Module 6, T5)

| # | Sev | Defect | Where |
|---|---|---|---|
| B1 | C | A dose can be given on a stopped, held or replaced order. Give never checks order status, `stopAt` or `pharmacyStatus` (no `ORDER_NOT_ACTIVE`). Doctor stop, modify, hold and death never cancel future `due` rows, so after a modify both schedules are due (double dosing). | `mar.service.ts:230-306`, `clinical/medication-orders/medicationOrders.service.ts:329,393,446` |
| B2 | C | The high-alert double check never fires. It reads `order.highAlert`, which does not exist in the schema, and `hospital_settings.clinical.high_alert_drugs` is never read. Infusions trust a client flag. Wrong code (400 `DOUBLE_CHECK_REQUIRED` instead of 409 `SECOND_CHECK_REQUIRED`). | `mar.service.ts:260,462,649`, `infusions.service.ts:38` |
| B3 | C | Any nurse can co-sign a verbal order, including one they entered. There is no doctor-side co-sign. | `verbalOrders.service.ts:121`, `nurse.routes.ts:426` |
| B4 | C | Frequency codes `1-0-1`, `1-1-1`, `0-0-1`, `DAILY`, `ALT_DAYS`, `WEEKLY_*` and `MONTHLY` all fall through to once daily at 09:00. `pattern`, `startAt` and `stopAt` are ignored. | `mar.service.ts:27-47` |
| B5 | H | Controlled-drug register: the update runs outside the give transaction, matches any shift (ignores the shift date and name), always records quantity 1, skips silently if there is no row, and PRN writes no entry. | `mar.service.ts:309-349` |
| B6 | H | STAT: no witness for controlled drugs, accepts completed or stopped orders, and can be given repeatedly. | `mar.service.ts:630-689` |
| B7 | H | A concurrent double give is a check-then-update. The trigger keeps it to one `given`, but the loser gets 500 and both nurses' tokens are consumed. Not-given has the same problem and sends no `DOSE_NOT_GIVEN` alert. | `mar.service.ts:230-306,382-427` |
| B8 | H | PRN max per day is never checked, and the today count includes every PRN dose ever given. | `mar.service.ts:204,432-510` |
| B9 | H | Transfusion: no identity check (records `scan` without one), no blood-order link, blood group and expiry not checked. A transfusion stopped for a reaction can later be "completed", recording a full blood intake. | `transfusions.service.ts:15-103,257-305` |
| B10 | H | Schedules use server-local time (`setHours`). On a UTC server, 09:00 becomes 14:30 IST. | `mar.service.ts:50-64` |
| B11 | M | Generation looks 24 h ahead (spec 48 h), only for `signed` orders. The duplicate check is find-then-create, so the job and the GET handler can race. | `mar.service.ts:88`, `jobs/hospital/nurseScheduledJobs.ts:25` |
| B12 | M | Correction does not mark the original row, can be repeated, and does not reverse the controlled-drug register. | `mar.service.ts:718-754` |
| B13 | M | Controlled-drug close: when the row is missing, the opening balance is set to the counted balance (discrepancy always 0); no carry-forward; re-counts closed registers; no alert to charge nurse or pharmacy; float arithmetic; `:id` ignored. Entries have no schema (negative quantities allowed), the witness is free text, and the JSON read-modify-write loses concurrent entries. | `controlledDrugs.service.ts:67-205` |
| B14 | M | Infusion events: `bag_change` is rejected, the order is not checked against the encounter or its status, and controlled infusions need no witness. | `infusions.schemas.ts:5`, `infusions.service.ts:74` |
| B15 | M | A verbal STAT order leaves an orphan `due` row (it later shows overdue). The PRN-effect and transfusion-end handlers close every matching-title task for the encounter. | `verbalOrders.service.ts:60`, `mar.service.ts:580` |
| B16 | M | Overdue flag fixed at 1 h (Admin window, default 30 min, ignored); rows never move to `late`. Task, order and incident numbers come from `Date.now()`, not the counters. | `mar.service.ts:178,516` |

## Batch C: Bed flow, transfers, OT, discharge and death (C6, Modules 4, 14, 20)

| # | Sev | Defect | Where |
|---|---|---|---|
| C1 | C | Transfer accept always fails with 409 `TARGET_BED_UNAVAILABLE`. It calls `transferBedCore` again, which needs an `available` bed, but reception already reserved it. It also runs as two separate transactions. | `admissions.service.ts:302`, `core/bed-flow.core.ts:228` |
| C2 | C | Receive in bed can occupy the wrong patient. Identity is checked against `body.encounterId`, but `receiveBedCore` occupies whoever is reserved on the bed. | `admissions.service.ts:88-98` |
| C3 | C | Bed charges are never posted. The daily job only counts price items. (Shared with Reception.) | `jobs/hospital/dailyBedCharges.ts:27-43` |
| C4 | C | A nurse can declare death and close the encounter (code blue `declared_dead`, last offices) without the doctor's death transaction; the bed is never released. | `emergency.service.ts:492`, `discharge.service.ts:227` |
| C5 | H | `nursing-ready` with an empty body marks every device removed, including wounds and pressure sores (schema default `true`). No education-note or returns check; `CHECKLIST_INCOMPLETE` is never thrown. | `discharge.service.ts:92-105`, `discharge.schemas.ts:18` |
| C6 | H | The pre-op checklist is marked done even with failed items. | `ot.service.ts:69-77` |
| C7 | H | OT sign-out never checks counts (`COUNTS_MISMATCH` does not exist); the count discrepancy comes from the client as a boolean; no sign-in → time-out → sign-out order; no surgeon alert. | `ot.service.ts:114-242` |
| C8 | ✅ | `GET /ot/today` filtered on the non-existent `scheduledStart` (500 on every call). Now uses `plannedStart` with IST day bounds. | `ot.service.ts:503` |
| C9 | H | Consumables: the price comes from the request body, there is no stock check, `charge.sourceId` is not set to the movement, and OT consumables create no stock movement. | `indents.service.ts:183-214`, `ot.service.ts:326-348` |
| C10 | H | Newborn is created by the nurse with `BABY-<ms>` and `ENC-…` numbers instead of reception registration. Apgar is written to the mother's encounter. | `labour.service.ts:284-311` |
| C11 | H | Incident numbers are `INC-<ms>` (collide, not sequential). Any nurse can review or close any incident, including their own; the list is hospital-wide. | `incidents.service.ts:16,84` |
| C12 | M | Assignments: no `validFrom < validTo` check, no nurse-role check, no overlap check. Absent cancels all of the nurse's assignments on every date, and alerts the admin, not the charge nurse. | `staffing.service.ts:118-296` |
| C13 | M | Accepted transfers stay in the incoming list; `:id` is the encounter, not the handover; the receiving ward is not checked. | `admissions.service.ts:243-273` |
| C14 | M | Indent receive has no status check and no stock movement into the ward; returns do not credit the bill; no charge-nurse approval. | `indents.service.ts:84-99` |
| C15 | M | Downtime back-entry creates new `given` rows (the original `due` row stays overdue) and skips all give guards. | `downtime.service.ts:72-93` |
| C16 | M | ICU, NICU, partograph and dialysis readings bypass vitals and EWS alerts. NICU writes daily weight on every entry, drops parent visits, and ignores `?date=`. Day-care list includes every OPD visit. | `icu.service.ts:227,337`, `labour.service.ts:133`, `daycare.service.ts:152,260` |
| C17 | M | Triage MLC number is random and `mlc:false` can clear an existing MLC. | `emergency.service.ts:314` |

## Batch D: Vitals, alerts, escalation, tasks and handover (C2–C5, Modules 5, 7–10, 12, 13, 17)

| # | Sev | Defect | Where |
|---|---|---|---|
| D1 | ✅ | Five controllers read `req.user.id`, which `tenantContext` never sets. Assessments, nursing notes, `POST /handovers`, indents, returns and consumables returned 500; the handover draft showed another nurse's patients; pending handovers were hospital-wide; acknowledgements saved no user. Now `user.sub`. | `assessments`, `handover`, `alerts`, `indents`, `downtime` controllers |
| D2 | ✅ | Shift-close override passed the token arguments in the wrong order (always failed), and the block returned 500 instead of 409 `HANDOVER_REQUIRED`. | `handover.service.ts:217-227` |
| D3 | ✅ | Task escalate set `priority:'stat'`, which violates the CHECK constraint (500 on every call). Now `urgent`. | `tasks.service.ts:727` |
| D4 | ✅ | `POST /observations/:id/correct` read `params.observationId` (undefined, 500). | `vitals.controller.ts:50` |
| D5 | H | Spec thresholds (pulse > 120, temp > 102 °F, SBP < 90, SpO2 < 92) do not alert by themselves; only EWS bands do. Thresholds and EWS table are hard-coded, and duplicated with different limits in the shared observations service. | `vitals.service.ts:18-316`, `observations.service.ts:8-104` |
| D6 | H | No escalation chain. Vitals alerts go only to `encounter.doctorUserId`; no duty doctor, consultant or MOD; no job escalates when `ackDueAt` passes; nurse escalations are broadcast at level 1, which the doctor dashboard does not show. | `vitals.service.ts:323`, `alerts.service.ts:94` |
| D7 | H | Shift-close check counts every level-2 alert in the hospital (not the nurse's patients), ignores level 3, never checks a handover was submitted, and accepts any second user (not specifically the charge nurse). | `handover.service.ts:208` |
| D8 | H | Not-done closes the task: no `carried_over_count`, no reassignment to the next shift. The overdue job increments `carriedOverCount` every 30 min and raises duplicate alerts. | `tasks.service.ts:189`, `nurseScheduledJobs.ts:59-91` |
| D9 | H | `GET /vitals/due` is a stub (ignores the ward and monitoring orders). | `vitals.service.ts:517` |
| D10 | H | Alerts: any nurse can acknowledge any alert, including doctor-targeted ones, and re-acknowledging overwrites the original. | `alerts.service.ts:8-73` |
| D11 | M | One vitals set marks every "Vitals" task done (including future ones). Corrections: no repeat guard, EWS not recomputed, `correctedById` direction differs between the two services, and no observations immutability trigger. | `vitals.service.ts:297,447` |
| D12 | M | Paediatric patients scored with adult NEWS2 unless PEWS fields are sent; temperature with two or more decimals falls between bands; downtime back-entries fire live alerts. | `vitals.service.ts:99,223,316` |
| D13 | M | OPD: re-recording vitals moves a `with_doctor` or `completed` patient back to `vitals_done`; queue built from `createdAt` in server time; `status=open` filter matches nothing; no department-optional skip; no red flags passed to the doctor. | `opdVitals.service.ts:16-141` |
| D14 | M | Tasks: `scope=ward` ignores the ward; delegate accepts any user and any state; done has no type or status guard; care-plan evaluate route fails validation (400) unless the id is repeated in the body. | `tasks.service.ts:27,146,225`, `nurse.routes.ts:534` |
| D15 | M | Sample collection: identity optional, order status not checked, "sent" possible before "collected", nurse-assigned orders with no task are missing from the list. | `tasks.service.ts:625-709` |
| D16 | M | Devices: a check closes every task whose title contains the site; next review is never scheduled; removal can be repeated; pressure sores cannot take photos; photo is a URL, not an upload. | `devices.service.ts:183-431` |
| D17 | M | Handover: draft vitals are pulse only, misses missed doses, devices, results, notes and family concerns; ack ignores per-patient flags and who acknowledges; fixed 45-min window; timeout never escalates. | `handover.service.ts:19-181` |
| D18 | M | I/O shifts hard-coded 07/15/23 in server-local time (Admin shifts ignored). | `intakeOutput.service.ts:161` |

## Batch E: Scheduled jobs (PART T6), none of these exist

Overdue doses → nurse → charge nurse · vitals overdue · escalation timers · handover-ack timeout → charge nurse → MOD · reserved beds not received · devices review due · shift-start unassigned beds · handover pre-fill 30 min before shift end · hourly downtime PDF snapshots · 00:30 schedule extension to 48 h · 00:30 controlled-drug rows for next shifts · 06:00 nurse registration expiry · fall / pressure-sore reassessment due.

## Batch F: Missing endpoints, reports and prints

- Missing T4 endpoints: `/administrations/:id/hold`, `/administrations/:id/acknowledge-change` (nothing writes `change_ack_by`), `GET /medication-round`, `PATCH /transfusions/:id`, `POST /encounters/:id/io`, `GET /encounters/:id/io-balance`, `/encounters/:id/infusions/:orderId/event`. Spec paths `/administrations/...` are served at `/mar/...`.
- Not implemented: `change_flag` replacement rows and alerts to current and next-shift nurse; "awaiting pharmacy" plus urgent indent; C5 results notification and critical-result acknowledgement by the nurse; urine < 0.5 ml/kg/h alert; tasks generated from `nursing_task` orders; ward-board charge-nurse view (ratio vs Admin setting, handover status, staff present); labour delayed-progress alert and postnatal entries; day-care check-in.
- All 14 reports return empty stubs or a census PDF. Prints use hard-coded pdfkit, not hospital templates. Report handlers have no try/catch, so a rejection leaves the request hanging.

## Cross-portal issues (outside the nurse module)

- **Row-level security is never active.** `withTenantSession` is defined but never called, so `app.hospital_id` is never set. The policies hold only because the DB user bypasses RLS. Tenant isolation relies entirely on the `hospitalId` filters in application code (present in the code reviewed). This affects every portal.
- Bed charges (C3) and newborn registration (C10) live in Reception and core code.

## Not in the spec (spec says "no extra features")

Crash-cart inspection and tamper seals (routes, service and a daily job; the job's `contains:'ER'` match also hits "General Ward"), PEWS scoring, VIP phlebitis scoring, and the code-blue event timeline beyond the spec's alert button.
