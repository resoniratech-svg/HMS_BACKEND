# Assumptions & Design Decisions

## 1. Authentication

- **Single users table** — both platform staff (`super_admin`, `support_engineer`, `platform_finance`) and hospital admins (`hospital_admin`) share the `users` table. Scope is determined by `hospital_id IS NULL` (platform staff) vs `hospital_id IS NOT NULL` (hospital admin). A CHECK constraint in the migration enforces this.
- **Anti-enumeration** — forgot-password always returns the same generic message whether or not the account exists. The email is shown masked (`r••••@gmail.com`). If the email cannot be sent (SMTP error), the error is logged but the user still sees the generic message.
- **Temporary password** — the old password continues to work until the temporary password is actually used to log in. This prevents a stranger from locking someone out by requesting password resets. When the temporary password is used, it becomes the account's current password (so the old one stops working) and `must_change_password` is set; the forced change then verifies against it. It cannot be used to log in a second time from the reset email because the reset slot is cleared.
- **Password change keeps the current session** — all *other* sessions are revoked (spec 3.4); the session that made the change stays signed in.
- **Suspended / terminated hospitals** — their `hospital_admin` users are refused at login and refresh (`HOSPITAL_SUSPENDED` / `HOSPITAL_TERMINATED`). Clinical access for admitted patients is the hospital backend's job (spec 5.4).
- **Rate limits by account** — the login and forgot-password per-account limits key on the email/mobile typed in the form. Limits are in-memory (one server process); use a shared store such as Redis when running several instances. They are disabled when `NODE_ENV=test`.
- **Mobile = temporary** — if a user enters a mobile number on the forgot-password screen, the temporary password is sent to their **registered email**, not SMS. SMS delivery is a future integration.

## 1a. Hospital admin forgot-password approval (owner's addition to spec 3.3)

- **Who:** only `hospital_admin` users. Super admins and platform staff keep the spec's instant temporary-password email, so the last super admin can never be locked out.
- **Flow:** the admin clicks "Forgot password" → a `pending` row is added to `password_reset_requests` (one pending per admin; asking again keeps the same one) and active super admins get the `PASSWORD_RESET_REQUESTED` email → the request shows on the Dashboard (card `pendingPasswordRequests`, list `passwordRequests`) and under `GET /password-requests` → a super admin **approves** (a temporary password is generated, emailed with `TEMP_PASSWORD`, and returned once in the response so it can be passed on by phone if the email does not arrive) or **rejects** with a reason (`PASSWORD_RESET_DECLINED` email) → the admin logs in with the temporary password and must set a new one.
- **Message:** the forgot-password reply is the same for every account and now adds "Hospital admin accounts receive it once the platform team approves the request", so it still reveals neither whether an account exists nor its role.
- **Safety:** the old password keeps working until the temporary one is used; the temporary password expires after the Security card's minutes; it is never stored in plain text or written to the audit log; the approve response is `Cache-Control: no-store`; two super admins cannot both decide one request. A deactivated admin cannot be approved. Unanswered requests expire after 72 hours (`PASSWORD_REQUEST_TTL_HOURS`), handled by the temp-password cleanup job.
- **Permissions:** new permission module `passwordRequests` — super_admin full; support_engineer and platform_finance none (they see neither the menu nor the dashboard items).
- **Database:** a 12th table, `password_reset_requests` (migration `20261003000000_password_reset_requests`). This deliberately goes beyond the spec's "exactly 11 tables", at the owner's request. A partial unique index allows only one pending request per admin.

## 2. Hospital Creation

- **SMTP must be configured and tested** before a hospital or platform user can be created. "Tested" means `POST /settings/smtp/test` succeeded since the SMTP host, port, user, password or from-email last changed (`smtp.last_tested`). The Dashboard returns a warning in `warnings[]` until then. Without SMTP, the admin's temporary password cannot be delivered, and the hospital would be locked out immediately.
- **One atomic transaction** — counter increment + hospital insert + admin user insert all happen inside a single Prisma transaction. The welcome email is sent **after** the transaction commits. If the email fails, the hospital and admin still exist; the super_admin must use "Resend login" to re-deliver credentials.
- **Hospital code** — format `HSP0001` (HSP + 4 zero-padded digits). The counter is stored in `platform_settings` under key `counters.hospital` and incremented with `SELECT ... FOR UPDATE` to prevent race conditions.
- **Subdomain** — enforced unique at the DB level with a partial unique index. Hospital portals will use `{subdomain}.yourhms.com`. The regex `^[a-z0-9]([a-z0-9-]*[a-z0-9])?$` is enforced both in Zod and as a PostgreSQL CHECK constraint.

