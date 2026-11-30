// Module catalogue — fixed in code, no database table (spec section 6.1 & 13-role upgrade)
export interface ModuleCatalogueEntry {
  key: string;
  name: string;
  label: string;
  description: string;
  isCore: boolean;
  dependsOn: string[];
  rolesUnlocked: string[];
}

export const MODULE_CATALOGUE: readonly ModuleCatalogueEntry[] = [
  // Core modules (always enabled, cannot be turned off)
  {
    key: 'registration',
    name: 'Registration',
    label: 'Registration, appointments, queue',
    description: 'Registration, appointments, queue',
    isCore: true,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'opd',
    name: 'OPD',
    label: 'OPD consultation and prescriptions',
    description: 'OPD consultation and prescriptions',
    isCore: true,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'billing',
    name: 'Billing',
    label: 'Billing, deposits, refunds',
    description: 'Billing, deposits, refunds, receptionist billing (OPD, IPD, lab, radiology), counter cash ledgers and main cash ledger',
    isCore: true,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'reports',
    name: 'Reports',
    label: 'Reports and dashboards',
    description: 'Reports and dashboards',
    isCore: true,
    dependsOn: [],
    rolesUnlocked: [],
  },
  // Inpatient & Clinical
  {
    key: 'ipd',
    name: 'IPD',
    label: 'Admissions, beds, ward duty, discharge',
    description: 'Admissions, beds, ward duty, discharge',
    isCore: false,
    dependsOn: ['nursing', 'billing', 'housekeeping'],
    rolesUnlocked: [],
  },
  {
    key: 'nursing',
    name: 'Nursing',
    label: 'Ward board, vitals, medication chart, handover',
    description: 'Ward board, vitals, medication chart, intake/output, nursing assessments, bed assignment per shift, handover',
    isCore: false,
    dependsOn: ['ipd'],
    rolesUnlocked: ['nurse'],
  },
  {
    key: 'emergency',
    name: 'Emergency',
    label: 'Emergency / casualty',
    description: 'Emergency / casualty',
    isCore: false,
    dependsOn: ['registration', 'nursing'],
    rolesUnlocked: [],
  },
  {
    key: 'icu_nicu',
    name: 'ICU & NICU',
    label: 'ICU and NICU beds, hourly charting, transfusion',
    description: 'ICU and NICU beds, hourly charting, transfusion monitoring',
    isCore: false,
    dependsOn: ['ipd', 'nursing'],
    rolesUnlocked: [],
  },
  {
    key: 'ot',
    name: 'Operation Theatre',
    label: 'Surgery request, OT schedule, notes',
    description: 'Surgery request, OT schedule, pre-op checklist, operation note, anaesthesia record, OT consumables',
    isCore: false,
    dependsOn: ['ipd', 'nursing'],
    rolesUnlocked: [],
  },
  {
    key: 'lab',
    name: 'Laboratory',
    label: 'Laboratory',
    description: 'Laboratory',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: ['lab_technician'],
  },
  {
    key: 'radiology',
    name: 'Radiology',
    label: 'Radiology with image upload',
    description: 'Radiology with image upload',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: ['radiology'],
  },
  {
    key: 'pharmacy',
    name: 'Pharmacy',
    label: 'Pharmacy and stock',
    description: 'Pharmacy, in-house dispensing, OTC sales and schedule-aware stock',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: ['pharmacist'],
  },
  {
    key: 'insurance',
    name: 'Insurance / TPA',
    label: 'Insurance / TPA',
    description: 'Insurance / TPA',
    isCore: false,
    dependsOn: ['billing'],
    rolesUnlocked: [],
  },
  {
    key: 'aarogyasri',
    name: 'Aarogyasri',
    label: 'Aarogyasri and government schemes',
    description: 'Aarogyasri and government schemes',
    isCore: false,
    dependsOn: ['billing'],
    rolesUnlocked: [],
  },
  {
    key: 'coupons',
    name: 'Coupons',
    label: 'Coupons and patient referrals',
    description: 'Coupons and patient referrals',
    isCore: false,
    dependsOn: ['billing'],
    rolesUnlocked: [],
  },
  {
    key: 'hr_payroll',
    name: 'HR & Payroll',
    label: 'HR, roster, leave, payroll',
    description: 'HR, roster, leave, payroll',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: ['hr'],
  },
  {
    key: 'marketing',
    name: 'Marketing',
    label: 'Marketing, referral partners, commissions',
    description: 'Marketing, referral partners, commissions',
    isCore: false,
    dependsOn: ['registration'],
    rolesUnlocked: ['marketing'],
  },
  {
    key: 'store',
    name: 'Store',
    label: 'Store and purchase',
    description: 'Store and purchase',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'patient_app',
    name: 'Patient App',
    label: 'Patient app and portal',
    description: 'Patient app and portal',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'it_management',
    name: 'IT Management',
    label: 'Devices, printers, integration health, downtime',
    description: 'Devices, printers, integration health, downtime',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: ['it'],
  },
  {
    key: 'mod_operations',
    name: 'MOD Operations',
    label: 'MOD dashboard, escalations, incidents, handover',
    description: 'MOD dashboard, escalations, approvals, complaints, incidents, MOD log and handover',
    isCore: false,
    dependsOn: ['ipd'],
    rolesUnlocked: ['manager_on_duty'],
  },
  {
    key: 'housekeeping',
    name: 'Housekeeping',
    label: 'Bed cleaning tasks, bed status Cleaning -> Available',
    description: 'Bed cleaning tasks, bed status Cleaning -> Available',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'medical_records',
    name: 'Medical Records',
    label: 'Discharge file check, certificates, MLC, death register',
    description: 'Discharge file check, certificates, MLC records, death register',
    isCore: false,
    dependsOn: ['ipd'],
    rolesUnlocked: [],
  },
  {
    key: 'inspections',
    name: 'Inspections',
    label: 'Inspection reports, findings, action items, licence expiries',
    description: 'Inspection reports, checklists, findings, action items, licence / certificate expiry',
    isCore: false,
    dependsOn: [],
    rolesUnlocked: [],
  },
  {
    key: 'live_tracking',
    name: 'Live Tracking',
    label: 'Field executive duty live tracking and route history',
    description: 'Live location of field executives on duty, geo-tagged visits, route history',
    isCore: false,
    dependsOn: ['marketing'],
    rolesUnlocked: [],
  },
] as const;

