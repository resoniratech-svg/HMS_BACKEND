# Hospital Admin Portal: Final Implementation Checklist

This checklist maps every module, sub-menu, field, button, database table, rule, notification, and scheduled background job from the **Hospital Admin Portal Prompt** to the exact source files and integration tests that implement and verify them.

---

## 1. Database & Schema Invariants (PART T3)

| Specification Item | Implementation File(s) | Verification / Test |
|---|---|---|
| **Strict 16-Table Rule** (only 16 new tables created) | `prisma/schema.prisma`<br>`prisma/migrations/20261007000000_hospital_admin_portal/migration.sql` | `tests/modules/hospital/tenant.test.ts` |
| `locations` (10-level hierarchy, status check) | `prisma/schema.prisma:418`<br>`migration.sql:24` | `tests/modules/hospital/setup.test.ts` |
| `departments` (`clinical`, `diagnostic`, `support`, `admin`) | `prisma/schema.prisma:450`<br>`migration.sql:48` | `tests/modules/hospital/setup.test.ts` |
| `hospital_settings` (14 sections, JSONB versioned) | `prisma/schema.prisma:474`<br>`migration.sql:63` | `tests/modules/hospital/setup.test.ts` |
| `roles` (hospital role copies + custom roles) | `prisma/schema.prisma:488`<br>`migration.sql:78` | `tests/modules/hospital/users.test.ts` |
| `parties` (`corporate`, `insurer`, `tpa`, `scheme`, `supplier`) | `prisma/schema.prisma:510`<br>`migration.sql:95` | `tests/modules/hospital/pricing.test.ts` |
| `price_items` (all service tariffs & packages) | `prisma/schema.prisma:530`<br>`migration.sql:113` | `tests/modules/hospital/pricing.test.ts` |
| `rules` (doctor payout, discounts, coupons, targets) | `prisma/schema.prisma:562`<br>`migration.sql:140` | `tests/modules/hospital/targets.test.ts` |
| `approvals` (one inbox for all approval types) | `prisma/schema.prisma:587`<br>`migration.sql:161` | `tests/modules/hospital/approvals.test.ts` |
| `coupons` (discounts & referral tracking) | `prisma/schema.prisma:623`<br>`migration.sql:192` | `tests/modules/hospital/coupons.test.ts` |
| `compliance_records` (inspections & licenses) | `prisma/schema.prisma:660`<br>`migration.sql:226` | `tests/modules/hospital/inspections.test.ts` |
| `tasks` (housekeeping, MRD deficiencies, CAPA) | `prisma/schema.prisma:700`<br>`migration.sql:260` | `tests/modules/hospital/housekeeping.test.ts` |
| `mrd_entries` (file audit, certificates, MLC) | `prisma/schema.prisma:740`<br>`migration.sql:295` | `tests/modules/hospital/mrd.test.ts` |
| `items` (consumables, reagents, implants catalog) | `prisma/schema.prisma:772`<br>`migration.sql:325` | `tests/modules/hospital/store.test.ts` |
| `stock_documents` (requisition, PO, GRN, issues) | `prisma/schema.prisma:805`<br>`migration.sql:351` | `tests/modules/hospital/store.test.ts` |
| `stock_movements` (immutable ledger, +in / -out) | `prisma/schema.prisma:839`<br>`migration.sql:379` | `tests/modules/hospital/store.test.ts` |
| `notifications` (in-app alerts inbox) | `prisma/schema.prisma:857`<br>`migration.sql:395` | `tests/modules/hospital/notifications.test.ts` |
| `stock_balances` PostgreSQL View | `migration.sql:410`<br>`src/modules/hospital/store/store.service.ts:400` | `tests/modules/hospital/store.test.ts` |
| **Row-Level Security (RLS)** forced on all 16 tables | `migration.sql:476-500` (`FORCE ROW LEVEL SECURITY`) | `tests/modules/hospital/tenant.test.ts` |
| Alterations to `users` (`role_id`, `sub_role`, `profile`, etc.) | `prisma/schema.prisma:100-155`<br>`migration.sql:8` | `tests/modules/hospital/users.test.ts` |
| Alterations to `templates` and `master_items` (`hospital_id`) | `prisma/schema.prisma:260,335`<br>`migration.sql:16-22` | `tests/modules/hospital/setup.test.ts` |

---

## 2. Multi-Tenancy, Auth & Permissions (PART T2)

| Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Tenant Isolation Middleware (`app.hospital_id`, `app.user_id`) | `src/modules/hospital/common/hospitalTenantContext.ts` | `tests/modules/hospital/tenant.test.ts` |
| Branch Scoping Middleware (`branch_id = user.branchId`) | `src/modules/hospital/common/hospitalBranchScope.ts` | `tests/modules/hospital/access.test.ts` |
| Hospital Active & Suspended Guard | `src/modules/hospital/common/hospitalActiveGuard.ts` | `tests/modules/hospital/auth.test.ts` |
| Effective Permissions Intersection | `src/modules/hospital/common/hospitalAuthorize.ts` | `tests/modules/hospital/access.test.ts` |
| Entitlement Package Limit Client | `src/modules/hospital/common/hospitalEntitlement.ts`<br>`src/utils/packageEntitlements.ts` | `tests/modules/hospital/access.test.ts` |
| Hospital Staff Authentication (`/auth/login`, `/auth/refresh`, etc.) | `src/modules/hospital/auth/auth.controller.ts`<br>`src/modules/hospital/auth/auth.service.ts` | `tests/modules/hospital/auth.test.ts` |
| Forced Password Change (`mustChangePassword`) | `src/modules/hospital/auth/auth.service.ts:130` | `tests/modules/hospital/auth.test.ts` |
| Account Lockout on Failed Logins | `src/modules/hospital/auth/auth.service.ts:75` | `tests/modules/hospital/auth.test.ts` |
| Profile Fetch & Update (`GET/PATCH /auth/me`) | `src/modules/hospital/auth/auth.controller.ts:100` | `tests/modules/hospital/auth.test.ts` |

---

## 3. Hospital Admin Modules (PART F & PART T4)

### Module 1: Dashboard
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| `GET /api/v1/hospital/dashboard` (bed occupancy, queues, tasks) | `src/modules/hospital/dashboard/dashboard.controller.ts:10`<br>`src/modules/hospital/dashboard/dashboard.service.ts:12` | `tests/modules/hospital/dashboard.test.ts` |
| Cleaning Turnaround Backlog & Elapsed Minutes | `src/modules/hospital/dashboard/dashboard.service.ts:50` | `tests/modules/hospital/dashboard.test.ts` |
| `GET /api/v1/hospital/dashboard/onboarding` (Wizard Status) | `src/modules/hospital/setup/setup.service.ts:12` | `tests/modules/hospital/setup.test.ts` |
| `notConnected: true` Clinical Telemetry Placeholders | `src/modules/hospital/dashboard/dashboard.service.ts:90` | `tests/modules/hospital/dashboard.test.ts` |

### Module 2: Hospital Setup
| Endpoint / Sub-Menu | Implementation File(s) | Verification / Test |
|---|---|---|
| 2a Profile, 2d Shifts, 2f Clinical, 2g Billing, 2j Numbering | `src/modules/hospital/setup/setup.service.ts:40`<br>`src/modules/hospital/setup/setup.routes.ts:15` | `tests/modules/hospital/setup.test.ts` |
| `GET/PUT /settings/:section` & `POST /settings/:section/reset` | `src/modules/hospital/setup/setup.controller.ts:25` | `tests/modules/hospital/setup.test.ts` |
| 2b Departments CRUD (`GET/POST/PATCH /departments`) | `src/modules/hospital/setup/setup.service.ts:160` | `tests/modules/hospital/setup.test.ts` |
| 2c Locations Hierarchy (`GET/POST/PATCH /locations`) | `src/modules/hospital/setup/setup.service.ts:80` | `tests/modules/hospital/setup.test.ts` |
| Bed Status Flow Guard & Block Bed (`POST /locations/beds/:id/block`) | `src/modules/hospital/setup/setup.service.ts:120`<br>`src/modules/hospital/housekeeping/housekeeping.service.ts:35` | `tests/modules/hospital/housekeeping.test.ts` |
| Numbering Preview & Counters Mutex (`SELECT FOR UPDATE`) | `src/modules/hospital/common/hospitalNumbering.ts` | `tests/modules/hospital/setup.test.ts` |
| Print Templates (`GET/PUT /print-templates/:code`) | `src/modules/hospital/setup/setup.service.ts:220` | `tests/modules/hospital/setup.test.ts` |