- **Hospital detail usage** — `GET /hospitals/:id` returns `usage` (users, beds, branches, storage, SMS) as `{ used, limit }`. Only active users are counted here; beds, branches, storage and SMS usage live in the hospital backend and are `null` until it reports them.
- **Modules** — `PATCH /hospitals/:id/modules` takes `enabledModules`, or `{ resetToPlan: true }` for the "Reset to plan" button. Changing to a different plan replaces the enabled modules with the new plan's modules; overrides can be saved again afterwards. Saving limit overrides on a plan that has since been deactivated is allowed (the hospital is already on it).
- **Hospital admins** — `PATCH /hospitals/:id/admins/:userId/status` backs the "Deactivate" button (spec 5.3 lists the button but no endpoint). The last active admin cannot be deactivated; deactivation revokes the admin's sessions.
- **Editing** — the hospital email can be changed (must stay unique). The subdomain is fixed after creation because it is the hospital's portal address.

## 3. Status State Machine

Allowed transitions:
```
trial     → active (paid), suspended
active    → grace (auto, an invoice is overdue), suspended (manual)
grace     → active (paid), suspended (grace period over)
suspended → active (reactivated manually or payment received), terminated
terminated → (no further transitions)
```
- `reactivated` is a UI action that maps to setting `status = 'active'`.
- Grace period is `platform_settings.billing.grace_days` (default 7), counted from the day after the oldest overdue invoice's due date. Suspension after grace can be switched off with `billing.suspend_after_grace = false`.
- Termination requires the user to type the hospital's code (`HSP0001`) as a confirmation — this is `confirmCode` in the request body.

## 4. Billing

- **Invoice numbering** — format `INV/2026-27/0001` (financial year-aware). The counter resets each financial year. Financial year is April–March (Indian standard).
- **GST** — if the hospital is in the same state as the platform company (from `platform_settings.company.state`), CGST + SGST are applied at half rate each. Otherwise, IGST is applied at full rate. Default rate: 18%.
- **One payment per invoice** — only one `PAYMENT_RECEIVED` event is allowed per invoice. There is no partial payment concept in v1.
- **Razorpay webhook** — HMAC-SHA256 over the exact raw request body, compared in constant time, using `X-Razorpay-Signature` and the encrypted `payment_gateway.webhook_secret`. If no secret is configured the webhook is refused (503). The route has no auth middleware; gateway payments are recorded with no user (`created/updated_by` null).
- **Invoice defaults (spec 7.2)** — any of plan, billing cycle, period, amount, GST % and due date left out of `POST /invoices` is filled by the server: plan and cycle from the hospital, amount from the plan price, period continuing from the current subscription end (or today) for one cycle, GST % and payment terms from `billing` settings. A discount needs a reason and cannot exceed the amount. A changed amount is recorded in the audit row with `amountReason`.
- **Cancel** — only `draft` and `issued` invoices can be cancelled (lifecycle 7.4); overdue invoices must be paid.
- **Date-only columns** use the IST calendar date (stored as UTC midnight), so a hospital created at 00:30 IST gets that day's date.
- **Renewal generation** — `POST /invoices/generate-renewals` creates `draft` invoices for active and grace hospitals whose subscription ends, and trials that end, within N days (default 30). The new period starts the day after the current end. A hospital is skipped when a draft, issued, overdue or paid invoice already covers that day.
- **Emailing** — only issued, overdue or paid invoices can be emailed. The PDF prints amounts as "Rs." with Indian digit grouping, because pdfkit's built-in fonts have no ₹ glyph (embed a font such as Noto Sans to print ₹).

## 5. Global Masters

- **No hard delete** — master items can only be activated or deactivated. This preserves referential integrity in hospital records.
- **Code unique within type** — `(master_type, code)` is a composite unique key.
- **Excel import flow** — two-step: (1) `POST /masters/:type/import` validates rows and returns `{ validRows, failedRows, errors, cacheKey }`. (2) `POST /masters/:type/import/confirm` with the `cacheKey` applies the validated rows using `upsert` by `(type, code)`. Only rows the server validated can be confirmed, by the same user and type; the key works once and expires after 30 minutes. Duplicate codes within a file are rejected. The store is in memory (use Redis when running several instances).

## 6. Templates

- **10 system templates** (see `SYSTEM_TEMPLATE_CODES` constant) are seeded with `is_system = true`. These cannot be deactivated or deleted.
- **Variable syntax** — `{{variable_name}}` double-brace. All template variables are substituted server-side before sending.
- **Preview** — uses hard-coded sample values per template code (see `SAMPLE_VARIABLES` in `templates.service.ts`). Frontend can also pass custom `sampleValues` in the preview request body.

