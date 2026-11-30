# 13-role upgrade: checklist

Each item of the 13-role upgrade brief mapped to the code that implements it and the tests that cover it. Line numbers are as of 5 Oct 2026. The flow, with request and response examples, is in [SUPERADMIN_FLOW.md](SUPERADMIN_FLOW.md); the original spec checklist is [CHECKLIST.md](CHECKLIST.md).

Verification at the V2 hand-off (6 Oct 2026):

- `npm test`: 26 suites, 316 tests passing.
- `npm run lint`: 0 errors, 0 warnings.
- `tsc --noEmit` (app and test configs): clean.
- Migration `20261006000000_v2_package_entitlements` is applied to the development database (`prisma migrate status`: up to date), and the V2 plans, masters, templates and `hospital_defaults` keys are seeded there.

Run `npm run db:seed` once more on each database to add the V2 role template fields (`capabilities`, `requiresCouncilRegistration`). Each changed row is version-bumped and audited (`template.role_migrated`, `migration: 'v2'`). Rows the Super Admin edited keep their permissions and only get the new fields.

The V2 items are in [V2 (section 15)](#v2-section-15) below.

## Database (strict rule)

| Item | Where |
|---|---|
| No new table | `prisma/migrations/20261005000000_upgrade_13_roles/migration.sql` adds a column and widens CHECKs only. Test: `tests/modules/upgrade13.test.ts` (rule 1). |
| `hospitals.config` JSONB NOT NULL DEFAULT '{}' | migration.sql step 1, `prisma/schema.prisma` (Hospital.config) |
| CHECK values: master types, `in_app`, ticket categories, import types | migration.sql steps 2–5; `src/config/constants.ts:296`, `:311`, `:412`, `:430` |
| Existing data stays valid | Module repair `src/scripts/migrateIpdHospitalsAndPlans.ts:13`; role rows `src/scripts/seedRoleTemplates.ts:15`; masters `src/scripts/seedGlobalMasters.ts:103`; hospital_defaults rebuild `prisma/seed.ts:169`. Old `hospitals.config` shapes still validate: legacy flags are optional in `src/modules/hospitals/hospitals.schemas.ts:111`. |

## Section 2: role templates

| Item | Where | Tests |
|---|---|---|
| 12 hospital roles + 45 sub-roles with the exact codes | `src/config/roleTemplates.ts:19`; same-code default sub-roles (hospital_admin, lab_technician, pharmacist) at `:863` | `tests/modules/phase2.test.ts` |
| Body `{ roleCode, parentRoleCode, name, description, requiredModules, permissions, shiftBased, handoverRequired }` + `version` | `src/modules/role-templates/role-templates.service.ts:10` | phase2, upgrade13 |
| Actions limited to view, create, edit, approve, deactivate, export, print | Body schema `:10`, enforced on create/edit in `src/modules/templates/templates.service.ts:48` | `tests/templates/templates.test.ts`, upgrade13 |
| Stored as `templates` rows, `type = 'role'`, system; editable, not deletable or deactivatable | `src/scripts/seedRoleTemplates.ts:15`; no DELETE route; deactivation blocked at `templates.service.ts:134`; roleCode and parent fixed, version bump at `:153` | phase2, upgrade13 |
| Nursing actions moved doctor → nurse (doctor keeps VIEW) | `src/config/roleTemplates.ts` doctor and nurse entries | phase2 (rule 5) |
| MOD and IT actions moved hospital_admin → manager_on_duty / it | same file, hospital_admin / manager_on_duty / it entries | phase2 (rule 6) |
| Migration updates existing role templates, audit row per change | `seedRoleTemplates.ts:15` (`template.role_seeded`, `template.role_migrated`; edited rows kept) | upgrade13 |
| `GET /role-templates` (tree) and `GET /role-templates/:roleCode` | `src/modules/role-templates/role-templates.routes.ts:9`, controller; reads DB rows via `loadRoleTemplates` (`role-templates.service.ts:48`) | phase2 |

## Section 3: module catalogue

| Item | Where | Tests |
|---|---|---|
| Existing keys kept, 7 new keys added; constant in code | `src/config/constants.ts:12` | `tests/modules/phase1.test.ts` |
| Entry fields key, name, description, isCore, dependsOn, rolesUnlocked | same | phase1 |
| Core registration, opd, billing, reports | `constants.ts:227`; plans `src/modules/plans/plans.schemas.ts:5`; hospitals `src/modules/hospitals/hospitals.service.ts:37` | phase1, phase3, `tests/hospitals/hospitals.test.ts` |
| Dependencies enforced on plan save and hospital module save, error lists what is missing | `src/utils/moduleDependencies.ts:21`; `plans.schemas.ts:5`; `hospitals.service.ts:37` (`MODULE_DEPENDENCY_ERROR` with `errors[]`) | phase1, phase3, upgrade13 |
| Roles unlocked by modules | `moduleDependencies.ts:55`; sub-roles also filtered by their own modules, `role-templates.service.ts:88` | phase1, upgrade13 |
| Migration: IPD plans and hospitals get nursing + housekeeping, audit row each | `migrateIpdHospitalsAndPlans.ts:13` (transitive repair `moduleDependencies.ts:75`), run by `prisma/seed.ts:390` | upgrade13 |
| `GET /modules` returns the new fields | `src/modules/plans/plans.routes.ts:24` | phase1 |

## Section 4: plans

| Item | Where | Tests |
|---|---|---|
| Plan form validates dependencies | `plans.schemas.ts:5` | phase1 |
| `rolesIncluded[]` and `modulesCount` in list and detail | `src/modules/plans/plans.service.ts:41` | phase1, upgrade13 |
| Limits unchanged | — | `tests/plans/plans.test.ts` |
| Seeded Clinic, Hospital and Premium module sets | `prisma/seed.ts:333` (codes stay BASIC, STANDARD and PREMIUM; one-time update marked `plan.seed_13_roles`) | seed run on a database copy |
| Plan module change reaches only hospitals on plan defaults | `plans.service.ts:14` | upgrade13 |

## Section 5: hospitals

| Item | Where | Tests |
|---|---|---|
| a) Type suggests plan and modules | `GET /hospitals/type-defaults`: `hospitals.routes.ts:22`, `hospitals.service.ts:69`; presets `constants.ts:345`; optional `enabledModules` on create | upgrade13 |
| b) `hospitals.config` copied from hospital_defaults on create, schema-validated, Configuration tab | `hospitals.service.ts:146`, `:640`, `:650`; schema `hospitals.schemas.ts:111` | phase3, upgrade13 (rule 8) |
| c) Modules tab enforces dependencies and shows roles | `hospitals.service.ts:408` (`rolesAvailable` in response) | phase3, hospitals.test |
| d) Roles tab with template version | `hospitals.service.ts:670` → `role-templates.service.ts:88` | phase3, upgrade13 |
| e) Usage tab: users by role, beds by type, branches, storage, ≥ 90 % flagged, `notConnected` | `src/modules/hospitals/hospitalInsights.ts:46`, `hospitals.service.ts:693` | phase3, upgrade13 |
| f) Onboarding checklist (8 items, computed), `GET /hospitals/:id/onboarding`, summary on detail | `hospitalInsights.ts:97`, `hospitals.service.ts:752`, detail `:317` | phase3, upgrade13 |
| g) Suspended keeps clinical access for admitted patients | Policy `constants.ts:515`, published as `accessPolicy` on detail; Hospital Admin (non-clinical) login blocked at `src/modules/auth/auth.service.ts:61` | upgrade13, hospitals.test |

