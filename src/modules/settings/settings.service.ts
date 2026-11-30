import path from 'path';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { encryptSecret, decryptSecret, isEncrypted, maskSecret } from '../../utils/crypto';
import { testSmtpConnection } from '../../utils/mailer';
import { SECRET_FIELDS, SETTINGS_KEYS } from '../../config/constants';
import { settingsSchemaFor } from './settings.schemas';
import { HospitalDefaultsSchema, FACTORY_HOSPITAL_DEFAULTS, deepMerge, type HospitalDefaults } from '../../config/hospitalDefaults';

// ─── Get settings (secrets masked) ───────────────────────────────────────────
export async function getSettings(key?: string) {
  if (key) {
    const effectiveKey = key.replace(/-/g, '_');
    if (!(SETTINGS_KEYS as readonly string[]).includes(effectiveKey)) {
      throw Object.assign(new Error(`Invalid settings key: ${key}`), { status: 404, code: 'NOT_FOUND' });
    }
    if (effectiveKey === 'hospital_defaults') {
      return { key: effectiveKey, value: await getHospitalDefaults() };
    }
    const setting = await prisma.platformSetting.findUnique({ where: { key: effectiveKey } });
    if (!setting) {
      return { key: effectiveKey, value: {} };
    }
    return { key: setting.key, value: maskSecretFields(effectiveKey, setting.value as Record<string, unknown>) };
  }

  const all = await prisma.platformSetting.findMany();
  const hd = await getHospitalDefaults();
  const result = all.map((s) => ({
    key: s.key,
    value: s.key === 'hospital_defaults' ? hd : maskSecretFields(s.key, s.value as Record<string, unknown>),
  }));

  // Ensure hospital_defaults is present in all settings if not yet saved
  if (!result.some((s) => s.key === 'hospital_defaults')) {
    result.push({ key: 'hospital_defaults', value: hd });
  }

  return result;
}

function maskSecretFields(key: string, value: Record<string, unknown>): Record<string, unknown> {
  const secretFields = SECRET_FIELDS[key] ?? [];
  const result = { ...value };
  for (const field of secretFields) {
    if (result[field]) result[field] = maskSecret(String(result[field]));
  }
  return result;
}

function normalizeSettingsPayload(key: string, input: Record<string, unknown>): Record<string, unknown> {
  if (!input || typeof input !== 'object') return input;
  const result: Record<string, unknown> = { ...input };

  const commonMap: Record<string, Record<string, string>> = {
    company: {
      companyName: 'company_name',
      legalName: 'legal_name',
      taxGstin: 'gstin',
      tax_gstin: 'gstin',
      billingAddress: 'address',
      billing_address: 'address',
      supportEmail: 'email',
      support_email: 'email',
      supportPhone: 'phone',
      support_phone: 'phone',
      pinCode: 'pincode',
      logoUrl: 'logo_url',
      bankDetails: 'bank_details',
    },
    smtp: {
      pass: 'password',
      fromName: 'from_name',
      fromEmail: 'from_email',
      replyTo: 'reply_to',
    },
    sms: {
      apiKey: 'api_key',
      senderId: 'sender_id',
      dltEntityId: 'dlt_entity_id',
    },
    whatsapp: {
      phoneNumberId: 'phone_number_id',
      accessToken: 'access_token',
      businessAccountId: 'business_account_id',
    },
    payment_gateway: {
      keyId: 'key_id',
      keySecret: 'key_secret',
      webhookSecret: 'webhook_secret',
    },
    abdm: {
      clientId: 'client_id',
      clientSecret: 'client_secret',
      callbackUrl: 'callback_url',
    },
    billing: {
      invoicePrefix: 'invoice_prefix',
      gstPercent: 'gst_percent',
      paymentTermsDays: 'payment_terms_days',
      graceDays: 'grace_days',
      suspendAfterGrace: 'suspend_after_grace',
      reminderDaysBeforeDue: 'reminder_days_before_due',
      reminderDaysAfterDue: 'reminder_days_after_due',
    },
    platform: {
      portalBaseDomain: 'portal_base_domain',
      supportEmail: 'support_email',
      supportPhone: 'support_phone',
      dataRetentionYears: 'data_retention_years',
    },
    security: {
      tempPasswordExpiryMinutes: 'temp_password_expiry_minutes',
      maxFailedLogins: 'max_failed_logins',
      lockMinutes: 'lock_minutes',
      accessTokenTtlMinutes: 'access_token_ttl_minutes',
      refreshTokenTtlDays: 'refresh_token_ttl_days',
      passwordMinLength: 'password_min_length',
      passwordRequireUpper: 'password_require_upper',
      passwordRequireLower: 'password_require_lower',
      passwordRequireNumber: 'password_require_number',
      passwordRequireSymbol: 'password_require_symbol',
    },
  };

  const keyMap = commonMap[key];
  if (keyMap) {
    for (const [alias, target] of Object.entries(keyMap)) {
      if (alias in result) {
        if (!(target in result)) {
          result[target] = result[alias];
        }
        delete result[alias];
      }
    }
  }

  return result;
}

