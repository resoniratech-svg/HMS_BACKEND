# Manager on Duty (MOD) Portal - Verification & Compliance Checklist

This document maps every module, endpoint, database alteration, business rule, and scheduled background job from the **Manager on Duty (MOD) Portal Build Specification** to the exact source files and test suites implementing them.

---

## 1. Core Endpoints & Route Mapping

| Capability | Method & Path | Controller & Service Implementation | Verified By Test | Status |
| :--- | :--- | :--- | :--- | :---: |
| **Shared MOD on Duty** | `GET /hospital/core/mod-on-duty` | `src/modules/hospital/core/mod-on-duty.service.ts` | `mod_phase1.test.ts` | ✅ |
| **Shared Hospital Modes** | `GET /hospital/core/hospital-modes` | `src/modules/hospital/core/hospital-modes.service.ts` | `mod_phase1.test.ts`, `mod_phase6.test.ts` | ✅ |
| **Live Dashboard** | `GET /hospital/mod/dashboard` | `src/modules/hospital/mod/dashboard/` | `mod_phase2.test.ts` | ✅ |
| **Updates Polling** | `GET /hospital/mod/updates` | `src/modules/hospital/mod/dashboard/` | `mod_phase2.test.ts` | ✅ |
| **Current Shift** | `GET /hospital/mod/shift/current` | `src/modules/hospital/mod/shift/` | `mod_phase1.test.ts` | ✅ |
| **Start Shift** | `POST /hospital/mod/shift/start` | `src/modules/hospital/mod/shift/` | `mod_phase1.test.ts` | ✅ |
| **Acting MOD** | `POST /hospital/mod/shift/acting` | `src/modules/hospital/mod/shift/` | `mod_phase1.test.ts` | ✅ |
| **Break-Glass Patient Unlock** | `POST /hospital/mod/patients/:id/open` | `src/modules/hospital/mod/shift/` | `mod_phase1.test.ts` | ✅ |
| **Escalations Queue** | `GET /hospital/mod/escalations` | `src/modules/hospital/mod/escalations/` | `mod_phase2.test.ts` | ✅ |
| **Assign Escalation** | `POST /hospital/mod/escalations/:id/assign` | `src/modules/hospital/mod/escalations/` | `mod_phase2.test.ts` | ✅ |
| **Action on Escalation** | `POST /hospital/mod/escalations/:id/action` | `src/modules/hospital/mod/escalations/` | `mod_phase2.test.ts` | ✅ |
| **Close Escalation** | `POST /hospital/mod/escalations/:id/close` | `src/modules/hospital/mod/escalations/` | `mod_phase2.test.ts` | ✅ |
| **Bed Crisis View** | `GET /hospital/mod/beds/crisis` | `src/modules/hospital/mod/beds/` | `mod_phase3.test.ts` | ✅ |
| **Bed Board** | `GET /hospital/mod/beds/board` | `src/modules/hospital/mod/beds/` | `mod_phase3.test.ts` | ✅ |
| **Priority Cleaning** | `POST /hospital/mod/beds/:id/priority-clean` | `src/modules/hospital/mod/beds/` | `mod_phase3.test.ts` | ✅ |
| **Temporary Bed Release** | `POST /hospital/mod/beds/:id/temp-release` | `src/modules/hospital/mod/beds/` | `mod_phase3.test.ts` | ✅ |
| **Discharge Flow & Blockers** | `GET /hospital/mod/discharges/flow` | `src/modules/hospital/mod/discharges/` | `mod_phase3.test.ts` | ✅ |
| **Expedite Discharge** | `POST /hospital/mod/discharges/:id/expedite` | `src/modules/hospital/mod/discharges/` | `mod_phase3.test.ts` | ✅ |
| **Ambulance Diversion Status** | `GET /hospital/mod/diversion/status` | `src/modules/hospital/mod/diversion/` | `mod_phase3.test.ts` | ✅ |
| **Declare Diversion** | `POST /hospital/mod/diversion/declare` | `src/modules/hospital/mod/diversion/` | `mod_phase3.test.ts` | ✅ |
| **Standdown Diversion** | `POST /hospital/mod/diversion/standdown` | `src/modules/hospital/mod/diversion/` | `mod_phase3.test.ts` | ✅ |
| **Staffing Coverage** | `GET /hospital/mod/staffing/coverage` | `src/modules/hospital/mod/staffing/` | `mod_phase4.test.ts` | ✅ |
| **Log Staff Absence** | `POST /hospital/mod/staffing/absence` | `src/modules/hospital/mod/staffing/` | `mod_phase4.test.ts` | ✅ |
| **Staff Replacement** | `POST /hospital/mod/staffing/replacement` | `src/modules/hospital/mod/staffing/` | `mod_phase4.test.ts` | ✅ |
| **Temporary Staff Move** | `POST /hospital/mod/staffing/temp-move` | `src/modules/hospital/mod/staffing/` | `mod_phase4.test.ts` | ✅ |
| **Approvals Queue** | `GET /hospital/mod/approvals` | `src/modules/hospital/mod/approvals/` | `mod_phase4.test.ts` | ✅ |
| **Decide Approval** | `POST /hospital/mod/approvals/:id/decide` | `src/modules/hospital/mod/approvals/` | `mod_phase4.test.ts` | ✅ |
| **Forward Approval** | `POST /hospital/mod/approvals/:id/forward` | `src/modules/hospital/mod/approvals/` | `mod_phase4.test.ts` | ✅ |
| **Complaints Management** | `GET, POST /hospital/mod/complaints` | `src/modules/hospital/mod/complaints/` | `mod_phase5.test.ts` | ✅ |
| **Resolve Complaint** | `POST /hospital/mod/complaints/:id/resolve` | `src/modules/hospital/mod/complaints/` | `mod_phase5.test.ts` | ✅ |
| **Incidents Management** | `GET, POST /hospital/mod/incidents` | `src/modules/hospital/mod/incidents/` | `mod_phase5.test.ts` | ✅ |
| **Review Incident** | `POST /hospital/mod/incidents/:id/review` | `src/modules/hospital/mod/incidents/` | `mod_phase5.test.ts` | ✅ |
| **Special Patients (MLC)** | `GET, POST /hospital/mod/special-patients/mlc` | `src/modules/hospital/mod/special-patients/` | `mod_phase5.test.ts` | ✅ |
| **Special Patients (VIP)** | `GET, POST /hospital/mod/special-patients/vip` | `src/modules/hospital/mod/special-patients/` | `mod_phase5.test.ts` | ✅ |
| **Special Patients (Deaths)** | `GET, POST /hospital/mod/special-patients/deaths` | `src/modules/hospital/mod/special-patients/` | `mod_phase5.test.ts` | ✅ |
| **Special Patients (Absconded)**| `GET, POST /hospital/mod/special-patients/absconded` | `src/modules/hospital/mod/special-patients/` | `mod_phase5.test.ts` | ✅ |
| **Emergency Codes** | `GET, POST /hospital/mod/codes` | `src/modules/hospital/mod/codes/` | `mod_phase6.test.ts` | ✅ |
| **Record Responders** | `POST /hospital/mod/codes/:id/responders` | `src/modules/hospital/mod/codes/` | `mod_phase6.test.ts` | ✅ |
| **Deactivate Code** | `POST /hospital/mod/codes/:id/deactivate` | `src/modules/hospital/mod/codes/` | `mod_phase6.test.ts` | ✅ |
| **Mass Casualty Mode** | `POST /hospital/mod/codes/mass-casualty/declare` | `src/modules/hospital/mod/codes/` | `mod_phase6.test.ts` | ✅ |
| **Physical Rounds** | `GET, POST /hospital/mod/rounds` | `src/modules/hospital/mod/rounds/` | `mod_phase6.test.ts` | ✅ |
| **Round Checkpoint** | `POST /hospital/mod/rounds/:id/checkpoint` | `src/modules/hospital/mod/rounds/` | `mod_phase6.test.ts` | ✅ |
| **Round Issue Task** | `POST /hospital/mod/rounds/:id/issue-task` | `src/modules/hospital/mod/rounds/` | `mod_phase6.test.ts` | ✅ |
| **Complete Round** | `POST /hospital/mod/rounds/:id/complete` | `src/modules/hospital/mod/rounds/` | `mod_phase6.test.ts` | ✅ |
| **Chronological Audit Log** | `GET /hospital/mod/log` | `src/modules/hospital/mod/log/` | `mod_phase7.test.ts` | ✅ |
| **Log Export (CSV)** | `GET /hospital/mod/log/export/csv` | `src/modules/hospital/mod/log/` | `mod_phase7.test.ts` | ✅ |
| **Log Export (PDF)** | `GET /hospital/mod/log/export/pdf` | `src/modules/hospital/mod/log/` | `mod_phase7.test.ts` | ✅ |
| **Handover Draft** | `GET /hospital/mod/handover/draft` | `src/modules/hospital/mod/handover/` | `mod_phase7.test.ts` | ✅ |
| **Submit Handover** | `POST /hospital/mod/handover/submit` | `src/modules/hospital/mod/handover/` | `mod_phase7.test.ts` | ✅ |
| **Acknowledge Handover**| `POST /hospital/mod/handover/:id/acknowledge`| `src/modules/hospital/mod/handover/` | `mod_phase7.test.ts` | ✅ |
| **Handover PDF Export** | `GET /hospital/mod/handover/:id/pdf` | `src/modules/hospital/mod/handover/` | `mod_phase7.test.ts` | ✅ |
| **Morning Summary** | `GET /hospital/mod/reports/morning-summary` | `src/modules/hospital/mod/reports/` | `mod_phase7.test.ts` | ✅ |
| **Morning Summary PDF** | `GET /hospital/mod/reports/morning-summary/pdf` | `src/modules/hospital/mod/reports/` | `mod_phase7.test.ts` | ✅ |

