import { z } from 'zod';

// Section 8: platform_settings 'hospital_defaults'. Copied into hospitals.config for every new hospital;
// later changes here never touch existing hospitals.

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM format');
const shift = z.object({ start: hhmm, end: hhmm }).strict();
const minutes = z.number().int().min(1).max(1440);
const percent = z.number().min(0).max(100);

export const ESCALATION_CHAIN_ROLES = [
  'assigned_nurse', 'charge_nurse', 'duty_doctor', 'primary_consultant', 'treating_doctor',
  'nursing_superintendent', 'manager_on_duty', 'hospital_admin',
] as const;
export const GATED_ACTIONS = ['final_diagnosis', 'treatment_change', 'surgery_clearance', 'discharge'] as const;
export const REVENUE_HEADS = ['consultation', 'lab', 'radiology', 'procedures', 'bed', 'surgery', 'pharmacy'] as const;

// Lists of distinct values; schedule codes as in the drug_schedule master (section 6)
const uniqueList = <T extends z.ZodTypeAny>(item: T, min = 0) =>
  z.array(item).min(min).refine((a) => new Set(a).size === a.length, 'Duplicate value');
const DRUG_SCHEDULE_CODE = z.enum(['H', 'H1', 'X', 'G', 'S', 'OTC']);

export const HospitalDefaultsSchema = z.object({
  shifts: z.object({
    general_ward: z.array(shift).min(1),
    icu_nicu: z.array(shift).min(1),
    handover_overlap_minutes: z.number().int().min(0).max(120),
    handover_ack_timeout_minutes: minutes,
  }).passthrough(),
  escalation: z.object({
    critical_lab_value: minutes,
    critical_radiology: minutes,
    abnormal_vitals: minutes,
    dose_overdue: minutes,
    nurse_to_doctor: minutes,
    chain: z.array(z.enum(ESCALATION_CHAIN_ROLES)).min(1)
      .refine((c) => new Set(c).size === c.length, 'Duplicate role in chain')
      .refine((c) => c[c.length - 1] === 'manager_on_duty', 'manager_on_duty must be the final escalation level'),
  }).passthrough(),
  bed_flow: z.object({
    allocate_by: z.literal('receptionist'),
    occupy_by: z.literal('nurse'),
    release_by: z.literal('receptionist'),
    clean_by: z.literal('housekeeping'),
    charge_switch_on_transfer: z.enum(['at_transfer_time', 'next_day']),
  }).passthrough(),
  results_gating: z.object({
    block_actions_until_reviewed: z.array(z.enum(GATED_ACTIONS)),
    allow_emergency_override_with_reason: z.boolean(),
  }).passthrough(),
  billing: z.object({
    free_follow_up_days: z.number().int().min(0).max(90),
    post_discharge_free_follow_up_days: z.number().int().min(0).max(90),
    ipd_moves_same_day_opd_tests_to_ipd_bill: z.boolean(),
    deposit_alert_percent: percent,
  }).passthrough(),
  discount_limits_percent: z.object({
    receptionist_consultation: percent,
    doctor_opd: percent,
    doctor_ipd: percent,
    doctor_surgery: percent,
  }).passthrough(),
  doctor_revenue: z.object({
    attribute_all_bills_until_discharge_to_admitting_doctor: z.boolean(),
    include: z.array(z.enum(REVENUE_HEADS)),
  }).passthrough(),
  vitals_required_by_department: z.record(z.string().regex(/^[a-z0-9_]+$/), z.boolean())
    .refine((v) => typeof v.default === 'boolean', 'A "default" entry is required'),
  patient_id_format: z.object({
    type: z.enum(['plain_number', 'prefixed']),
    prefix: z.string().max(10).regex(/^[A-Za-z0-9/-]*$/, 'Letters, digits, / or - only'),
    start: z.number().int().min(1),
  }).passthrough().refine((p) => p.type === 'plain_number' || p.prefix.length > 0, {
    message: 'prefix is required when type is prefixed', path: ['prefix'],
  }),
  print: z.object({
    mode: z.enum(['plain', 'preprinted']),
    top_margin_mm: z.number().min(0).max(150),
    bottom_margin_mm: z.number().min(0).max(150),
    watermark: z.boolean(),
    disclaimer: z.string().max(300),
  }).passthrough(),
  // [V2] New operational settings
  counter_billing: z.object({
    receptionist_bills: uniqueList(z.enum(['opd', 'ipd', 'lab', 'radiology', 'pharmacy', 'otc']), 1),
    receptionist_refund_limit: z.number().min(0),
    split_payment_allowed: z.boolean(),
  }).passthrough(),
  cash_ledger: z.object({
    opening_float_per_counter: z.number().min(0),
    close_required_before_logout: z.boolean(),
    allowed_difference: z.number().min(0),
    expenditure_approval_above: z.number().min(0),
    handover_to_accounts: z.enum(['every_shift', 'end_of_day']),
  }).passthrough(),
  pharmacy: z.object({
    expiry_alert_days: uniqueList(z.number().int().min(1).max(365), 1),
    block_expired_sale: z.boolean(),
    schedule_optional: z.boolean(),
    otc_without_prescription: uniqueList(DRUG_SCHEDULE_CODE),
    register_required_for: uniqueList(DRUG_SCHEDULE_CODE),
  }).passthrough(),
  inspections: z.object({
    reminder_days_before: uniqueList(z.number().int().min(1).max(365), 1),
    overdue_action_alert_to_admin: z.boolean(),
  }).passthrough(),
  live_tracking: z.object({
    only_during_duty: z.boolean(),
    update_interval_minutes: z.number().min(1).max(60),
    history_days: z.number().int().min(1).max(365),
    consent_required: z.boolean(),
  }).passthrough(),
  marketing: z.object({
    partner_types: z.array(z.string()).default(['rmp', 'sarpanch', 'clinic', 'pharmacy', 'asha', 'other']),
    inactive_partner_days: z.number().int().min(1).default(60),
    auto_checkout_time: z.string().default('20:00'),
    no_update_alert_minutes: z.number().int().min(1).default(60),
    location_min_accuracy_meters: z.number().min(1).default(100),
    max_speed_kmh: z.number().min(1).default(120),
    location_retention_days: z.number().int().min(1).default(90),
    campaign_quiet_hours: z.object({ start: z.string(), end: z.string() }).default({ start: '21:00', end: '08:00' }),
    campaign_frequency_limit: z.object({ max_messages: z.number().int(), window_days: z.number().int() }).default({ max_messages: 2, window_days: 30 }),
    campaign_approval_required: z.boolean().default(true),
    feedback_triggers: z.object({ opd_completed_hours: z.number(), discharge_hours: z.number() }).default({ opd_completed_hours: 2, discharge_hours: 24 }),
    feedback_questions: z.array(z.string()).default(['overall', 'doctor', 'nursing', 'billing', 'cleanliness', 'food', 'waiting_time']),
    low_rating_threshold: z.number().min(1).max(5).default(2),
    camp_screening_fields: z.array(z.string()).default(['bp', 'sugar', 'weight', 'vision']),
    show_bill_total: z.boolean().default(false),
    show_procedure_name: z.boolean().default(false),
    referral_match_window_days: z.number().int().min(1).default(30),
  }).passthrough().optional(),
}).passthrough();