export type ModuleKey = (typeof MODULE_CATALOGUE)[number]['key'];

export const ALL_MODULE_KEYS: string[] = MODULE_CATALOGUE.map((m) => m.key);
export const CORE_MODULE_KEYS = ['registration', 'opd', 'billing', 'reports'] as const;

// Roles always available to a hospital
export const ALWAYS_AVAILABLE_ROLES = [
  'hospital_admin',
  'receptionist',
  'doctor',
  'accounts',
] as const;

// 12 Hospital-level roles
export const HOSPITAL_ROLES = [
  'hospital_admin',
  'receptionist',
  'doctor',
  'nurse',
  'lab_technician',
  'radiology',
  'pharmacist',
  'accounts',
  'hr',
  'it',
  'manager_on_duty',
  'marketing',
] as const;

// SLA hours per priority (spec section 10.1)
export const SLA_HOURS: Record<string, number> = {
  low: 72,
  medium: 24,
  high: 8,
  critical: 2,
};

// System email template codes (spec section 9.2)
export const SYSTEM_TEMPLATE_CODES = [
  'TEMP_PASSWORD',
  'PASSWORD_CHANGED',
  'PLATFORM_USER_WELCOME',
  'HOSPITAL_ADMIN_WELCOME',
  'INVOICE_ISSUED',
  'PAYMENT_REMINDER',
  'PAYMENT_RECEIPT',
  'HOSPITAL_SUSPENDED',
  'TRIAL_ENDING',
  'TICKET_UPDATE',
  // Hospital admin forgot-password approval (added by the owner)
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_DECLINED',
] as const;

// Hours a hospital admin's password request waits for approval before it expires
export const PASSWORD_REQUEST_TTL_HOURS = 72;