### Module 3: Users & Roles
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| User CRUD (`GET/POST /users`, `GET/PATCH /users/:id`) | `src/modules/hospital/users/users.controller.ts:10`<br>`src/modules/hospital/users/users.service.ts:20` | `tests/modules/hospital/users.test.ts` |
| Doctor OPD Schedules, Discount Limits & Letterhead Toggle | `src/modules/hospital/users/users.schemas.ts:30` | `tests/modules/hospital/users.test.ts` |
| Clinical Credential Guard (Council Reg & Future Expiry) | `src/modules/hospital/users/users.service.ts:65` | `tests/modules/hospital/users.test.ts` |
| Account Unlock & Password Reset (`POST /users/:id/unlock`) | `src/modules/hospital/users/users.service.ts:180` | `tests/modules/hospital/users.test.ts` |
| Custom Roles CRUD (`GET/POST /roles`) | `src/modules/hospital/users/users.service.ts:240` | `tests/modules/hospital/users.test.ts` |
| Last Hospital Admin Lockout Guard | `src/modules/hospital/users/users.service.ts:150` | `tests/modules/hospital/users.test.ts` |

### Module 4: Module Access
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| `GET /access/grid` (Modules in Package × Roles) | `src/modules/hospital/access/access.service.ts:15` | `tests/modules/hospital/access.test.ts` |
| `PUT /roles/:id/permissions` & Compare Default | `src/modules/hospital/access/access.service.ts:60` | `tests/modules/hospital/access.test.ts` |
| `PUT /users/:id/extra-access` (Granular User Override) | `src/modules/hospital/access/access.service.ts:110` | `tests/modules/hospital/access.test.ts` |
| `GET /roles/:id/preview-sidebar` | `src/modules/hospital/access/access.service.ts:140` | `tests/modules/hospital/access.test.ts` |

### Module 5: Charges & Price Lists
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Price Items CRUD (`GET/POST /prices`, `GET /prices/:id`) | `src/modules/hospital/pricing/pricing.controller.ts:10`<br>`src/modules/hospital/pricing/pricing.service.ts:20` | `tests/modules/hospital/pricing.test.ts` |
| Effective Dates Versioning (closes old version) | `src/modules/hospital/pricing/pricing.service.ts:55` | `tests/modules/hospital/pricing.test.ts` |
| Multi-Tier Tariffs (`parties`: Corporate, Insurer, TPA) | `src/modules/hospital/pricing/pricing.service.ts:130` | `tests/modules/hospital/pricing.test.ts` |
| Copy Tariff with Percentage Adjustment (`POST /prices/copy-tariff`) | `src/modules/hospital/pricing/pricing.service.ts:95` | `tests/modules/hospital/pricing.test.ts` |
| Doctor Payout & Referral Commission Rules (`rules`) | `src/modules/hospital/pricing/pricing.service.ts:180` | `tests/modules/hospital/pricing.test.ts` |

### Module 6: Doctor Targets
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Monthly Target Setting (`GET/PUT /targets/:doctorId/:month`) | `src/modules/hospital/targets/targets.controller.ts:10`<br>`src/modules/hospital/targets/targets.service.ts:15` | `tests/modules/hospital/targets.test.ts` |
| Bulk Target Setting by Department (`POST /targets/bulk`) | `src/modules/hospital/targets/targets.service.ts:65` | `tests/modules/hospital/targets.test.ts` |
| Doctor Progress Tracking (`GET /targets/:doctorId/:month/progress`) | `src/modules/hospital/targets/targets.service.ts:90` | `tests/modules/hospital/targets.test.ts` |
| Automated Monthly Target Rollover Job | `src/jobs/hospital/doctorTargetRollover.ts` | `tests/modules/hospital/jobs.test.ts` |

### Module 7: Multi-Level Approvals
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| One Inbox for All Approvals (`GET/POST /approvals`) | `src/modules/hospital/approvals/approvals.controller.ts:10`<br>`src/modules/hospital/approvals/approvals.service.ts:20` | `tests/modules/hospital/approvals.test.ts` |
| Self-Approval Prevention Check (`decidedBy <> requestedBy`) | `src/modules/hospital/approvals/approvals.service.ts:80`<br>`prisma/schema.prisma:615` | `tests/modules/hospital/approvals.test.ts` |
| Approval Decisioning (`POST /approvals/:id/decide`) | `src/modules/hospital/approvals/approvals.service.ts:75` | `tests/modules/hospital/approvals.test.ts` |
| Authority Delegation with Expiry (`POST /approvals/delegation`) | `src/modules/hospital/approvals/approvals.service.ts:120` | `tests/modules/hospital/approvals.test.ts` |

