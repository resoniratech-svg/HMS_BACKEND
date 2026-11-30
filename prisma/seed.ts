import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import nodemailer from 'nodemailer';
import { ALL_MODULE_KEYS } from '../src/config/constants';
import { FACTORY_HOSPITAL_DEFAULTS, HospitalDefaultsSchema, deepMerge } from '../src/config/hospitalDefaults';

const prisma = new PrismaClient();

// ─── Helpers ──────────────────────────────────────────────────────────────────
function encryptionKey(): Buffer {
  // Never fall back to a made-up key: secrets would be encrypted with a key anyone can guess
  const key = Buffer.from(process.env.SETTINGS_ENCRYPTION_KEY ?? '', 'base64');
  if (key.length !== 32) {
    throw new Error('SETTINGS_ENCRYPTION_KEY must be 32 bytes, base64 encoded (e.g. `openssl rand -base64 32`)');
  }
  return key;
}

function encryptSecret(secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

// 10 characters with at least one upper, lower, digit and symbol, from crypto.randomInt (spec 15.4)
function generateTempPassword(): string {
  const sets = ['ABCDEFGHJKMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789', '!@#$%&*'];
  const all = sets.join('');
  const chars = sets.map((c) => c[crypto.randomInt(c.length)]);
  while (chars.length < 10) chars.push(all[crypto.randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// Old module keys from earlier seeds → spec 6.1 catalogue keys (null = no catalogue module)
const LEGACY_MODULES: Record<string, string | null> = {
  inventory: 'store', tpa: 'insurance', payroll: 'hr_payroll', hr: 'hr_payroll',
  crm: 'marketing', telemedicine: 'patient_app', analytics: 'reports', abdm: null,
};
// Module catalogue of the 13-role model (section 3), from the code
const CATALOGUE = ALL_MODULE_KEYS;

function normaliseModules(modules: string[]): string[] {
  const out = modules
    .map((m) => (m in LEGACY_MODULES ? LEGACY_MODULES[m] : m))
    .filter((m): m is string => !!m && CATALOGUE.includes(m));
  return [...new Set(out)];
}

// Settings cards renamed to the spec 11 field names; values already set are kept
const LEGACY_FIELDS: Record<string, Array<[string, string, (v: unknown) => unknown]>> = {
  billing: [['grace_period_days', 'grace_days', (v) => v]],
  payment_gateway: [['live_mode', 'mode', (v) => (v ? 'live' : 'test')]],
  abdm: [['sandbox', 'environment', (v) => (v === false ? 'production' : 'sandbox')]],
  whatsapp: [['api_key', 'access_token', (v) => v]],
  security: [['session_timeout_minutes', '', () => undefined]],
};

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('🌱 Starting database seed...');

  // ── 1. Platform Settings ─────────────────────────────────────────────────
  const smtpConfigured = Boolean(process.env.SEED_SMTP_HOST && process.env.SEED_SMTP_USER && process.env.SEED_SMTP_PASS);
  const smtpPort = Number(process.env.SEED_SMTP_PORT ?? 587) === 465 ? 465 : 587;
  const settings: Array<{ key: string; value: Record<string, unknown> }> = [
    {
      key: 'company',
      value: {
        company_name: process.env.SEED_COMPANY_NAME ?? 'HMS Platform Pvt Ltd',
        legal_name: process.env.SEED_COMPANY_NAME ?? 'HMS Platform Pvt Ltd',
        address: '123, Tech Park, Hyderabad, Telangana - 500032',
        gstin: process.env.SEED_COMPANY_GSTIN ?? '',
        pan: process.env.SEED_COMPANY_PAN ?? '',
        state: 'Telangana',
        phone: process.env.SEED_COMPANY_PHONE ?? '',
        email: process.env.SEED_COMPANY_EMAIL ?? '',
        logo_url: '',
        bank_details: '',
      },
    },
    {
      key: 'billing',
      value: {
        invoice_prefix: 'INV',
        gst_percent: 18,
        payment_terms_days: 7,
        grace_days: 7,
        suspend_after_grace: true,
        reminder_days_before_due: [7, 3, 1],
        reminder_days_after_due: [1, 3, 5],
      },
    },
    {
      key: 'security',
      value: {
        temp_password_expiry_minutes: 30,
        max_failed_logins: 5,
        lock_minutes: 15,
        access_token_ttl_minutes: 15,
        refresh_token_ttl_days: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
        password_min_length: 8,
        password_require_upper: true,
        password_require_lower: true,
        password_require_number: true,
        password_require_symbol: true,
      },
    },
    {
      key: 'platform',
      value: {
        portal_base_domain: process.env.PORTAL_BASE_DOMAIN ?? 'yourhms.com',
        support_email: '',
        support_phone: '',
        data_retention_years: 7,
      },
    },
    {
      // Spec 11.1: the first SMTP comes from the environment. It still has to pass
      // "Send test email" before hospitals and users can be created.
      key: 'smtp',
      value: {
        enabled: smtpConfigured,
        host: process.env.SEED_SMTP_HOST ?? '',
        port: smtpPort,
        secure: (process.env.SEED_SMTP_SECURE ?? '').toLowerCase() === 'true' || smtpPort === 465,
        user: process.env.SEED_SMTP_USER ?? '',
        password: process.env.SEED_SMTP_PASS ? encryptSecret(process.env.SEED_SMTP_PASS) : '',
        from_name: 'HMS Platform',
        from_email: process.env.SEED_SMTP_FROM ?? process.env.SEED_SMTP_USER ?? '',
        reply_to: '',
      },
    },
    { key: 'sms', value: { enabled: false, provider: 'none', api_key: '', sender_id: '', dlt_entity_id: '' } },
    { key: 'whatsapp', value: { enabled: false, provider: 'meta', phone_number_id: '', access_token: '', business_account_id: '' } },
    { key: 'payment_gateway', value: { enabled: false, provider: 'razorpay', key_id: '', key_secret: '', webhook_secret: '', mode: 'test' } },
    { key: 'abdm', value: { enabled: false, client_id: '', client_secret: '', environment: 'sandbox', callback_url: '' } },
    { key: 'counters', value: { hospital: 0, ticket: 0, import: 0, invoice: {} } },
  ];

  // Safe to re-run: missing cards are created and missing fields filled in, but values that
  // already exist — SMTP, company details, edited settings and above all the number counters —
  // are never overwritten.
  for (const s of settings) {
    const existing = await prisma.platformSetting.findUnique({ where: { key: s.key } });
    if (!existing) {
      await prisma.platformSetting.create({ data: { key: s.key, value: s.value as object } });
      continue;
    }
    if (s.key === 'counters') continue;
    const current = { ...(existing.value as Record<string, unknown>) };
    for (const [oldName, newName, convert] of LEGACY_FIELDS[s.key] ?? []) {
      if (oldName in current) {
        if (newName && !(newName in current)) current[newName] = convert(current[oldName]);
        delete current[oldName];
      }
    }
    const filled = { ...s.value, ...current };
    if (JSON.stringify(filled) !== JSON.stringify(existing.value)) {
      await prisma.platformSetting.update({ where: { key: s.key }, data: { value: filled as object } });
    }
  }
  // hospital_defaults (section 8): created with the factory values; a stored value from an earlier
  // shape is rebuilt from the sections the current schema knows, so it always validates
  const hd = await prisma.platformSetting.findUnique({ where: { key: 'hospital_defaults' } });
  if (!hd) {
    await prisma.platformSetting.create({ data: { key: 'hospital_defaults', value: FACTORY_HOSPITAL_DEFAULTS as object } });
  } else if (!HospitalDefaultsSchema.safeParse(hd.value).success) {
    const stored = (hd.value ?? {}) as Record<string, unknown>;
    const known = Object.fromEntries(Object.entries(stored).filter(([k]) => k in FACTORY_HOSPITAL_DEFAULTS));
    const rebuilt = HospitalDefaultsSchema.safeParse(deepMerge(FACTORY_HOSPITAL_DEFAULTS, known));
    await prisma.platformSetting.update({
      where: { key: 'hospital_defaults' },
      data: { value: (rebuilt.success ? rebuilt.data : FACTORY_HOSPITAL_DEFAULTS) as object },
    });
  }
  console.log('✅ Platform settings seeded');

  // ── 2. System Email Templates ─────────────────────────────────────────────
  const templates = [
    {
      code: 'TEMP_PASSWORD',
      name: 'Temporary Password',
      type: 'email',
      subject: 'Your temporary password for HMS Portal',
      body: `<p>Hi {{name}},</p>
<p>You requested a password reset. Here is your temporary password:</p>
<p><strong>{{temp_password}}</strong></p>
<p>This password expires in {{expiry_time}}. Please <a href="{{login_url}}">login here</a> and change it immediately.</p>
<p>If you did not request this, please contact support immediately.</p>`,
      variables: ['name', 'temp_password', 'expiry_time', 'login_url'],
    },
    {
      code: 'PASSWORD_CHANGED',
      name: 'Password Changed Confirmation',
      type: 'email',
      subject: 'Your HMS Portal password has been changed',
      body: `<p>Hi {{name}},</p>
<p>Your password was successfully changed on {{time}} from IP {{ip}}.</p>
<p>If you did not perform this action, please contact support immediately.</p>`,
      variables: ['name', 'time', 'ip'],
    },
    {
      code: 'PLATFORM_USER_WELCOME',
      name: 'Platform User Welcome',
      type: 'email',
      subject: 'Welcome to HMS Super Admin Portal',
      body: `<p>Hi {{name}},</p>
<p>Your HMS Super Admin Portal account has been created.</p>
<p>Email: <strong>{{email}}</strong><br>Temporary Password: <strong>{{temp_password}}</strong></p>
<p><a href="{{login_url}}">Click here to login</a> and change your password.</p>`,
      variables: ['name', 'email', 'temp_password', 'login_url'],
    },
    {
      code: 'HOSPITAL_ADMIN_WELCOME',
      name: 'Hospital Admin Welcome',
      type: 'email',
      subject: 'Your HMS Hospital Portal is ready',
      body: `<p>Dear {{admin_name}},</p>
<p>Your hospital <strong>{{hospital_name}}</strong> has been registered on the HMS platform.</p>
<p>Your admin login credentials:<br>Email: <strong>{{email}}</strong><br>Temporary Password: <strong>{{temp_password}}</strong></p>
<p>Portal: <a href="{{portal_url}}">{{portal_url}}</a></p>
<p>Please login and change your password immediately.</p>`,
      variables: ['admin_name', 'hospital_name', 'portal_url', 'email', 'temp_password'],
    },
    {
      code: 'INVOICE_ISSUED',
      name: 'Invoice Issued',
      type: 'email',
      subject: 'Invoice {{invoice_no}} from HMS Platform',
      body: `<p>Dear {{hospital_name}} Team,</p>
<p>Please find your invoice <strong>{{invoice_no}}</strong> for ₹{{total}} attached.</p>
<p>Due date: <strong>{{due_date}}</strong></p>
<p>Please make payment before the due date to avoid service interruption.</p>`,
      variables: ['hospital_name', 'invoice_no', 'total', 'due_date'],
    },
    {
      code: 'PAYMENT_REMINDER',
      name: 'Payment Reminder',
      type: 'email',
      subject: 'Payment Reminder: Invoice {{invoice_no}} is {{days}}',
      body: `<p>Dear {{hospital_name}} Team,</p>
<p>This is a reminder that invoice <strong>{{invoice_no}}</strong> for ₹{{total}} is {{days}}.</p>
<p>Due date was: <strong>{{due_date}}</strong></p>
<p>Please make immediate payment to avoid service suspension.</p>`,
      variables: ['hospital_name', 'invoice_no', 'total', 'due_date', 'days'],
    },
    {
      code: 'PAYMENT_RECEIPT',
      name: 'Payment Receipt',
      type: 'email',
      subject: 'Payment received for Invoice {{invoice_no}}',
      body: `<p>Dear {{hospital_name}} Team,</p>
<p>We have received your payment of <strong>₹{{amount}}</strong> for invoice <strong>{{invoice_no}}</strong> on {{paid_on}}.</p>
<p>Thank you for your prompt payment.</p>`,
      variables: ['hospital_name', 'invoice_no', 'amount', 'paid_on'],
    },
    {
      code: 'HOSPITAL_SUSPENDED',
      name: 'Hospital Suspended',
      type: 'email',
      subject: 'Important: Your HMS service has been suspended',
      body: `<p>Dear {{hospital_name}} Team,</p>
<p>Your HMS service has been suspended for the following reason:</p>
<p><strong>{{reason}}</strong></p>
<p>Please contact <a href="mailto:{{contact}}">{{contact}}</a> to resolve this immediately.</p>`,
      variables: ['hospital_name', 'reason', 'contact'],
    },
    {
      code: 'TRIAL_ENDING',
      name: 'Trial Period Ending',
      type: 'email',
      subject: 'Your HMS trial ends in {{days_left}} day(s)',
      body: `<p>Dear {{hospital_name}} Team,</p>
<p>Your free trial period will end on <strong>{{end_date}}</strong> ({{days_left}} day(s) remaining).</p>
<p>Please subscribe to a plan to continue using HMS without interruption.</p>`,
      variables: ['hospital_name', 'end_date', 'days_left'],
    },
    {
      code: 'TICKET_UPDATE',
      name: 'Support Ticket Update',
      type: 'email',
      subject: '[Ticket {{ticket_no}}] {{subject}} — {{status}}',
      body: `<p>Hi,</p>
<p>There is an update on your support ticket <strong>{{ticket_no}}</strong> regarding "<em>{{subject}}</em>".</p>
<p>Status: <strong>{{status}}</strong></p>
<p>{{message}}</p>`,
      variables: ['ticket_no', 'subject', 'status', 'message'],
    },
    {
      // Hospital admin forgot-password approval: tells super admins a request is waiting
      code: 'PASSWORD_RESET_REQUESTED',
      name: 'Password Reset Request (to Super Admin)',
      type: 'email',
      subject: 'Password reset request: {{admin_name}} ({{hospital_name}})',
      body: `<p>Hello,</p>
<p><strong>{{admin_name}}</strong> ({{admin_email}}), admin of <strong>{{hospital_name}}</strong> ({{hospital_code}}), asked for a password reset on {{requested_at}} IST.</p>
<p>Please review and approve or reject it: <a href="{{review_url}}">Password requests</a>.</p>
<p>If you were not expecting this, check with the hospital before approving.</p>`,
      variables: ['admin_name', 'admin_email', 'hospital_name', 'hospital_code', 'requested_at', 'review_url'],
    },
    {
      code: 'PASSWORD_RESET_DECLINED',
      name: 'Password Reset Declined (to Hospital Admin)',
      type: 'email',
      subject: 'Your password reset request was declined',
      body: `<p>Hello {{name}},</p>
<p>Your request to reset your HMS password was declined by the platform team.</p>
<p>Reason: {{reason}}</p>
<p>Your current password still works. If you need help, please contact support.</p>`,
      variables: ['name', 'reason'],
    },
  ];

  for (const t of templates) {
    // code is unique per hospital; system templates have no hospital
    const existing = await prisma.template.findFirst({ where: { code: t.code, hospitalId: null } });
    if (existing) {
      // Keep any edits made to the wording; only make sure it is marked as a system template
      await prisma.template.update({ where: { id: existing.id }, data: { isSystem: true, type: 'email' } });
    } else {
      await prisma.template.create({ data: { ...t, isSystem: true, status: 'active', variables: t.variables } });
    }
  }
  console.log(`✅ System email templates seeded (${templates.length})`);



  // ── 3. Sample Plans (section 4: Clinic, Hospital, Premium) ──────────────
  const CORE = ['registration', 'opd', 'billing', 'reports'];
  const CLINIC = [...CORE, 'lab', 'pharmacy', 'coupons', 'patient_app'];
  const HOSPITAL = [...CLINIC, 'ipd', 'nursing', 'housekeeping', 'emergency', 'radiology', 'insurance', 'aarogyasri',
    'hr_payroll', 'medical_records'];
  const PREMIUM = [...HOSPITAL, 'icu_nicu', 'ot', 'mod_operations', 'it_management', 'marketing', 'store', 'inspections', 'live_tracking'];
  // Codes stay BASIC / STANDARD / PREMIUM so existing hospitals and invoices keep their plan
  const plans = [
    {
      name: 'Clinic', oldName: 'Basic', code: 'BASIC', description: 'OPD clinics with lab and pharmacy',
      priceMonthly: 2999, priceYearly: 29999, trialDays: 14, modules: CLINIC,
      maxUsers: 15, maxBeds: 0, maxBranches: 1, storageGb: 10, smsCredits: 1000,
      roleUserCaps: { doctor: 5, receptionist: 3 },
      accessFeatures: ['web_portal'],
      unlimitedUsers: false,
    },
    {
      name: 'Hospital', oldName: 'Standard', code: 'STANDARD', description: 'Hospitals with IPD, nursing, emergency and insurance',
      priceMonthly: 7999, priceYearly: 79999, trialDays: 14, modules: HOSPITAL,
      maxUsers: 100, maxBeds: 100, maxBranches: 2, storageGb: 100, smsCredits: 10000,
      roleUserCaps: { doctor: 30, nurse: 40 },
      accessFeatures: ['web_portal', 'doctor_app', 'patient_app'],
      unlimitedUsers: false,
    },
    {
      name: 'Premium', oldName: 'Premium', code: 'PREMIUM', description: 'Multi-speciality hospitals: ICU/NICU, OT, MOD, IT, marketing, store, inspections and live tracking',
      priceMonthly: 19999, priceYearly: 199999, trialDays: 30, modules: PREMIUM,
      maxUsers: 10000, maxBeds: 500, maxBranches: 5, storageGb: 250, smsCredits: 25000,
      roleUserCaps: {},
      accessFeatures: ['web_portal', 'doctor_app', 'patient_app', 'live_tracking', 'api_access'],
      unlimitedUsers: true,
    },
  ];

  const { applyPlanModulesToDefaultHospitals } = await import('../src/modules/plans/plans.service');
  const { audit } = await import('../src/utils/audit');
  for (const { oldName, ...p } of plans) {
    const existing = await prisma.plan.findUnique({ where: { code: p.code } });
    if (!existing) {
      await prisma.plan.create({ data: { ...p, status: 'active' } });
      continue;
    }
    const name = existing.name === oldName && !(await prisma.plan.findFirst({ where: { name: p.name, id: { not: existing.id } } })) ? p.name : existing.name;
    await prisma.plan.update({
      where: { id: existing.id },
      data: {
        modules: p.modules,
        name,
        description: p.description,
        roleUserCaps: p.roleUserCaps,
        accessFeatures: p.accessFeatures,
        unlimitedUsers: p.unlimitedUsers,
        maxUsers: p.maxUsers,
        maxBeds: p.maxBeds,
        maxBranches: p.maxBranches,
        storageGb: p.storageGb,
        smsCredits: p.smsCredits,
      },
    });
    await audit({
      action: 'plan.seed_v2_packages', module: 'plans', entityId: existing.id, userRole: 'system',
      oldValues: { name: existing.name, modules: existing.modules },
      newValues: { name, modules: p.modules, roleUserCaps: p.roleUserCaps, accessFeatures: p.accessFeatures },
    });
    await applyPlanModulesToDefaultHospitals(existing.id, existing.modules, p.modules, null);
  }

  // Old module keys from earlier seeds → catalogue keys
  for (const plan of await prisma.plan.findMany({ select: { id: true, modules: true } })) {
    const fixed = normaliseModules(plan.modules);
    if (fixed.join() !== plan.modules.join()) await prisma.plan.update({ where: { id: plan.id }, data: { modules: fixed } });
  }
  for (const h of await prisma.hospital.findMany({ select: { id: true, enabledModules: true } })) {
    const fixed = normaliseModules(h.enabledModules);
    if (fixed.join() !== h.enabledModules.join()) await prisma.hospital.update({ where: { id: h.id }, data: { enabledModules: fixed } });
  }
  // Section 3 data migration: core modules + dependencies (ipd -> nursing, housekeeping), audited
  const { migrateIpdHospitalsAndPlans } = await import('../src/scripts/migrateIpdHospitalsAndPlans');
  await migrateIpdHospitalsAndPlans();
  console.log('✅ Sample plans seeded (3)');

  // ── 4. First Super Admin ──────────────────────────────────────────────────
  const adminEmail = process.env.SEED_SUPERADMIN_EMAIL;
  const adminName = process.env.SEED_SUPERADMIN_NAME ?? 'Super Admin';
  const adminMobile = process.env.SEED_SUPERADMIN_MOBILE ?? '9000000000';

  if (!adminEmail) {
    console.log('⚠️  SEED_SUPERADMIN_EMAIL not set — skipping super admin creation');
  } else {
    const exists = await prisma.user.findFirst({ where: { email: { equals: adminEmail, mode: 'insensitive' } } });
    const mobileTaken = await prisma.user.findFirst({ where: { mobile: adminMobile }, select: { email: true } });
    if (exists) {
      console.log(`ℹ️  Super admin already exists: ${adminEmail}`);
    } else if (mobileTaken) {
      console.log(`⚠️  Not creating ${adminEmail}: mobile ${adminMobile} already belongs to ${mobileTaken.email}. Change SEED_SUPERADMIN_MOBILE or update that user.`);
    } else {
      const tempPassword = generateTempPassword();
      const hash = await bcrypt.hash(tempPassword, 12);

      await prisma.user.create({
        data: {
          name: adminName,
          email: adminEmail,
          mobile: adminMobile,
          role: 'super_admin',
          passwordHash: hash,
          mustChangePassword: true,
          status: 'active',
        },
      });

      console.log(`\n✅ Super admin created:`);
      console.log(`   Email:    ${adminEmail}`);
      console.log(`   Password: ${tempPassword}`);
      console.log(`   ⚠️  Save this password — it will not be shown again!\n`);

      // Spec 15.6: also email it when SEED_SMTP_* are set
      if (smtpConfigured) {
        try {
          const transport = nodemailer.createTransport({
            host: process.env.SEED_SMTP_HOST,
            port: smtpPort,
            secure: (process.env.SEED_SMTP_SECURE ?? '').toLowerCase() === 'true' || smtpPort === 465,
            auth: { user: process.env.SEED_SMTP_USER, pass: process.env.SEED_SMTP_PASS },
          });
          const loginUrl = `${process.env.APP_BASE_URL ?? 'http://localhost:3000'}/login`;
          await transport.sendMail({
            from: process.env.SEED_SMTP_FROM ?? process.env.SEED_SMTP_USER,
            to: adminEmail,
            subject: 'Your HMS Super Admin login',
            html: `<p>Hello ${adminName},</p><p>Your Super Admin account is ready.</p>`
              + `<p>Email: <strong>${adminEmail}</strong><br>Temporary password: <strong>${tempPassword}</strong></p>`
              + `<p><a href="${loginUrl}">Log in</a> and change your password.</p>`,
          });
          console.log(`   📧 Login details emailed to ${adminEmail}`);
        } catch (err) {
          console.log(`   ⚠️  Could not email the login details: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  // ── 5. 13-Role Model Templates & Masters ─────────────────────────────────
  const { seedRoleTemplates } = await import('../src/scripts/seedRoleTemplates');
  await seedRoleTemplates();
  const { seedGlobalMasters } = await import('../src/scripts/seedGlobalMasters');
  await seedGlobalMasters();
  const { seedPrintAndNotificationTemplates } = await import('../src/scripts/seedPrintAndNotificationTemplates');
  await seedPrintAndNotificationTemplates();

  console.log('✅ Database seed complete!');
}

main()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