// ─── Update settings ──────────────────────────────────────────────────────────
export async function updateSettings(key: string, value: Record<string, unknown>, actorId: string) {
  const effectiveKey = key.replace(/-/g, '_');
  if (!(SETTINGS_KEYS as readonly string[]).includes(effectiveKey)) {
    throw Object.assign(new Error(`Invalid settings key: ${key}`), { status: 400, code: 'INVALID_KEY' });
  }
  // Number counters are maintained only by the numbering service (spec 14.2)
  if (effectiveKey === 'counters') {
    throw Object.assign(new Error('Counters cannot be edited'), { status: 400, code: 'INVALID_KEY' });
  }
  if (effectiveKey === 'hospital_defaults') return updateHospitalDefaults(value, actorId);
  const normalizedValue = normalizeSettingsPayload(effectiveKey, value);
  const schema = settingsSchemaFor(effectiveKey);
  const parsed = schema?.safeParse(normalizedValue);
  if (!schema || !parsed?.success) {
    throw Object.assign(new Error('Validation failed'), {
      status: 400, code: 'VALIDATION_ERROR',
      details: parsed && !parsed.success ? parsed.error.flatten() : undefined,
    });
  }
  const incoming = parsed.data as Record<string, unknown>;

  const existing = await prisma.platformSetting.findUnique({ where: { key: effectiveKey } });
  const existingValue = (existing?.value ?? {}) as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...existingValue, ...incoming };

  // Secrets: a masked value (••••) keeps the stored secret; anything else is encrypted
  for (const field of SECRET_FIELDS[effectiveKey] ?? []) {
    if (!(field in incoming)) continue;
    const v = String(incoming[field] ?? '');
    if (v.startsWith('•')) merged[field] = existingValue[field];
    else merged[field] = v && !isEncrypted(v) ? encryptSecret(v) : v;
  }

  // last_tested is set only by a successful test, never by the client. Changing connection
  // details means the integration must be tested again.
  delete merged.last_tested;
  const connectionFields = Object.keys(incoming).filter((f) => f !== 'enabled' && f !== 'provider' && f !== 'from_name' && f !== 'reply_to');
  const changed = connectionFields.some((f) => JSON.stringify(merged[f]) !== JSON.stringify(existingValue[f]));
  if (!changed && existingValue.last_tested) merged.last_tested = existingValue.last_tested;

  const jsonMerged = merged as import('@prisma/client').Prisma.InputJsonValue;
  await prisma.platformSetting.upsert({
    where: { key: effectiveKey },
    create: { key: effectiveKey, value: jsonMerged, updatedBy: actorId },
    update: { value: jsonMerged, updatedBy: actorId },
  });

  await audit({
    userId: actorId, action: `settings.update.${effectiveKey}`, module: 'settings', entityId: effectiveKey,
    oldValues: maskSecretFields(effectiveKey, existingValue), // never log secrets
    newValues: maskSecretFields(effectiveKey, incoming),
  });
  return { key: effectiveKey, value: maskSecretFields(effectiveKey, merged) };
}

// ─── Hospital defaults (section 8) ────────────────────────────────────────────
// Current value: the saved row, else factory. Used when a hospital is created.
export async function getHospitalDefaults(): Promise<HospitalDefaults> {
  const row = await prisma.platformSetting.findUnique({ where: { key: 'hospital_defaults' } });
  const parsed = HospitalDefaultsSchema.safeParse(deepMerge(FACTORY_HOSPITAL_DEFAULTS, row?.value));
  return parsed.success ? parsed.data : FACTORY_HOSPITAL_DEFAULTS;
}