## Section 6: global masters

| Item | Where | Tests |
|---|---|---|
| procedure, dosage_form, frequency, bed_type with the section 6 fields | `src/modules/masters/masters.schemas.ts:59`, `:76`, `:82`, `:92` | `tests/modules/phase4.test.ts` |
| Drug dosage_form references a dosage_form code; topical and cosmetic forms; `composition_text` | `masters.schemas.ts:12`, `src/modules/masters/masters.service.ts:109`; codes seeded in `seedGlobalMasters.ts` | phase4, `tests/masters/masters.test.ts` |
| Starting rows for each new type | `src/scripts/seedGlobalMasters.ts:103` | phase4 |
| Excel template, import, export for the new types | `masters.service.ts:9` (columns), import stores parsed values and checks dosage form | masters.test |
| `GET /lookups` fixed lists | `constants.ts:502`, `masters.routes.ts:31` | phase4 |

## Section 7: templates

| Item | Where | Tests |
|---|---|---|
| `in_app` type | migration step 3, `constants.ts:311` | phase1 |
| Section 7 print templates (V2 included), plain and pre-printed modes | `src/scripts/templateCatalogue.ts` (`PRINT_TEMPLATES_13`), layout `printLayout`; sections and lists in `src/utils/templateRenderer.ts:5` | `tests/modules/phase5.test.ts` |
| Section 7 notification templates (email, sms, whatsapp) | `templateCatalogue.ts` | phase5 |
| Section 7 in_app templates | `templateCatalogue.ts` | phase5 |
| Variables listed; preview for all types; send-test for all but in_app | Seed derives variables, `seedPrintAndNotificationTemplates.ts:621`; `templates.service.ts:204` | phase5 |
| System templates not deletable or deactivatable | `templates.service.ts:134`; seed keeps them system and active | phase2, phase5 (rule 7) |

