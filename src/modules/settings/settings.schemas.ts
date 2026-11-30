import { z } from 'zod';
import { HospitalDefaultsSchema } from '../../config/hospitalDefaults';

// One schema per settings card (spec 11.1, 11.2). Updates are partial: fields left out keep
// their stored value. Unknown fields are rejected. A secret sent back masked ("••••") keeps
// the stored secret.
const secret = z.string().max(500);
const optionalEmail = z.union([z.string().email(), z.literal('')]);
const days = (max: number) => z.array(z.number().int().min(1).max(max)).max(10);

const gstin = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const pan = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const hostname = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export const SETTINGS_SCHEMAS = {
  smtp: z.object({
    host: z.string().trim().max(255),
    port: z.union([z.literal(465), z.literal(587)]),
    secure: z.boolean(),
    user: z.string().trim().max(255),
    password: secret,
    from_name: z.string().trim().max(100),
    from_email: z.string().email(),
    reply_to: optionalEmail,
    enabled: z.boolean(),
  }),
  sms: z.object({
    provider: z.string().trim().max(50),
    api_key: secret,
    sender_id: z.string().trim().max(11),
    dlt_entity_id: z.string().trim().max(50),
    enabled: z.boolean(),
  }),
  whatsapp: z.object({
    provider: z.string().trim().max(50),
    phone_number_id: z.string().trim().max(50),
    access_token: secret,
    business_account_id: z.string().trim().max(50),
    enabled: z.boolean(),
  }),
  payment_gateway: z.object({
    provider: z.literal('razorpay'),
    key_id: z.string().trim().max(100),
    key_secret: secret,
    webhook_secret: secret,
    mode: z.enum(['test', 'live']),
    enabled: z.boolean(),
  }),
  abdm: z.object({
    client_id: z.string().trim().max(100),
    client_secret: secret,
    environment: z.enum(['sandbox', 'production']),
    callback_url: z.union([z.string().url(), z.literal('')]),
    enabled: z.boolean(),
  }),
  company: z.object({
    company_name: z.string().trim().min(1).max(200),
    legal_name: z.string().trim().max(200),
    gstin: z.union([z.string().regex(gstin, 'Invalid GSTIN'), z.literal('')]),
    pan: z.union([z.string().regex(pan, 'Invalid PAN'), z.literal('')]),
    address: z.string().trim().max(500),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().min(1).max(80),
    pincode: z.string().trim().max(20).optional(),
    email: optionalEmail,
    phone: z.string().trim().max(20),
    logo_url: z.string().max(500).optional(),
    bank_details: z.string().max(1000).optional(),
  }),
  billing: z.object({
    invoice_prefix: z.string().trim().min(1).max(10).regex(/^[A-Z0-9-]+$/, 'Uppercase letters, digits and hyphen'),
    gst_percent: z.number().min(0).max(100),
    payment_terms_days: z.number().int().min(0).max(365),
    grace_days: z.number().int().min(0).max(90),
    suspend_after_grace: z.boolean(),
    reminder_days_before_due: days(60),
    reminder_days_after_due: days(90),
  }),
  security: z.object({
    temp_password_expiry_minutes: z.number().int().min(5).max(1440),
    max_failed_logins: z.number().int().min(1).max(20),
    lock_minutes: z.number().int().min(1).max(1440),
    access_token_ttl_minutes: z.number().int().min(5).max(120),
    refresh_token_ttl_days: z.number().int().min(1).max(90),
    password_min_length: z.number().int().min(8).max(64),
    password_require_upper: z.boolean(),
    password_require_lower: z.boolean(),
    password_require_number: z.boolean(),
    password_require_symbol: z.boolean(),
  }),
  platform: z.object({
    portal_base_domain: z.string().trim().regex(hostname, 'Must be a domain such as yourhms.com'),
    support_email: optionalEmail,
    support_phone: z.string().trim().max(20),
    data_retention_years: z.number().int().min(1).max(30),
  }),
  // Section 8; PUT deep-merges into the stored value and validates the result in full (settings.service)
  hospital_defaults: HospitalDefaultsSchema,
} as const;

export type SettingsKeyWithSchema = keyof typeof SETTINGS_SCHEMAS;

export function settingsSchemaFor(key: string) {
  const schema = SETTINGS_SCHEMAS[key as SettingsKeyWithSchema];
  return schema ? schema.partial().strict() : undefined;
}