// Platform roles
export const PLATFORM_ROLES = ['super_admin', 'support_engineer', 'platform_finance'] as const;
export const ALL_ROLES = [...PLATFORM_ROLES, 'hospital_admin'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
export type AllRole = (typeof ALL_ROLES)[number];

// Hospital statuses
export const HOSPITAL_STATUSES = ['trial', 'active', 'grace', 'suspended', 'terminated'] as const;
export type HospitalStatus = (typeof HOSPITAL_STATUSES)[number];

// Invoice statuses
export const INVOICE_STATUSES = ['draft', 'issued', 'paid', 'overdue', 'cancelled'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

// Access features (switched on per plan/package, spec Section 3)
export const ACCESS_FEATURES = [
  'web_portal',
  'doctor_app',
  'patient_app',
  'live_tracking',
  'api_access',
] as const;
export type AccessFeature = (typeof ACCESS_FEATURES)[number];

// Master types (including V2 types)
export const MASTER_TYPES = [
  'diagnosis',
  'drug',
  'lab_test',
  'radiology',
  'speciality',
  'department',
  'procedure',
  'dosage_form',
  'frequency',
  'bed_type',
  'inspection_checklist',
  'expenditure_category',
  'drug_schedule',
] as const;
export type MasterType = (typeof MASTER_TYPES)[number];

// Template types (including in_app)
export const TEMPLATE_TYPES = ['email', 'sms', 'whatsapp', 'print', 'role', 'in_app'] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

// Billing cycles
export const BILLING_CYCLES = ['monthly', 'yearly'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

// Hospital types
export const HOSPITAL_TYPES = ['clinic', 'single_speciality', 'multi_speciality', 'diagnostic_centre'] as const;
export type HospitalType = (typeof HOSPITAL_TYPES)[number];

export interface HospitalConfig {
  emergencyEnabled: boolean;
  shiftHandoverMandatory: boolean;
  doctorChartCoSign: boolean;
  vitalsFrequencyDefaultHours: number;
  triageRequired: boolean;
  bedReleaseRequiresClearance: boolean;
  criticalAlertSms: boolean;
  defaultTariff: 'cash' | 'corporate' | 'insurance' | 'aarogyasri';
}

export interface HospitalTypePreset {
  defaultModules: string[];
  defaultLimits: {
    max_users: number;
    max_beds: number;
    max_branches: number;
    storage_gb: number;
    sms_credits: number;
  };
  defaultConfig: HospitalConfig;
}

export const HOSPITAL_TYPE_CONFIG: Record<HospitalType, HospitalTypePreset> = {
  clinic: {
    defaultModules: ['registration', 'opd', 'billing', 'reports', 'pharmacy'],
    defaultLimits: { max_users: 10, max_beds: 0, max_branches: 1, storage_gb: 5, sms_credits: 100 },
    defaultConfig: {
      emergencyEnabled: false,
      shiftHandoverMandatory: false,
      doctorChartCoSign: false,
      vitalsFrequencyDefaultHours: 0,
      triageRequired: false,
      bedReleaseRequiresClearance: false,
      criticalAlertSms: false,
      defaultTariff: 'cash',
    },
  },
  single_speciality: {
    defaultModules: [
      'registration', 'opd', 'ipd', 'nursing', 'housekeeping', 'billing',
      'reports', 'pharmacy', 'lab', 'medical_records', 'store',
    ],
    defaultLimits: { max_users: 50, max_beds: 50, max_branches: 2, storage_gb: 25, sms_credits: 500 },
    defaultConfig: {
      emergencyEnabled: false,
      shiftHandoverMandatory: true,
      doctorChartCoSign: true,
      vitalsFrequencyDefaultHours: 4,
      triageRequired: false,
      bedReleaseRequiresClearance: true,
      criticalAlertSms: true,
      defaultTariff: 'cash',
    },
  },
  multi_speciality: {
    defaultModules: [...ALL_MODULE_KEYS],
    defaultLimits: { max_users: 200, max_beds: 200, max_branches: 5, storage_gb: 100, sms_credits: 2000 },
    defaultConfig: {
      emergencyEnabled: true,
      shiftHandoverMandatory: true,
      doctorChartCoSign: true,
      vitalsFrequencyDefaultHours: 4,
      triageRequired: true,
      bedReleaseRequiresClearance: true,
      criticalAlertSms: true,
      defaultTariff: 'cash',
    },
  },
  diagnostic_centre: {
    defaultModules: ['registration', 'opd', 'billing', 'reports', 'lab', 'radiology', 'store'],
    defaultLimits: { max_users: 30, max_beds: 0, max_branches: 3, storage_gb: 50, sms_credits: 500 },
    defaultConfig: {
      emergencyEnabled: false,
      shiftHandoverMandatory: false,
      doctorChartCoSign: false,
      vitalsFrequencyDefaultHours: 0,
      triageRequired: false,
      bedReleaseRequiresClearance: false,
      criticalAlertSms: false,
      defaultTariff: 'cash',
    },
  },
};

// Payment modes
export const PAYMENT_MODES = ['upi', 'bank_transfer', 'cheque', 'card', 'cash', 'gateway'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

// Ticket categories (including V2 categories)
export const TICKET_CATEGORIES = [
  'login',
  'billing',
  'bug',
  'data',
  'training',
  'feature_request',
  'other',
  'clinical_workflow',
  'roles_permissions',
  'roster',
  'printing',
  'integrations',
  'billing_cash_ledger',
  'pharmacy_stock',
  'inspections',
  'live_tracking',
  'package_limits',
] as const;
export const TICKET_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export const TICKET_STATUSES = ['open', 'in_progress', 'waiting_on_hospital', 'resolved', 'closed'] as const;

// Import types (including V2 import types)
export const IMPORT_TYPES = [
  'patients',
  'staff',
  'price_list',
  'drug_stock',
  'wards_beds',
  'referral_partners',
  'inspections_history',
] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];

// Platform settings keys (including hospital_defaults)
export const SETTINGS_KEYS = [
  'smtp',
  'sms',
  'whatsapp',
  'payment_gateway',
  'abdm',
  'company',
  'billing',
  'security',
  'platform',
  'counters',
  'hospital_defaults',
] as const;
export type SettingsKey = (typeof SETTINGS_KEYS)[number];

// Secret fields per settings key (these get AES-256-GCM encrypted)
export const SECRET_FIELDS: Record<string, string[]> = {
  smtp: ['password'],
  sms: ['api_key'],
  whatsapp: ['access_token'],
  payment_gateway: ['key_secret', 'webhook_secret'],
  abdm: ['client_secret'],
};

// Default billing settings
export const DEFAULT_BILLING = {
  invoice_prefix: 'INV',
  gst_percent: 18,
  payment_terms_days: 7,
  grace_days: 7,
  suspend_after_grace: true,
  reminder_days_before_due: [7, 3, 1],
  reminder_days_after_due: [1, 3, 5],
};

// Default security settings (spec 11.2)
export const DEFAULT_SECURITY = {
  temp_password_expiry_minutes: 30,
  max_failed_logins: 5,
  lock_minutes: 15,
  access_token_ttl_minutes: 15,
  refresh_token_ttl_days: 7,
  password_min_length: 8,
  password_require_upper: true,
  password_require_lower: true,
  password_require_number: true,
  password_require_symbol: true,
};

// Default platform settings (spec 11.2)
export const DEFAULT_PLATFORM = {
  portal_base_domain: 'yourhms.com',
  support_email: '',
  support_phone: '',
  data_retention_years: 7,
};

// Default hospital settings (hospital_defaults in platform_settings, section 8)
export { FACTORY_HOSPITAL_DEFAULTS as DEFAULT_HOSPITAL_DEFAULTS } from './hospitalDefaults';

// Fixed lookups (section 6): constants in code, not masters. Exposed via GET /lookups.
export const FIXED_LOOKUPS = {
  visit_types: ['new', 'follow_up', 'free_follow_up', 'emergency'],
  admission_types: ['planned', 'emergency', 'day_care'],
  discharge_types: ['normal', 'on_request', 'lama', 'transferred_out', 'absconded', 'expired'],
  bed_statuses: ['available', 'reserved', 'occupied', 'cleaning', 'blocked'],
  triage_levels: ['red', 'orange', 'yellow', 'green'],
  payer_types: ['cash', 'corporate', 'insurance', 'aarogyasri'],
  referral_types: ['employee', 'patient', 'partner', 'outside_doctor', 'self', 'camp', 'lead', 'campaign'],
  // [V2] Lookups
  payment_modes: ['cash', 'card', 'upi', 'cheque', 'bank_transfer', 'split'],
  bill_types: ['opd', 'ipd', 'lab', 'radiology', 'pharmacy', 'otc'],
  cash_ledger_entry_types: ['opening', 'collection', 'refund', 'expenditure', 'handover', 'bank_deposit', 'closing'],
  inspection_types: ['external', 'internal'],
  action_item_statuses: ['open', 'in_progress', 'closed'],
  pharmacy_stores: ['main', 'opd_counter', 'ward_store'],
  // Section 3: switched on per plan; web_portal is always on, live_tracking also needs its module
  access_features: ACCESS_FEATURES,
} as const;

// Section 5g: what each hospital status allows. A suspended hospital keeps clinical read/write
// access for admitted patients; only logins for non-clinical work are blocked. This backend blocks
// the Hospital Admin login (non-clinical); the hospital backend reads this policy for staff logins.
export function hospitalAccessPolicy(status: string) {
  const suspended = status === 'suspended';
  const terminated = status === 'terminated';
  return {
    status,
    nonClinicalLoginsAllowed: !suspended && !terminated,
    clinicalAccessForAdmittedPatients: !terminated,
    newAdmissionsAllowed: !suspended && !terminated,
    hospitalAdminLoginAllowed: !suspended && !terminated,
  };
}