---

## 2. Invariants & Security Boundaries Verification

| Invariant / Rule | Constraint / Mechanism | Implementation | Test Suite Verification |
| :--- | :--- | :--- | :--- |
| **Strictly 2 New Tables** | Only `mod_shifts` and `mod_log_entries` created | `prisma/migrations/20261123000000_mod_portal/` | Verified against schema & migrations |
| **Zero Clinical Mutation** | No endpoints touch notes, diagnoses, rx, lab, rad | Architectural boundary | Service code inspection & Phase 8 E2E |
| **Append-Only Immutability**| PostgreSQL trigger `trg_mod_log_append_only` | `migration.sql` | `mod_phase1.test.ts`, `mod_phase8.test.ts` |
| **No Self-Approval** | DB Check `approvals_decided_requested_check` | `approvals.service.ts` | `mod_phase4.test.ts`, `mod_phase8.test.ts` |
| **Approval Bounds** | Delegated limits enforced per approval type | `approvals.service.ts` | `mod_phase4.test.ts`, `mod_phase8.test.ts` |
| **Bed Safety Guard** | Forbidden release of repair/maintenance beds | `beds.service.ts` | `mod_phase3.test.ts`, `mod_phase8.test.ts` |
| **Bed Auto-Restore** | Released bed auto-restores to blocked after cleaning | `housekeeping.service.ts` & `bed-flow.core.ts` | `mod_phase3.test.ts`, `mod_phase8.test.ts` |
| **Ambulance Diversion Cap**| Maximum 4 hours (240 minutes) hard ceiling | `diversion.service.ts` & cron | `mod_phase3.test.ts`, `mod_phase7.test.ts`, `mod_phase8.test.ts` |
| **Break-Glass Privacy Shield**| Restricted patient full operational unlock audited | `shift.service.ts` & `access_grants` | `mod_phase1.test.ts`, `mod_phase8.test.ts` |
| **Mandatory Action on Alert** | Action note strictly mandatory to close alert | `escalations.service.ts` | `mod_phase2.test.ts`, `mod_phase8.test.ts` |
| **Separation of Duties & Limits** | Decided_by <> requested_by & strict role limits | `approvals.service.ts` | `mod_phase4.test.ts`, `mod_phase8.test.ts` |
| **Rostered MOD Authority** | Off-duty 403 NOT_MOD_ON_DUTY & Acting MOD | `modShiftContext.ts` | `mod_phase1.test.ts`, `mod_phase8.test.ts` |

