import { prisma } from '../../../../db/prisma';

export interface LeaveTypeConfig {
  code: string;
  name: string;
  annual_entitlement: number;
  carry_forward_max: number;
  encashable: boolean;
  requires_document_days?: number;
}

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
  branch_ids: string[]; // empty = all branches
}

export interface RosterRulesConfig {
  min_rest_hours_between_shifts: number;
  max_consecutive_nights: number;
  max_weekly_hours: number;
  occupancy_nurse_ratio_rule: 'occupancy' | 'beds';
  default_ward_nurse_ratio: number;
  icu_nurse_ratio: number;
  nicu_nurse_ratio: number;
}

export interface StatutorySettingsConfig {
  pf_enabled: boolean;
  pf_employee_percent: number;
  pf_employer_percent: number;
  pf_wage_ceiling: number;
  esi_enabled: boolean;
  esi_employee_percent: number;
  esi_employer_percent: number;
  esi_wage_ceiling: number;
  pt_enabled: boolean;
  pt_state: string;
  tds_method: 'declared_monthly' | 'calculated_annual';
  gratuity_eligible_years: number;
}

export interface AttendanceRulesConfig {
  late_grace_minutes: number;
  half_day_minimum_hours: number;
  full_day_minimum_hours: number;
  overtime_threshold_minutes: number;
  night_shift_allowance_rate: number;
  on_call_allowance_rate: number;
  device_keys: Array<{ device_id: string; key_hash: string; branch_id?: string; ip_allowlist?: string[] }>;
}

export interface HrSettings {
  leave_types: LeaveTypeConfig[];
  holiday_calendars: Record<string, HolidayEntry[]>; // year -> holidays
  roster_rules: RosterRulesConfig;
  rotation_templates: any[];
  approval_chains: Record<string, { levels: number; approver_roles: string[] }>;
  salary_components: Array<{ code: string; name: string; type: 'earning' | 'deduction'; pf_applicable: boolean; esi_applicable: boolean }>;
  statutory_settings: StatutorySettingsConfig;
  notice_periods_days: Record<string, number>;
  exit_checklist_items: string[];
  letter_template_codes: Record<string, string>;
  attendance_rules: AttendanceRulesConfig;
}