## 7. Support Tickets

- **Conversation stored as JSONB array** — messages are stored in `support_tickets.messages` as a JSONB array of `{ id, author_id, author_name, kind, text, attachments, created_at }`. This avoids a separate `ticket_messages` table.
- **SLA** — due dates: low=72h, medium=24h, high=8h, critical=2h, measured from ticket creation (recalculated if the priority changes). A ticket is breached when it is still open/in progress/waiting and past `sla_due_at`. The `ticket-sla` job adds a "SLA breached" system note once (that note is the flag; no extra column) and emails the assignee and super admins.
- **Support access** — stored as columns on the ticket. Flow: engineer requests (reason, 1–8 h) → hospital admin calls `POST /api/v1/hospital/support-access/:ticketId/decision` → on approval `access_expires_at = now + hours` → the `support-access-expiry` job sets `expired`. Only one open or active request per ticket. Every step is added to the ticket as a system internal note and audited. Enforcing read-only access inside the hospital's data is the hospital backend's job.
- **Masters import** — the template's own headers map to fields ("Name (Generic)", "GST %", "Brand Names" as a comma-separated list, …); values are normalised (schedule upper case, modality matched case-insensitively). Only known type fields are stored. List filters per type: diagnosis category/chapter; drug schedule/dosage_form/route; lab_test department/sample_type; radiology modality/body_part/contrast_required; department type. Export uses the template columns plus status, so it can be edited and re-imported.
- **Status emails** — `TICKET_UPDATE` is sent on every reply and every status change (not on internal notes).

## 7a. Data Import

- Lives in `src/modules/imports` (permissions follow the Support module). Upload `.xlsx` (max 10 MB, max 50,000 rows); every row is checked for required fields, formats (10-digit mobile, email, number, date, gender) and duplicates within the file.
- Valid rows are kept server-side (`uploads/imports/<id>.valid.json`) for the confirm step; errors are saved as an Excel file for `GET /imports/:id/errors`.
- Confirm runs in the background in batches of 500. The hospital-side tables (patients, staff, price list, stock) are **not** in this database — spec 14 allows only 11 tables — so each batch is handed to `deliverBatch()` in `imports.service.ts`, the hand-off point to the hospital backend. Today it logs the batch and counts it as imported.
- `POST /imports/:id/cancel` cancels an import that has not started (row action "Cancel" in spec 10.3).

## 8. Settings & Security