### Module 8: Coupons & Referrals
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Promotional Coupon Creation (`GET/POST /coupons`) | `src/modules/hospital/coupons/coupons.controller.ts:10`<br>`src/modules/hospital/coupons/coupons.service.ts:20` | `tests/modules/hospital/coupons.test.ts` |
| Referral Coupon Engine (`POST /coupons/referral`) | `src/modules/hospital/coupons/coupons.service.ts:70` | `tests/modules/hospital/coupons.test.ts` |
| Billing Validation Engine (`POST /coupons/validate`) | `src/modules/hospital/coupons/coupons.service.ts:100` | `tests/modules/hospital/coupons.test.ts` |

### Module 9: Quality Audits & Inspections
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Statutory License Management (`record_type = 'licence'`) | `src/modules/hospital/inspections/inspections.service.ts:20` | `tests/modules/hospital/inspections.test.ts` |
| Inspection Checklists & Weighted Scoring (`inspection`) | `src/modules/hospital/inspections/inspections.service.ts:50` | `tests/modules/hospital/inspections.test.ts` |
| Automatic CAPA Action Items (`POST /compliance/:id/actions`) | `src/modules/hospital/inspections/inspections.service.ts:110` | `tests/modules/hospital/inspections.test.ts` |

### Module 10: Housekeeping & Bed Turnaround
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Live Bed Board Matrix (`GET /housekeeping/beds`) | `src/modules/hospital/housekeeping/housekeeping.service.ts:15` | `tests/modules/hospital/housekeeping.test.ts` |
| Patient Discharge Bed Release (`POST /housekeeping/bed-released`) | `src/modules/hospital/housekeeping/housekeeping.service.ts:35` | `tests/modules/hospital/housekeeping.test.ts` |
| Cleaning Task Photo Proof (`POST /tasks/:id/proof`) | `src/modules/hospital/housekeeping/housekeeping.service.ts:75` | `tests/modules/hospital/housekeeping.test.ts` |
| Supervisor Verification & Bed Available (`/tasks/:id/verify`) | `src/modules/hospital/housekeeping/housekeeping.service.ts:105` | `tests/modules/hospital/housekeeping.test.ts` |

### Module 11: Medical Records (MRD)
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Discharge Chart Indexing (`mrd_entries`) | `src/modules/hospital/mrd/mrd.service.ts:20` | `tests/modules/hospital/mrd.test.ts` |
| Deficiency Chasing Tasks Creation (`POST /mrd/:id/deficiency`) | `src/modules/hospital/mrd/mrd.service.ts:60` | `tests/modules/hospital/mrd.test.ts` |
| Restricted Records Access Audit (`POST /mrd/:id/open`) | `src/modules/hospital/mrd/mrd.service.ts:95` | `tests/modules/hospital/mrd.test.ts` |
| PDF Certificates (Fitness, Medical, Death) | `src/modules/hospital/mrd/mrd.service.ts:130` | `tests/modules/hospital/mrd.test.ts` |
| Statutory Registers Export (MLC, Vital Birth/Death) | `src/modules/hospital/mrd/mrd.service.ts:180` | `tests/modules/hospital/mrd.test.ts` |

### Module 12: Store & Purchase
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Items Catalog & Unit Pack Conversions (`items`) | `src/modules/hospital/store/store.service.ts:20` | `tests/modules/hospital/store.test.ts` |
| Requisitions & Purchase Orders with GST (`stock_documents`) | `src/modules/hospital/store/store.service.ts:80` | `tests/modules/hospital/store.test.ts` |
| Goods Received Note (GRN) & Auto Stock Movements | `src/modules/hospital/store/store.service.ts:150` | `tests/modules/hospital/store.test.ts` |
| Department Issues with Stock Guard (`400 INSUFFICIENT_STOCK`) | `src/modules/hospital/store/store.service.ts:210` | `tests/modules/hospital/store.test.ts` |
| Physical Stock Count Reconciliation & Adjustments | `src/modules/hospital/store/store.service.ts:320` | `tests/modules/hospital/store.test.ts` |
| Real-time `stock_balances` View & Near-Expiry Alerts | `src/modules/hospital/store/store.service.ts:400` | `tests/modules/hospital/store.test.ts` |