async function saveHospitalDefaults(value: HospitalDefaults, oldValue: HospitalDefaults, actorId: string, action: string) {
  const json = value as unknown as import('@prisma/client').Prisma.InputJsonValue;
  await prisma.platformSetting.upsert({
    where: { key: 'hospital_defaults' },
    create: { key: 'hospital_defaults', value: json, updatedBy: actorId },
    update: { value: json, updatedBy: actorId },
  });
  await audit({
    userId: actorId, action, module: 'settings', entityId: 'hospital_defaults',
    oldValues: oldValue as unknown as Record<string, unknown>, newValues: value as unknown as Record<string, unknown>,
  });
  return { key: 'hospital_defaults', value };
}

function normalizeHospitalDefaultsPatch(patch: Record<string, unknown>): Record<string, unknown> {
  if (!patch || typeof patch !== 'object') return patch;
  const copy = JSON.parse(JSON.stringify(patch));
  if (copy.live_tracking && typeof copy.live_tracking === 'object') {
    if ('duty_hours_only' in copy.live_tracking && !('only_during_duty' in copy.live_tracking)) {
      copy.live_tracking.only_during_duty = Boolean(copy.live_tracking.duty_hours_only);
    }
    if ('ping_interval_seconds' in copy.live_tracking && !('update_interval_minutes' in copy.live_tracking)) {
      copy.live_tracking.update_interval_minutes = Math.max(1, Math.min(60, Math.round(Number(copy.live_tracking.ping_interval_seconds) / 60) || 1));
    }
  }
  return copy;
}

// PUT: partial body deep-merged into the current value; the merged result must pass the full schema.
// Existing hospitals keep their own hospitals.config (rule 8).
async function updateHospitalDefaults(patch: Record<string, unknown>, actorId: string) {
  const current = await getHospitalDefaults();
  const normalizedPatch = normalizeHospitalDefaultsPatch(patch);
  const parsed = HospitalDefaultsSchema.safeParse(deepMerge(current, normalizedPatch));
  if (!parsed.success) {
    throw Object.assign(new Error('Validation failed'), { status: 400, code: 'VALIDATION_ERROR', details: parsed.error.flatten() });
  }
  return saveHospitalDefaults(parsed.data, current, actorId, 'settings.update.hospital_defaults');
}

export async function resetHospitalDefaults(actorId: string) {
  const current = await getHospitalDefaults();
  return saveHospitalDefaults(structuredClone(FACTORY_HOSPITAL_DEFAULTS), current, actorId, 'settings.reset.hospital_defaults');
}

// Company logo (spec 11.2 "Logo"), stored like hospital logos and printed on invoices
export async function setCompanyLogo(file: Express.Multer.File, actorId: string) {
  const logoUrl = `/uploads/logos/${path.basename(file.path)}`;
  const existing = await prisma.platformSetting.findUnique({ where: { key: 'company' } });
  const value = { ...((existing?.value ?? {}) as Record<string, unknown>), logo_url: logoUrl };
  await prisma.platformSetting.upsert({
    where: { key: 'company' },
    create: { key: 'company', value, updatedBy: actorId },
    update: { value, updatedBy: actorId },
  });
  await audit({ userId: actorId, action: 'settings.update.company', module: 'settings', entityId: 'company', newValues: { logo_url: logoUrl } });
  return { logoUrl };
}

// ─── Test integrations ────────────────────────────────────────────────────────
type TestResult = { success: boolean; message?: string; error?: string };

function readSecret(v: Record<string, unknown>, field: string): string {
  const raw = String(v[field] ?? '');
  return raw && isEncrypted(raw) ? decryptSecret(raw) : raw;
}

async function loadIntegration(key: string): Promise<Record<string, unknown>> {
  const row = await prisma.platformSetting.findUnique({ where: { key } });
  if (!row) throw Object.assign(new Error(`${key} is not configured`), { status: 422, code: 'NOT_CONFIGURED' });
  return row.value as Record<string, unknown>;
}

// Records the outcome on the card (last_tested on success) and in the audit log
async function finishTest(key: string, result: TestResult, actorId: string): Promise<TestResult> {
  if (result.success) {
    const row = await prisma.platformSetting.findUnique({ where: { key } });
    await prisma.platformSetting.update({
      where: { key },
      data: { value: { ...((row?.value ?? {}) as object), last_tested: new Date().toISOString() } },
    });
  }
  await audit({ userId: actorId, action: `settings.${key}_test`, module: 'settings', entityId: key, newValues: { success: result.success, error: result.error ?? null } });
  return result;
}

async function callApi(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; body: string }> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    return { ok: res.ok, status: res.status, body: (await res.text()).slice(0, 500) };
  } catch (err) {
    return { ok: false, status: 0, body: err instanceof Error ? err.message : String(err) };
  }
}