- **AES-256-GCM** — format `iv:authTag:ciphertext` (all hex). The 32-byte key is base64-encoded in `SETTINGS_ENCRYPTION_KEY`.
- **Secret masking** — `SECRET_FIELDS` in `constants.ts` defines which keys within each settings group are secrets. On read, these are replaced with `••••••••`. On write, if the incoming value starts with `•`, the existing encrypted value is preserved (user didn't change it).
- **SMTP required** — `isSmtpConfigured()` returns true only if SMTP is enabled, has `host` and `user`, and has `last_tested` set by a successful test.
- **Counters** — `PUT /settings/counters` is refused; numbers are changed only by the numbering service.
- **Uploads** — only `/uploads/logos` is public. Ticket attachments need a logged-in user with Support access; import files are never served directly.
- **CORS** — the variable is `CORS_ORIGINS` (spec 15.5); the older `CORS_ORIGIN` is still read if `CORS_ORIGINS` is not set.

## 8a. Audit Log

- `audit()` fills role, IP and user agent from the current request automatically. Rows written by background jobs (no request) get role `system`.
- Security events (`auth.*`) must be written or the action fails; other events are retried once, then logged.
- Secret fields (passwords, temporary passwords, tokens, API keys) are redacted in old/new values.
- Listing defaults to the last 7 days. `GET /audit-logs/export` returns CSV (max 50,000 rows, formula-safe cells).
- Audit ids are `bigserial`; the API returns them as strings.

## 8b. Background Jobs

- One file per job in `src/jobs/`, registered in `src/jobs/index.ts` on the spec 15.1 schedule (Asia/Kolkata). Run any job by hand with `npm run job -- <name>` (or `all`).
- Once-a-day emails (payment reminders, trial ending) check the audit log for today's send, so running a job twice does not email twice.
- Status-changing jobs use conditional updates, so a second run changes nothing.

## 8c. Settings cards

- Each card has its own schema (`src/modules/settings/settings.schemas.ts`) using the spec 11 field names. `PUT /settings/:key` takes a partial update; unknown fields and bad values are refused (400 with details); the response is the saved card with secrets masked.
- Secrets: sending back the masked value (`••••••••`) keeps the stored secret; any other value is encrypted.
- `last_tested` is set only by a successful "test" call and is cleared when connection details change. For SMTP this is what unblocks creating hospitals and users.
- Connection tests: SMTP sends a real email; Razorpay makes an authenticated read (`GET /v1/payments?count=1`) and checks the key matches the test/live mode; WhatsApp (provider `meta`) reads the phone number from the Cloud API; ABDM requests a gateway session token (`/gateway/v0.5/sessions` on dev/live — update `ABDM_SESSION_URLS` in `settings.service.ts` if NHA moves the gateway). SMS reports "not connected" because the provider API is not chosen yet.
- Security card values are used live: lockout, temporary-password expiry, access-token minutes, refresh-token days ("Remember me" stays 30 days) and password rules (min length, upper/lower/number/symbol). Defaults come from `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL_DAYS`.
- Platform card: `portal_base_domain` builds hospital portal links in welcome emails; support email/phone appear in suspension emails. Data retention years is stored for the purge process, which is outside this backend's jobs (spec 15.1 lists none).
- Company logo: `POST /settings/company/logo` (spec 11.2 has the field but no endpoint).

## 8d. Templates

- Values are HTML-escaped in email and print bodies (not in subjects or SMS), so user text such as ticket messages cannot inject markup.
- Variables are validated against the subject and body; if the list is left out it is taken from the `{{variables}}` used. System templates may only use their own variables (the code fills exactly those).
- SMS needs a DLT template ID; WhatsApp needs the provider's template name, stored in the same `dlt_template_id` column (the spec has no separate column); role templates must be a JSON object.
- Type and code cannot change after creation. "Send test" always goes to the logged-in user's email; SMS/WhatsApp tests need a connected provider. Preview fills unknown variables with `[name]` placeholders.

## 8e. Platform users

- List status `locked` = active with `locked_until` in the future (returned as `displayStatus`, filterable with `status=locked`).
- Email can be edited (unique across all users). Status, unlock, reset and logout-all work only on platform users (hospital admins are managed under Hospitals).
- Deactivation signs the user out everywhere. Reset password behaves like forgot password: the old password works until the temporary one is used. `emailSent` is returned so a failed email is visible.

## 9. Sequential Numbers

All sequential codes come from `allocateNumber(tx, kind)` in `src/utils/numbering.ts`, called inside the same transaction as the insert: the `counters` row is locked with `SELECT ... FOR UPDATE` until commit, and a failed insert rolls the increment back, so numbers never repeat and never skip (important for GST invoice series).

Invoice numbers use the `billing.invoice_prefix` setting and a financial-year counter (`counters.invoice['2026-27'] = N`); the financial year follows the IST calendar.

## 9a. Seed

- Safe to re-run: missing cards and fields are added, but existing values (SMTP, company, edited settings, counters) are never overwritten; system templates and plans are created only if missing, so portal edits survive.
- Older field names are converted (`grace_period_days` → `grace_days`, `live_mode` → `mode`, `sandbox` → `environment`, WhatsApp `api_key` → `access_token`), and module keys outside the catalogue on plans and hospitals are mapped (`inventory` → `store`, `tpa` → `insurance`, `payroll`/`hr` → `hr_payroll`, `crm` → `marketing`, `telemedicine` → `patient_app`, `analytics` → `reports`; `abdm` dropped).
- SMTP comes from `SEED_SMTP_*` (host, port, secure, user, password, from). When set, the first super admin's temporary password is also emailed.
- The seed and the app refuse to run without a valid 32-byte `SETTINGS_ENCRYPTION_KEY`.

## 9b. Uploads

- A file must have an allowed MIME type **and** a matching extension: logos PNG/JPG (2 MB), imports `.xlsx` (10 MB), ticket attachments images/xlsx/pdf/txt (5 MB each, max 5).

## 10. Out of Scope (v1)

- Hospital-side portals (Doctors, Nurses, Pharmacy, etc.)
- Multi-factor authentication (2FA) — security setting `require_2fa` is seeded as false
- SMS delivery (only email is implemented)
- Real-time notifications (WebSocket)
- S3/GCS storage (uploads go to local `uploads/` folder; swap the Multer `dest` in production)
- Razorpay order creation (webhook processing is implemented; order creation is left to the hospital portal)
- ABDM integration (stub endpoints only)
- SMS "Send test" reports "not connected" until an SMS provider is chosen (WhatsApp, Razorpay and ABDM tests are real)

## 11. Stack differences

- The project uses **Express 5** (spec says Express 4). Express 5 is the current release and the code relies on its async error handling; no spec behaviour depends on the major version.