---

## 3. Scheduled Background Automations (`node-cron`)

| Job Name | Frequency / Cron | Target Action | Implementation File | Verified In |
| :--- | :--- | :--- | :--- | :---: |
| `mod-morning-summary` | `0 7,8 * * *` (07:00 & 08:00 IST) | Compiles executive morning summary and notifies Hospital Admin & MS | `src/jobs/hospital/modScheduledJobs.ts` | `mod_phase7.test.ts` |
| `mod-handover-timeout` | `*/15 * * * *` (Every 15 min) | Escalates pending handovers exceeding 30-min SLA to leadership | `src/jobs/hospital/modScheduledJobs.ts` | `mod_phase7.test.ts` |
| `mod-diversion-expiry` | `*/5 * * * *` (Every 5 min) | Auto-expires active diversions exceeding 4-hour statutory ceiling | `src/jobs/hospital/modScheduledJobs.ts` | `mod_phase7.test.ts` |
| `mod-round-reminder` | `*/30 * * * *` (Every 30 min) | Dispatches inspection round reminders to on-duty MOD officer | `src/jobs/hospital/modScheduledJobs.ts` | `mod_phase7.test.ts` |

---

## 4. Test Suite Summary

- `tests/modules/hospital/mod_phase1.test.ts` (18 / 18 passed)
- `tests/modules/hospital/mod_phase2.test.ts` (17 / 17 passed)
- `tests/modules/hospital/mod_phase3.test.ts` (23 / 23 passed)
- `tests/modules/hospital/mod_phase4.test.ts` (13 / 13 passed)
- `tests/modules/hospital/mod_phase5.test.ts` (23 / 23 passed)
- `tests/modules/hospital/mod_phase6.test.ts` (19 / 19 passed)
- `tests/modules/hospital/mod_phase7.test.ts` (20 / 20 passed)
- `tests/modules/hospital/mod_phase8.test.ts` (21 / 21 passed)
- **Total: 154 tests passing cleanly across all 8 test suites in-band.**

---

## 5. Architectural Documents Index

1. [`docs/GAP_ANALYSIS_MOD.md`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/GAP_ANALYSIS_MOD.md) — Comprehensive Gap Analysis across all 9 hospital layers, 18 end-to-end flows, and cross-portal integrations.
2. [`docs/DATA_MODEL_MOD.md`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/DATA_MODEL_MOD.md) — Detailed Data Model Specification, 2 new tables (`mod_shifts`, `mod_log_entries`), changes to 9 existing tables, and operational justification for every modification.
3. [`docs/MOD_SETTINGS.md`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/MOD_SETTINGS.md) — Complete Administrative Settings Specification (monetary limits, out-of-hours windows, threshold timers, area checklists, emergency codes, contact groups).
4. [`docs/ASSUMPTIONS_MOD.md`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/ASSUMPTIONS_MOD.md) — Architectural Assumptions and Core Operational Invariants.
5. [`docs/MOD_FLOW.md`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/MOD_FLOW.md) — System Architecture and Operational Flow Specification with request/response examples.
6. [`docs/openapi.yaml`](file:///Users/resoniratechnologies/Documents/HMS%20BACKEND/docs/openapi.yaml) — OpenAPI 3.0 specification covering all endpoints under tag `[MOD]`.