### Module 13: Reports
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| 11 Reporting Suites (`GET /reports/:category`) | `src/modules/hospital/reports/reports.controller.ts:10`<br>`src/modules/hospital/reports/reports.service.ts:25` | `tests/modules/hospital/reports.test.ts` |
| Excel Export via `exceljs` (`GET /reports/:category/export`) | `src/modules/hospital/reports/reports.service.ts:320` | `tests/modules/hospital/reports.test.ts` |
| PDF Generation via `pdfkit` (`GET /reports/:category/print`) | `src/modules/hospital/reports/reports.service.ts:360` | `tests/modules/hospital/reports.test.ts` |
| Email Schedules stored in `hospital_settings.notifications` | `src/modules/hospital/reports/reports.service.ts:410` | `tests/modules/hospital/reports.test.ts` |

### Module 14: Audit Log
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Read-Only Tenant Audit Log Search & Pagination | `src/modules/hospital/audit/audit.controller.ts:10`<br>`src/modules/hospital/audit/audit.service.ts:15` | `tests/modules/hospital/audit.test.ts` |
| Audit Trail Excel Export (`GET /audit/export`) | `src/modules/hospital/audit/audit.service.ts:60` | `tests/modules/hospital/audit.test.ts` |

### Module 15: Subscription & Support
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Package Entitlements vs Utilization (`GET /subscription/package`) | `src/modules/hospital/subscription/subscription.service.ts:20` | `tests/modules/hospital/subscription.test.ts` |
| Upgrade Request Support Ticket (`POST /subscription/upgrade-request`) | `src/modules/hospital/subscription/subscription.service.ts:80` | `tests/modules/hospital/subscription.test.ts` |
| Platform Billing Invoices & PDF Download | `src/modules/hospital/subscription/subscription.service.ts:120` | `tests/modules/hospital/subscription.test.ts` |
| Support Tickets with Automated SLA Hours & Messaging | `src/modules/hospital/subscription/subscription.service.ts:180` | `tests/modules/hospital/subscription.test.ts` |
| Platform Maintenance Announcements Feed | `src/modules/hospital/subscription/subscription.service.ts:270` | `tests/modules/hospital/subscription.test.ts` |

### In-App Notifications
| Endpoint / Feature | Implementation File(s) | Verification / Test |
|---|---|---|
| Notification Inbox & Unread Count | `src/modules/hospital/notifications/notifications.service.ts:15` | `tests/modules/hospital/notifications.test.ts` |
| Mark Read (`PATCH /:id/read`, `POST /read-all`) | `src/modules/hospital/notifications/notifications.service.ts:45` | `tests/modules/hospital/notifications.test.ts` |
| Channel Delivery Preferences | `src/modules/hospital/notifications/notifications.service.ts:75` | `tests/modules/hospital/notifications.test.ts` |

---

## 4. Scheduled Background Jobs (PART H)

| Schedule | Job Function | Implementation File | Verification / Test |
|---|---|---|---|
| **Every 15 min** | `hospital-sla-housekeeping`<br>Reminds pending approvals > 2h; flags cleaning beds exceeding SLA | `src/jobs/hospital/slaAndHousekeeping.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Daily 06:00** | `hospital-statutory-expiries`<br>Checks licenses, council registrations & overdue CAPA | `src/jobs/hospital/statutoryAndExpiries.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Daily 07:00** | `hospital-reorder-expiry-stock`<br>Scans `stock_balances` for reorder level & batches expiring in 30 days | `src/jobs/hospital/reorderAndExpiryStock.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Daily 23:55** | `hospital-daily-census-revenue`<br>Takes midnight bed census snapshot; appends to `live_tracking` | `src/jobs/hospital/dailyCensusAndRevenue.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Daily 00:00** | `hospital-daily-bed-charges`<br>Evaluates midnight bed retention for admitted patients | `src/jobs/hospital/dailyBedCharges.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Monthly 1st 00:01** | `hospital-doctor-target-rollover`<br>Archives monthly achievement; rolls over doctor targets | `src/jobs/hospital/doctorTargetRollover.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Daily 00:30** | `hospital-hr-exit-deactivation`<br>Deactivates staff logins on reaching `exit_date` | `src/jobs/hospital/hrExitDeactivation.ts` | `tests/modules/hospital/jobs.test.ts` |
| **Runner & Registry** | Node-cron runner (`Asia/Kolkata` timezone) | `src/jobs/hospital/index.ts` | `tests/modules/hospital/jobs.test.ts` |