export const DEFAULT_HR_SETTINGS: HrSettings = {
  leave_types: [
    { code: 'CL', name: 'Casual Leave', annual_entitlement: 12, carry_forward_max: 0, encashable: false },
    { code: 'SL', name: 'Sick Leave', annual_entitlement: 12, carry_forward_max: 0, encashable: false, requires_document_days: 3 },
    { code: 'EL', name: 'Earned Leave', annual_entitlement: 15, carry_forward_max: 30, encashable: true },
    { code: 'ML', name: 'Maternity Leave', annual_entitlement: 182, carry_forward_max: 0, encashable: false },
    { code: 'PL', name: 'Paternity Leave', annual_entitlement: 15, carry_forward_max: 0, encashable: false },
    { code: 'CO', name: 'Compensatory Off', annual_entitlement: 0, carry_forward_max: 5, encashable: false },
    { code: 'LWP', name: 'Leave Without Pay', annual_entitlement: 0, carry_forward_max: 0, encashable: false },
    { code: 'DL', name: 'Duty Leave', annual_entitlement: 10, carry_forward_max: 0, encashable: false },
  ],
  holiday_calendars: {
    '2026': [
      { date: '2026-01-26', name: 'Republic Day', branch_ids: [] },
      { date: '2026-08-15', name: 'Independence Day', branch_ids: [] },
      { date: '2026-10-02', name: 'Gandhi Jayanti', branch_ids: [] },
    ],
  },
  roster_rules: {
    min_rest_hours_between_shifts: 11,
    max_consecutive_nights: 3,
    max_weekly_hours: 48,
    occupancy_nurse_ratio_rule: 'occupancy',
    default_ward_nurse_ratio: 6,
    icu_nurse_ratio: 1,
    nicu_nurse_ratio: 2,
  },
  rotation_templates: [],
  approval_chains: {
    leave: { levels: 1, approver_roles: ['hod', 'hr_executive'] },
    roster_swap: { levels: 1, approver_roles: ['roster_manager'] },
    salary_advance: { levels: 2, approver_roles: ['hr_executive', 'finance_manager'] },
    payroll_run: { levels: 2, approver_roles: ['payroll_officer', 'hospital_admin'] },
  },
  salary_components: [
    { code: 'BASIC', name: 'Basic Salary', type: 'earning', pf_applicable: true, esi_applicable: true },
    { code: 'HRA', name: 'House Rent Allowance', type: 'earning', pf_applicable: false, esi_applicable: true },
    { code: 'CONV', name: 'Conveyance Allowance', type: 'earning', pf_applicable: false, esi_applicable: true },
    { code: 'SPEC', name: 'Special Allowance', type: 'earning', pf_applicable: false, esi_applicable: true },
    { code: 'OT', name: 'Overtime Pay', type: 'earning', pf_applicable: false, esi_applicable: true },
    { code: 'NIGHT', name: 'Night Shift Allowance', type: 'earning', pf_applicable: false, esi_applicable: true },
    { code: 'ONCALL', name: 'On-Call Allowance', type: 'earning', pf_applicable: false, esi_applicable: true },
  ],
  statutory_settings: {
    pf_enabled: true,
    pf_employee_percent: 12.0,
    pf_employer_percent: 12.0,
    pf_wage_ceiling: 15000,
    esi_enabled: true,
    esi_employee_percent: 0.75,
    esi_employer_percent: 3.25,
    esi_wage_ceiling: 21000,
    pt_enabled: true,
    pt_state: 'Telangana',
    tds_method: 'declared_monthly',
    gratuity_eligible_years: 5,
  },
  notice_periods_days: {
    permanent: 60,
    probation: 30,
    contract: 30,
    consultant: 60,
    visiting: 0,
    trainee: 15,
  },
  exit_checklist_items: [
    'id_card_returned',
    'uniform_scrubs_returned',
    'access_keys_fobs_returned',
    'hospital_devices_returned',
    'department_handover_signed',
    'pharmacy_narcotics_cleared',
    'accounts_cash_cleared',
    'it_credentials_cleared',
  ],
  letter_template_codes: {
    offer: 'OFFER_LETTER',
    appointment: 'APPOINTMENT_LETTER',
    relieving: 'RELIEVING_LETTER',
    experience: 'EXPERIENCE_LETTER',
  },
  attendance_rules: {
    late_grace_minutes: 15,
    half_day_minimum_hours: 4,
    full_day_minimum_hours: 8,
    overtime_threshold_minutes: 60,
    night_shift_allowance_rate: 250.0,
    on_call_allowance_rate: 500.0,
    device_keys: [],
  },
};

/**
 * Retrieves merged HR settings for a tenant hospital.
 */
export async function getHrSettings(hospitalId: string): Promise<HrSettings> {
  const row = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'hr',
      },
    },
  });

  if (!row?.value) {
    return DEFAULT_HR_SETTINGS;
  }

  const custom = row.value as Partial<HrSettings>;
  return {
    ...DEFAULT_HR_SETTINGS,
    ...custom,
    roster_rules: {
      ...DEFAULT_HR_SETTINGS.roster_rules,
      ...(custom.roster_rules || {}),
    },
    statutory_settings: {
      ...DEFAULT_HR_SETTINGS.statutory_settings,
      ...(custom.statutory_settings || {}),
    },
    attendance_rules: {
      ...DEFAULT_HR_SETTINGS.attendance_rules,
      ...(custom.attendance_rules || {}),
    },
  };
}

/**
 * Updates HR settings for a tenant hospital.
 */
export async function updateHrSettings(
  hospitalId: string,
  settings: Partial<HrSettings>,
): Promise<HrSettings> {
  const current = await getHrSettings(hospitalId);
  const updated: HrSettings = {
    ...current,
    ...settings,
    roster_rules: {
      ...current.roster_rules,
      ...(settings.roster_rules || {}),
    },
    statutory_settings: {
      ...current.statutory_settings,
      ...(settings.statutory_settings || {}),
    },
    attendance_rules: {
      ...current.attendance_rules,
      ...(settings.attendance_rules || {}),
    },
  };

  await prisma.hospitalSetting.upsert({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'hr',
      },
    },
    create: {
      hospitalId,
      section: 'hr',
      value: updated as any,
    },
    update: {
      value: updated as any,
    },
  });

  return updated;
}