## Section 8: hospital_defaults

| Item | Where | Tests |
|---|---|---|
| Key, contents and factory values | `src/config/hospitalDefaults.ts:18`, `:83`; seeded at `prisma/seed.ts:169` | phase5 |
| Save (deep merge + full validation), Reset to factory, audit | `src/modules/settings/settings.service.ts:107`, `:129`, `:138`; route `settings.routes.ts:15` | phase5 |
| Copied into config on create; later changes don't overwrite | `hospitals.service.ts:146` | upgrade13 (rule 8) |

## Section 9: data import

| Item | Where | Tests |
|---|---|---|
| staff, wards_beds, price_list, referral_partners columns (+ patients, drug_stock) | `src/modules/imports/imports.service.ts:36` | `tests/modules/phase6.test.ts` |
| Role and sub-role codes vs role templates (and the hospital's modules); bed types vs bed_type master; doctor references vs imported staff | `imports.service.ts:149`, `:222` | phase6, upgrade13 |

## Section 10: dashboard

| Item | Where | Tests |
|---|---|---|
| Hospitals by plan and by module count | `src/modules/dashboard/dashboard.service.ts:86`, `:171` | phase6 |
| Onboarding incomplete (top 10) | `dashboard.service.ts:210` (same calculation as the hospital tab) | phase6 |
| Near limits (users or beds ≥ 90 %) | `dashboard.service.ts:201` | upgrade13 |
| Adoption of nursing, icu_nicu, ot, mod_operations, it_management, marketing | `dashboard.service.ts:181` | phase6 |

## Section 11: support

| Item | Where | Tests |
|---|---|---|
| New categories | `constants.ts:412`, migration step 4 | phase6 |
| Ticket detail shows modules and roles | `src/modules/support/support.service.ts:126` | phase6 |
| Support access rules unchanged | `support.service.ts` | `tests/support/support.test.ts` |

## Section 12: flow and docs

- `docs/SUPERADMIN_FLOW.md`: the 16 steps, with request and response examples.
- `docs/openapi.yaml`: `/hospitals/type-defaults`, config, roles, usage, onboarding, role templates, `/lookups`, hospital defaults reset, template types and test-send.

## Section 13: rules and tests

| # | Rule | Test |
|---|---|---|
| 1 | No new tables; data stays valid | upgrade13 "rule 1", migration test |
| 2 | Dependencies on plans and hospitals | phase1, phase3, upgrade13 |
| 3 | Core modules cannot be disabled | phase1, phase3, hospitals.test |
| 4 | Role offered only if its modules are enabled | phase1, upgrade13 (Roles tab, staff import) |
| 5 | Doctor VIEW only on nursing; nurse owns it | phase2 |
| 6 | hospital_admin has no MOD or IT actions | phase2 |
| 7 | System role, print, notification and in_app templates not deletable or deactivatable | phase2, phase5 |
| 8 | hospital_defaults validated, copied on create, later changes don't overwrite | phase5, upgrade13 |
| 9 | Usage and dashboard have no patient-identifiable data | phase3, phase6, upgrade13 |
| 10 | Audit row on every create, update, status change and migration step | phase3, phase5, upgrade13 (migration audit rows) |
| 11 | Old behaviour kept unless changed | The 15 original suites still pass |

## V2 (section 15)

Files are named without line numbers. `v2gaps` = `tests/modules/v2gaps.test.ts`.

| Item | Where | Tests |
|---|---|---|
| plans: `role_user_caps`, `access_features`, `unlimited_users` columns with safe defaults | `prisma/migrations/20261006000000_v2_package_entitlements/migration.sql`, `prisma/schema.prisma` (Plan) | phase6a, rules18 (rule 18) |
| Plan validation: role codes, caps ≤ max users unless unlimited, `web_portal` always on, `live_tracking` feature needs its module | Create: `src/modules/plans/plans.schemas.ts`. Update: checked on the merged plan in `plans.service.ts` `updatePlan` using `src/utils/packageEntitlements.ts` | phase6a, v2gaps |
| A plan PATCH without package fields keeps the stored caps and features | `plans.schemas.ts` (`UpdatePlanSchema` has no defaults) | v2gaps |
| Plan list and detail: `roleUserCaps`, `roleCapsSummary`, `accessFeatures`, `unlimitedUsers` | `plans.service.ts` `formatPlan` | phase6a |
| Seeded Clinic / Hospital / Premium V2 limits | `prisma/seed.ts` | seed run |
| Hospitals: caps and features copied into `limits` on create; per-hospital overrides validated like a plan; saving the same plan keeps earlier overrides | `hospitals.service.ts` `buildLimits`, `assertLimitsFitModules`, `createHospital`, `changePlan` | v2gaps |
| Package preview on create | `GET /hospitals/type-defaults` (suggested plan with modules, users, caps, beds, branches, features, storage, SMS) | upgrade13 |
| `GET /hospitals/:id/entitlements` (modules, read-only modules, available roles, limits, caps, features, usage) | `hospitals.service.ts` `getHospitalEntitlements` | phase6a, v2gaps |
| `POST /hospitals/:id/entitlements/check`: `create_user`, `assign_module`, `enable_feature`, `grant_user_access`; every refusal audited | `hospitals.service.ts` `checkHospitalEntitlement` | phase6a, rules18, v2gaps |
| `HOSPITAL_NEAR_LIMIT` email at 90 % of users or a role cap, once a day per limit, audited | `hospitals.service.ts` `notifyNearLimit` | v2gaps |
| Upgrade / downgrade: new package applies at once; users and data kept; creation blocked until within limits; removed modules read-only (`limits.read_only_modules`) | `hospitals.service.ts` `changePlan`, `planDirection`, `updateModules` | phase6a, v2gaps |
| Module catalogue: `inspections`, `live_tracking` (→ marketing); extended billing and pharmacy descriptions; access features | `src/config/constants.ts` (`MODULE_CATALOGUE`, `ACCESS_FEATURES`, `FIXED_LOOKUPS.access_features`) | phase1, v2gaps |
| Role templates: V2 `capabilities` (receptionist billing + counter cash ledger; accounts verify + main cash ledger, deposits, payments, bank deposits; pharmacist in-house, OTC, stock entry; hospital_admin module access, custom roles, extra access, inspections; marketing manager live map, executives own tracking) and `requiresCouncilRegistration` | `src/config/roleTemplates.ts` (`ROLE_CAPABILITIES`, `CAPABILITY_DEFAULTS`), body schema `role-templates.service.ts`, migration `src/scripts/seedRoleTemplates.ts` | v2gaps (rule 17), rules18 |
| Clinical writing only with a council registration number (rule 15) | `src/utils/clinicalWriting.ts`, used by `grant_user_access`; staff import requires it for doctor, nurse, pharmacist | v2gaps, rules18 |
| Roles tab: custom roles and module-to-role mapping with out-of-package flags; Usage tab: users vs role caps; V2 onboarding items | `hospitals.service.ts` `getHospitalRoles`, `src/modules/hospitals/hospitalInsights.ts` | phase6a, rules18 |
| Masters: drug `manufacturer`, `pack_size`, `is_cosmetic`, `prescription_required`; optional schedule checked against active `drug_schedule` codes | `src/modules/masters/masters.schemas.ts`, `masters.service.ts` (`assertDrugSchedule`, import check) | phase4, v2gaps |
| Masters: `inspection_checklist` (with Items column in Excel, round-trips through export/import), `expenditure_category`, `drug_schedule`; seed rows | `masters.schemas.ts`, `masters.service.ts` (`parseChecklistItems`), `src/scripts/seedGlobalMasters.ts` | phase4, v2gaps |
| V2 lookups | `constants.ts` `FIXED_LOOKUPS` | phase4, v2gaps |
| V2 print, notification, in_app templates and `HOSPITAL_NEAR_LIMIT` | `src/scripts/templateCatalogue.ts` | phase5 |
| `hospital_defaults`: counter_billing, cash_ledger, pharmacy, inspections, live_tracking (lists of distinct values; schedule codes checked) | `src/config/hospitalDefaults.ts` | phase5 |
| Data import: drug_stock V2 columns (expired rows rejected, schedule optional); inspections_history; staff limit and cap checks using the hospital's limits, counting users plus earlier imported staff | `src/modules/imports/imports.service.ts` | phase6, rules18 |
| Dashboard: hospitals at a role cap, by package, inspections and live_tracking adoption, access features (per-hospital overrides counted), 90 % list with `suggestedPlan` | `src/modules/dashboard/dashboard.service.ts` | phase6, v2gaps |
| Support V2 categories | `constants.ts`, migration CHECK | phase6 |
| Docs | `docs/SUPERADMIN_FLOW.md` sections 6–7, `docs/openapi.yaml` (plans, entitlements) | — |

## Not done, or done differently

- **V2 enforcement is advisory.** This backend answers entitlement checks; the hospital backend must call `POST /entitlements/check` before creating users, mapping modules or granting extra access. No Super Admin endpoint creates hospital staff, so there is nothing else here to block.
- **Read-only modules.** This backend records and publishes them (`readOnlyModules`); blocking writes to that data is the hospital backend's job.
- **Usage figures** for users come from platform users plus completed staff imports until the hospital backend reports real counts (`getHospitalSideSummary`).
- **Duplicate template rows.** The V2 print, notification and in-app codes also exist under `PRINT_`, `NOTIF_` and `ALERT_` prefixes from an earlier pass. They are kept (system rows, possibly used by clients) rather than deleted.

- **Table count.** The database has 12 tables, not 11. `password_reset_requests` came from the earlier owner addition (migration `20261003000000`), not from this upgrade. The upgrade adds none.
- **Plan codes.** The sample plans keep the codes BASIC, STANDARD and PREMIUM so existing hospitals and invoices keep their plan. Only the names (Clinic, Hospital, Premium) and the modules change.
- **Earlier rows are kept.** The PRINT_* and NOTIF_/INAPP_* rows from the earlier phases are kept as system templates for existing clients, next to the section 7 codes. Earlier master rows (frequency dose patterns such as `1-0-1`, extra bed types) are also kept. They were updated to the new fields; SYR, INH and PATCH were deactivated, not deleted.
- **SMS and WhatsApp sending.** No sender is wired in, so send-test emails you the rendered message. SMS and WhatsApp templates ship with `PENDING_<CODE>` ids that must be replaced with the registered DLT or provider ids.
- **Hospital-side figures.** Branches, storage, duty roster and print review are only known to the hospital backend. Until it reports them through `getHospitalSideSummary()` (`hospitalInsights.ts:23`), they are 0 or `notConnected`. Departments, beds, prices and staff come from completed data imports.
- **Clinical access while suspended.** This is enforced by the hospital backend. This backend publishes `accessPolicy` and blocks only the Hospital Admin login.
