import { prisma } from '../../../db/prisma';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../config/hospitalDefaults';
import { ALL_ROLE_TEMPLATES } from '../../../config/roleTemplates';
import { audit } from '../../../utils/audit';
import {
  DEFAULT_HIGH_ALERT_DRUGS,
  DEFAULT_DOSE_SLOT_TIMES,
  DEFAULT_VITALS_INTERVAL_HOURS,
  DEFAULT_VITALS_OVERDUE_GRACE_MINUTES,
  DEFAULT_VITAL_THRESHOLDS,
} from '../nurse/common/clinicalSettings';
import { DEFAULT_EWS_TABLE } from '../clinical/observations/ews';

export async function bootstrapHospital(hospitalId: string, actorId?: string): Promise<void> {
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
  });
  if (!hospital) return;

  // 1. Initialize hospital_settings sections if missing
  const sectionsToInit: Array<{ section: string; value: Record<string, unknown> }> = [
    {
      section: 'profile',
      value: {
        name: hospital.name,
        legal_name: hospital.legalName,
        email: hospital.email,
        phone: hospital.phone,
        address: hospital.addressLine1,
        city: hospital.city,
        state: hospital.state,
        pincode: hospital.pincode,
        gstin: hospital.gstin,
        pan: hospital.pan,
        registration_no: hospital.registrationNo,
        opd_timings: '09:00 - 18:00 (Mon - Sat)',
        emergency_phone: hospital.phone,
        speciality_centres: [],
      },
    },
    { section: 'shifts', value: FACTORY_HOSPITAL_DEFAULTS.shifts as unknown as Record<string, unknown> },
    { section: 'escalation', value: FACTORY_HOSPITAL_DEFAULTS.escalation as unknown as Record<string, unknown> },
    {
      section: 'clinical',
      value: {
        results_gating: FACTORY_HOSPITAL_DEFAULTS.results_gating,
        vitals_required_by_department: FACTORY_HOSPITAL_DEFAULTS.vitals_required_by_department,
        allow_verbal_orders_hours: 24,
        controlled_drug_witness_required: true,
        high_alert_drugs: DEFAULT_HIGH_ALERT_DRUGS,
        dose_slot_times: DEFAULT_DOSE_SLOT_TIMES,
        ews_table: DEFAULT_EWS_TABLE,
        vital_thresholds: DEFAULT_VITAL_THRESHOLDS,
        vitals_interval_hours: DEFAULT_VITALS_INTERVAL_HOURS,
        vitals_overdue_grace_minutes: DEFAULT_VITALS_OVERDUE_GRACE_MINUTES,
        urine_output_alert: { enabled: false, ml_per_kg_per_hour: 0.5, window_hours: 6 },
      },
    },
    { section: 'billing', value: FACTORY_HOSPITAL_DEFAULTS.billing as unknown as Record<string, unknown> },
    { section: 'cash_ledger', value: FACTORY_HOSPITAL_DEFAULTS.cash_ledger as unknown as Record<string, unknown> },
    { section: 'pharmacy', value: FACTORY_HOSPITAL_DEFAULTS.pharmacy as unknown as Record<string, unknown> },
    { section: 'accounts', value: FACTORY_HOSPITAL_DEFAULTS.accounts as unknown as Record<string, unknown> },
    {
      section: 'numbering',
      value: {
        patient: { prefix: 'UHID-', start: 1, digits: 6, fyReset: false },
        ipd: { prefix: 'IPD-', start: 1, digits: 5, fyReset: true },
        opd_visit: { prefix: 'OPD-', start: 1, digits: 6, fyReset: true },
        bill: { prefix: 'BILL-', start: 1, digits: 6, fyReset: true },
        receipt: { prefix: 'REC-', start: 1, digits: 6, fyReset: true },
        deposit: { prefix: 'DEP-', start: 1, digits: 5, fyReset: true },
        refund: { prefix: 'REF-', start: 1, digits: 5, fyReset: true },
        approval: { prefix: 'APP-', start: 1, digits: 5, fyReset: false },
        inspection: { prefix: 'INS-', start: 1, digits: 4, fyReset: true },
        task: { prefix: 'TSK-', start: 1, digits: 6, fyReset: false },
        po: { prefix: 'PO-', start: 1, digits: 5, fyReset: true },
        grn: { prefix: 'GRN-', start: 1, digits: 5, fyReset: true },
        mrd: { prefix: 'MRD-', start: 1, digits: 5, fyReset: false },
        coupon: { prefix: 'CPN-', start: 1, digits: 6, fyReset: false },
        incident: { prefix: 'INC-', start: 1, digits: 6, fyReset: false },
        mlc: { prefix: 'MLC-', start: 1, digits: 5, fyReset: true },
        case: { prefix: 'CASE-', start: 1, digits: 5, fyReset: true },
        payer_invoice: { prefix: 'PINV-', start: 1, digits: 5, fyReset: true },
        payment_out: { prefix: 'VCH-', start: 1, digits: 6, fyReset: true },
        petty_cash: { prefix: 'PCV-', start: 1, digits: 5, fyReset: true },
        main_ledger: { prefix: 'MLG-', start: 1, digits: 5, fyReset: true },
        bank_deposit: { prefix: 'BDS-', start: 1, digits: 5, fyReset: true },
      },
    },
    { section: 'print', value: FACTORY_HOSPITAL_DEFAULTS.print as unknown as Record<string, unknown> },
    {
      section: 'notifications',
      value: {
        inspections: FACTORY_HOSPITAL_DEFAULTS.inspections,
        report_schedules: [],
        channels_enabled: { sms: true, email: true, whatsapp: false, in_app: true },
      },
    },
    { section: 'live_tracking', value: FACTORY_HOSPITAL_DEFAULTS.live_tracking as unknown as Record<string, unknown> },
    {
      section: 'opd',
      value: {
        default_slot_minutes: 15,
        priority_tokens: true,
        queue_screens: [],
        counter_billing: FACTORY_HOSPITAL_DEFAULTS.counter_billing,
      },
    },
    { section: 'counters', value: {} },
    {
      section: 'it',
      value: {
        print_routing: { places: {} },
        ticket_targets: {
          urgent: { response_min: 15, resolve_min: 60 },
          high: { response_min: 30, resolve_min: 240 },
          normal: { response_min: 120, resolve_min: 720 },
          low: { response_min: 240, resolve_min: 1440 },
        },
        patient_care_location_ids: [],
        auto_close_days: 3,
        health_thresholds: {
          lab_analyser: { expected_interval_min: 30, amber_failures: 3, red_failures: 5, window_min: 60 },
          pacs: { expected_interval_min: 60, amber_failures: 2, red_failures: 5, window_min: 60 },
          attendance: { expected_interval_min: 120, amber_failures: 2, red_failures: 4, window_min: 60 },
          sms: { expected_interval_min: 60, amber_failures: 5, red_failures: 10, window_min: 60 },
          whatsapp: { expected_interval_min: 60, amber_failures: 5, red_failures: 10, window_min: 60 },
          email: { expected_interval_min: 60, amber_failures: 5, red_failures: 10, window_min: 60 },
          payment_gateway: { expected_interval_min: 60, amber_failures: 2, red_failures: 5, window_min: 60 },
          abdm: { expected_interval_min: 120, amber_failures: 3, red_failures: 6, window_min: 120 },
        },
        downtime: {
          back_entry_hours: 24,
          banner_text: 'System Downtime in effect.',
          readiness_checklist: ['paper_forms_stocked', 'downtime_printouts_verified', 'backup_power_ready'],
          printout_max_age_min: 120,
        },
        security_watch: {
          failed_logins_per_user: 5,
          failed_logins_per_ip: 15,
          window_min: 15,
          unusual_hours: { start: '23:00', end: '05:00' },
          allowed_networks: [],
        },
        integration_event_retention_days: 30,
      },
    },
    {
      section: 'setup_wizard',
      value: {
        completed_steps: ['profile'],
        current_step: 'departments',
        is_completed: false,
      },
    },
  ];

  for (const item of sectionsToInit) {
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: item.section } },
      create: { hospitalId, section: item.section, value: item.value as object, version: 1 },
      update: {}, // keep existing if already present
    });
  }

  // 2. Seed hospital copies of role templates in roles table
  let adminRoleId: string | null = null;

  for (const t of ALL_ROLE_TEMPLATES) {
    const existing = await prisma.role.findUnique({
      where: { hospitalId_code: { hospitalId, code: t.code } },
    });

    if (!existing) {
      const created = await prisma.role.create({
        data: {
          hospitalId,
          code: t.code,
          name: t.name,
          baseRoleCode: t.roleCode,
          subRoleCode: t.parentRoleCode ? t.roleCode : null,
          isCustom: false,
          templateVersion: 1,
          description: t.description,
          permissions: t.permissions as object,
          status: 'active',
          createdBy: actorId ?? null,
        },
      });
      if (t.code === 'ROLE_HOSPITAL_ADMIN') {
        adminRoleId = created.id;
      }
    } else if (t.code === 'ROLE_HOSPITAL_ADMIN') {
      adminRoleId = existing.id;
    }
  }

  // 3. Link existing hospital_admin users
  if (adminRoleId) {
    await prisma.user.updateMany({
      where: { hospitalId, role: 'hospital_admin', roleId: null },
      data: { roleId: adminRoleId, subRole: 'hospital_admin' },
    });
  }

  await audit({
    hospitalId,
    userId: actorId ?? null,
    userRole: 'system',
    action: 'hospital.bootstrap',
    module: 'setup',
    newValues: { hospitalId, sectionsCount: sectionsToInit.length },
  });
}