export type HospitalDefaults = z.infer<typeof HospitalDefaultsSchema>;

// Factory values ("Reset to factory")
export const FACTORY_HOSPITAL_DEFAULTS: HospitalDefaults = {
  shifts: {
    general_ward: [{ start: '08:00', end: '17:00' }, { start: '17:00', end: '02:00' }, { start: '02:00', end: '08:00' }],
    icu_nicu: [{ start: '08:00', end: '17:00' }, { start: '17:00', end: '02:00' }, { start: '02:00', end: '08:00' }],
    handover_overlap_minutes: 30,
    handover_ack_timeout_minutes: 15,
  },
  escalation: {
    critical_lab_value: 15,
    critical_radiology: 15,
    abnormal_vitals: 10,
    dose_overdue: 30,
    nurse_to_doctor: 15,
    chain: ['assigned_nurse', 'charge_nurse', 'duty_doctor', 'primary_consultant', 'manager_on_duty'],
  },
  bed_flow: {
    allocate_by: 'receptionist',
    occupy_by: 'nurse',
    release_by: 'receptionist',
    clean_by: 'housekeeping',
    charge_switch_on_transfer: 'at_transfer_time',
  },
  results_gating: {
    block_actions_until_reviewed: ['final_diagnosis', 'treatment_change', 'surgery_clearance', 'discharge'],
    allow_emergency_override_with_reason: true,
  },
  billing: {
    free_follow_up_days: 7,
    post_discharge_free_follow_up_days: 7,
    ipd_moves_same_day_opd_tests_to_ipd_bill: true,
    deposit_alert_percent: 80,
  },
  discount_limits_percent: {
    receptionist_consultation: 10,
    doctor_opd: 10,
    doctor_ipd: 5,
    doctor_surgery: 5,
  },
  doctor_revenue: {
    attribute_all_bills_until_discharge_to_admitting_doctor: true,
    include: ['consultation', 'lab', 'radiology', 'procedures', 'bed', 'surgery', 'pharmacy'],
  },
  vitals_required_by_department: { general_medicine: true, dermatology: false, default: true },
  patient_id_format: { type: 'plain_number', prefix: '', start: 1 },
  print: {
    mode: 'plain',
    top_margin_mm: 40,
    bottom_margin_mm: 30,
    watermark: true,
    disclaimer: 'Not to be used for medico-legal purpose',
  },
  counter_billing: {
    receptionist_bills: ['opd', 'ipd', 'lab', 'radiology'],
    receptionist_refund_limit: 2000,
    split_payment_allowed: true,
  },
  cash_ledger: {
    opening_float_per_counter: 2000,
    close_required_before_logout: true,
    allowed_difference: 0,
    expenditure_approval_above: 500,
    handover_to_accounts: 'every_shift',
  },
  pharmacy: {
    expiry_alert_days: [90, 60, 30],
    block_expired_sale: true,
    schedule_optional: true,
    otc_without_prescription: ['OTC', 'S'],
    register_required_for: ['H1', 'X'],
  },
  inspections: {
    reminder_days_before: [30, 7, 1],
    overdue_action_alert_to_admin: true,
  },
  live_tracking: {
    only_during_duty: true,
    update_interval_minutes: 2,
    history_days: 90,
    consent_required: true,
  },
  accounts: {
    cash_payment_limit: 10000,
    enhancement_alert_percent: 80,
    awaiting_payer_alert_minutes: 30,
    deposit_refund_alert_days: 3,
    due_reminder_schedule: [7, 15, 30],
    card_upi_settlement: {
      card_expected_days: 1,
      card_mdr_percent: 1.5,
      upi_expected_days: 1,
      upi_mdr_percent: 0.0,
    },
    bank_accounts: [
      {
        code: 'HDFC_MAIN',
        bank: 'HDFC Bank',
        branch: 'MG Road',
        account_no_masked: 'XXXX-XXXX-1234',
        ifsc: 'HDFC0001234',
        type: 'current',
      },
    ],
    tds_sections: [
      { section: '194J', description: 'Professional fees (Doctors)', rate_percent: 10 },
      { section: '194C', description: 'Contractors', rate_percent: 2 },
      { section: '194H', description: 'Commission / Brokerage', rate_percent: 5 },
      { section: '194I', description: 'Rent', rate_percent: 10 },
    ],
    gst_mapping: {
      pharmacy: { taxable: true, default_rate: 12 },
      consultation: { taxable: false, exempt_notification: '12/2017-CT(Rate)' },
      ipd_procedures: { taxable: false, exempt_notification: '12/2017-CT(Rate)' },
      cosmetic_elective: { taxable: true, default_rate: 18 },
    },
    account_heads_mapping: {
      opd_consultation: 'OPD_CONSULTATION_INCOME',
      ipd_bed_charges: 'IPD_ROOM_RENT_INCOME',
      pharmacy_sales: 'PHARMACY_SALES',
      lab_income: 'LABORATORY_INCOME',
      radiology_income: 'RADIOLOGY_INCOME',
      surgery_income: 'SURGERY_INCOME',
      supplier_payable: 'SUNDRY_CREDITORS_SUPPLIERS',
      doctor_payable: 'DOCTOR_FEES_PAYABLE',
      referral_commission_payable: 'REFERRAL_COMMISSION_PAYABLE',
    },
    payment_approval_limits: {
      cashier: 0,
      billing_executive: 2000,
      insurance_desk: 0,
      aarogyasri_desk: 0,
      finance_manager: 50000,
    },
    month_close_checklist_items: [
      'all_counters_received',
      'all_bills_verified',
      'bank_reconciled',
      'settlements_recorded',
      'payroll_paid',
      'doctor_payouts_processed',
      'gst_tds_balanced',
    ],
    export_format: 'tally_xml',
  },
  mod: {
    limits: {
      discount: 5000,
      refund: 10000,
      credit_discharge: 50000,
      write_off: 15000,
      emergency_purchase: 25000,
      roster_override: 0,
      cash_difference: 2000,
      bed_release: 0,
    },
    out_of_hours_windows: {
      weekday_nights: { start: '20:00', end: '08:00' },
      weekends: true,
      holidays: true,
      allow_office_hours_if_admin_unavailable: true,
    },
    fallback_users: [] as string[],
    acknowledgement_times: {
      mod_escalation_renotify_minutes: 5,
      final_fallback_minutes: 15,
      handover_ack_minutes: 30,
    },
    dashboard_red_thresholds: {
      bed_cleaning_minutes: 45,
      discharge_stuck_minutes_per_step: 30,
      emergency_wait_minutes: {
        red: 0,
        yellow: 15,
        green: 60,
      },
      ot_delay_minutes: 30,
      stat_delay_minutes: 45,
    },
    round_checklists: [
      {
        area: 'emergency',
        items: [
          { code: 'ER_TRIAGE', text: 'Triage desk staffed and queue flowing' },
          { code: 'ER_RESUS', text: 'Resuscitation bay crash cart checked and stocked' },
          { code: 'ER_WAITING', text: 'No patients waiting > 60 mins unexamined' },
        ],
      },
      {
        area: 'icu',
        items: [
          { code: 'ICU_VENTILATORS', text: 'All operational ventilators calibrated' },
          { code: 'ICU_RATIO', text: '1:1 or 1:2 nurse-to-patient ratio maintained' },
        ],
      },
      {
        area: 'generator_oxygen',
        items: [
          { code: 'O2_MANIFOLD', text: 'Liquid Medical Oxygen (LMO) tank level > 40%' },
          { code: 'DG_SET', text: 'Diesel Generator fuel tank full and auto-mains failure active' },
        ],
      },
    ],
    round_times: ['22:00', '02:00', '06:00'],
    emergency_codes: [
      { code: 'code_blue', name: 'Medical Emergency (Adult/Pediatric)', colour: 'blue', contact_group_ids: ['grp_code_blue'], sms_text: 'CODE BLUE at {location}. Immediate resuscitation required.' },
      { code: 'code_red', name: 'Fire & Smoke Hazard', colour: 'red', contact_group_ids: ['grp_fire_team'], sms_text: 'CODE RED (Fire) reported at {location}. Evacuate as per fire plan.' },
      { code: 'code_pink', name: 'Infant/Child Abduction', colour: 'pink', contact_group_ids: ['grp_security', 'grp_management'], sms_text: 'CODE PINK at {location}. Seal all perimeter exits immediately.' },
      { code: 'code_black', name: 'Bomb Threat / Armed Hazard', colour: 'black', contact_group_ids: ['grp_security', 'grp_management'], sms_text: 'CODE BLACK at {location}. Follow emergency protocol.' },
      { code: 'code_grey', name: 'Workplace Violence / Security', colour: 'grey', contact_group_ids: ['grp_security'], sms_text: 'CODE GREY at {location}. Security reinforcement required.' },
    ],
    contact_groups: [
      { id: 'grp_code_blue', name: 'Code Blue Team', user_ids: [] as string[], phone_numbers: [] as string[] },
      { id: 'grp_security', name: 'Hospital Security', user_ids: [] as string[], phone_numbers: [] as string[] },
      { id: 'grp_management', name: 'Executive Leadership', user_ids: [] as string[], phone_numbers: [] as string[] },
      { id: 'grp_fire_team', name: 'Fire Response Team', user_ids: [] as string[], phone_numbers: [] as string[] },
    ],
    diversion_reasons: ['emergency_full', 'icu_full', 'ct_down', 'mri_down', 'oxygen_shortage', 'disaster_overload'],
    mass_casualty: {
      hold_electives: true,
      surge_bed_ids: [] as string[],
      alert_groups: ['grp_code_blue', 'grp_management', 'grp_security'],
    },
    morning_summary: {
      recipients: [] as string[],
      time: '08:00',
    },
  },
  marketing: {
    partner_types: ['rmp', 'sarpanch', 'clinic', 'pharmacy', 'asha', 'other'],
    inactive_partner_days: 60,
    auto_checkout_time: '20:00',
    no_update_alert_minutes: 60,
    location_min_accuracy_meters: 100,
    max_speed_kmh: 120,
    location_retention_days: 90,
    campaign_quiet_hours: { start: '21:00', end: '08:00' },
    campaign_frequency_limit: { max_messages: 2, window_days: 30 },
    campaign_approval_required: true,
    feedback_triggers: { opd_completed_hours: 2, discharge_hours: 24 },
    feedback_questions: ['overall', 'doctor', 'nursing', 'billing', 'cleanliness', 'food', 'waiting_time'],
    low_rating_threshold: 2,
    camp_screening_fields: ['bp', 'sugar', 'weight', 'vision'],
    show_bill_total: false,
    show_procedure_name: false,
    referral_match_window_days: 30,
  },
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Deep merge for JSON settings: objects merge key by key, arrays and scalars replace. */
export function deepMerge<T>(base: T, ...patches: unknown[]): T {
  let out: unknown = structuredClone(base);
  for (const patch of patches) {
    if (!isPlainObject(patch)) continue;
    const target = isPlainObject(out) ? out : {};
    for (const [k, v] of Object.entries(patch)) {
      target[k] = isPlainObject(v) && isPlainObject(target[k]) ? deepMerge(target[k], v) : structuredClone(v);
    }
    out = target;
  }
  return out as T;
}