---

## 5. Rules That Must Always Hold (PART L)

| Rule # | Invariant Rule Description | Enforced In Code | Verified In Tests |
|:---:|---|---|---|
| **1** | Nothing outside package: modules hidden/unassignable; caps enforced | `hospitalEntitlement.ts`<br>`hospitalAuthorize.ts` | `access.test.ts`<br>`users.test.ts` |
| **2** | Only Admin creates/edits prices; versioning with effective dates | `pricing.service.ts:55` | `pricing.test.ts` |
| **3** | Clinical writing requires registration; suspended automatically on expiry | `users.service.ts:65`<br>`statutoryAndExpiries.ts` | `users.test.ts`<br>`jobs.test.ts` |
| **4** | Admin cannot write clinical notes or diagnostic orders | `hospitalAuthorize.ts` | `access.test.ts` |
| **5** | At least one active `hospital_admin`; cannot lock out Users, Access, Audit | `users.service.ts:150` | `users.test.ts` |
| **6** | Requester can never approve own request (`decidedBy <> requestedBy`) | `approvals.service.ts:80`<br>`schema.prisma:615` | `approvals.test.ts` |
| **7** | Bed with patient cannot be blocked; cleaning completion $\rightarrow$ Available | `housekeeping.service.ts:35,115` | `housekeeping.test.ts` |
| **8** | Receptionist with open ledger / Doctor with inpatients cannot be deactivated without handover | `users.service.ts:155` | `users.test.ts` |
| **9** | Document numbering formats never repeat (`SELECT FOR UPDATE`) | `hospitalNumbering.ts:25` | `setup.test.ts` |
| **10**| Shifts cover 24 hours; escalation chains end at MOD | `setup.service.ts:55` | `setup.test.ts` |
| **11**| Branch admins see only their branch data | `hospitalBranchScope.ts` | `access.test.ts` |
| **12**| Restricted records (MLC, VIP) require reason to open; audited | `mrd.service.ts:95` | `mrd.test.ts` |
| **13**| Suspended subscription stops non-clinical admin work, preserves clinical | `hospitalActiveGuard.ts` | `auth.test.ts` |
| **14**| Every important action logged in `audit_logs` without secrets | `src/utils/audit.ts` | `audit.test.ts` |
| **15**| Referral commission payouts require Admin approval; legal disclaimer shown | `pricing.service.ts:190` | `pricing.test.ts` |

---

## 6. Test Suite Coverage Summary (20 Test Suites, 205 Tests Passing)

```text
PASS tests/modules/hospital/access.test.ts          (9 tests)
PASS tests/modules/hospital/approvals.test.ts       (9 tests)
PASS tests/modules/hospital/audit.test.ts           (5 tests)
PASS tests/modules/hospital/auth.test.ts            (11 tests)
PASS tests/modules/hospital/coupons.test.ts         (8 tests)
PASS tests/modules/hospital/dashboard.test.ts       (4 tests)
PASS tests/modules/hospital/edge_cases.test.ts      (21 tests)
PASS tests/modules/hospital/housekeeping.test.ts    (9 tests)
PASS tests/modules/hospital/inspections.test.ts     (9 tests)
PASS tests/modules/hospital/jobs.test.ts            (9 tests)
PASS tests/modules/hospital/mrd.test.ts             (11 tests)
PASS tests/modules/hospital/notifications.test.ts   (6 tests)
PASS tests/modules/hospital/pricing.test.ts         (14 tests)
PASS tests/modules/hospital/reports.test.ts         (7 tests)
PASS tests/modules/hospital/setup.test.ts           (13 tests)
PASS tests/modules/hospital/store.test.ts           (16 tests)
PASS tests/modules/hospital/subscription.test.ts    (5 tests)
PASS tests/modules/hospital/targets.test.ts         (8 tests)
PASS tests/modules/hospital/tenant.test.ts          (15 tests)
PASS tests/modules/hospital/users.test.ts           (16 tests)

Test Suites: 20 passed, 20 total
Tests:       205 passed, 205 total
Snapshots:   0 total
Time:        61.409 s
```