export async function testSmtp(toEmail: string, actorId: string) {
  const v = await loadIntegration('smtp');
  const result = await testSmtpConnection({
    host: String(v.host ?? ''),
    port: Number(v.port ?? 587),
    secure: Boolean(v.secure),
    user: String(v.user ?? ''),
    password: readSecret(v, 'password'),
    fromName: String(v.from_name ?? 'HMS'),
    fromEmail: String(v.from_email ?? ''),
    to: toEmail,
  });
  // A successful test also turns SMTP on, which unblocks creating hospitals and users
  if (result.success) {
    const row = await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'smtp' } });
    await prisma.platformSetting.update({ where: { key: 'smtp' }, data: { value: { ...(row.value as object), enabled: true } } });
  }
  return finishTest('smtp', { success: result.success, error: result.error, message: result.success ? `Test email sent to ${toEmail}` : undefined }, actorId);
}

// SMS providers differ in API; none is wired up yet (spec: "SMS can be added later")
export async function testSms(actorId: string) {
  const v = await loadIntegration('sms');
  return finishTest('sms', { success: false, error: `Sending SMS through provider "${String(v.provider ?? 'none')}" is not connected yet` }, actorId);
}

// WhatsApp Cloud API (Meta): checks the phone number ID and access token
export async function testWhatsapp(actorId: string) {
  const v = await loadIntegration('whatsapp');
  const provider = String(v.provider ?? '').toLowerCase();
  if (!['meta', 'whatsapp_cloud', 'cloud_api'].includes(provider)) {
    return finishTest('whatsapp', { success: false, error: `Provider "${provider || 'none'}" is not supported; use "meta" (WhatsApp Cloud API)` }, actorId);
  }
  const token = readSecret(v, 'access_token');
  if (!v.phone_number_id || !token) return finishTest('whatsapp', { success: false, error: 'Phone number ID and access token are required' }, actorId);
  const res = await callApi(`https://graph.facebook.com/v21.0/${encodeURIComponent(String(v.phone_number_id))}?fields=display_phone_number`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return finishTest('whatsapp', res.ok
    ? { success: true, message: 'Connected to WhatsApp Cloud API' }
    : { success: false, error: `WhatsApp API returned ${res.status || 'no response'}: ${res.body}` }, actorId);
}

// Razorpay: an authenticated read proves the key ID and secret are valid
export async function testPaymentGateway(actorId: string) {
  const v = await loadIntegration('payment_gateway');
  const keyId = String(v.key_id ?? '');
  const keySecret = readSecret(v, 'key_secret');
  if (!keyId || !keySecret) return finishTest('payment_gateway', { success: false, error: 'Key ID and key secret are required' }, actorId);
  if ((v.mode === 'live') !== keyId.startsWith('rzp_live_')) {
    return finishTest('payment_gateway', { success: false, error: `Mode is "${String(v.mode)}" but the key ID is a ${keyId.startsWith('rzp_live_') ? 'live' : 'test'} key` }, actorId);
  }
  const res = await callApi('https://api.razorpay.com/v1/payments?count=1', {
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}` },
  });
  return finishTest('payment_gateway', res.ok
    ? { success: true, message: `Connected to Razorpay (${String(v.mode)} mode)` }
    : { success: false, error: res.status === 401 ? 'Razorpay rejected the key ID or secret' : `Razorpay returned ${res.status || 'no response'}: ${res.body}` }, actorId);
}

// ABDM gateway: requesting a session token proves the client ID and secret are valid
export const ABDM_SESSION_URLS = {
  sandbox: 'https://dev.abdm.gov.in/gateway/v0.5/sessions',
  production: 'https://live.abdm.gov.in/gateway/v0.5/sessions',
} as const;

export async function testAbdm(actorId: string) {
  const v = await loadIntegration('abdm');
  const clientSecret = readSecret(v, 'client_secret');
  if (!v.client_id || !clientSecret) return finishTest('abdm', { success: false, error: 'Client ID and client secret are required' }, actorId);
  const env = v.environment === 'production' ? 'production' : 'sandbox';
  const res = await callApi(ABDM_SESSION_URLS[env], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: String(v.client_id), clientSecret }),
  });
  return finishTest('abdm', res.ok
    ? { success: true, message: `Connected to ABDM ${env}` }
    : { success: false, error: `ABDM returned ${res.status || 'no response'}: ${res.body}` }, actorId);
}
