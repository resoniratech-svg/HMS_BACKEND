import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { ItSettingsInput } from './settings.schemas';
import { Prisma } from '@prisma/client';

export const DEFAULT_IT_SETTINGS: ItSettingsInput = {
  print_routing: {},
  ticket_targets: {
    urgent: { response_min: 15, resolve_min: 120 },
    high: { response_min: 30, resolve_min: 240 },
    normal: { response_min: 60, resolve_min: 480 },
    low: { response_min: 120, resolve_min: 1440 },
  },
  patient_care_location_ids: [],
  auto_close_days: 3,
  health_thresholds: {
    lab_interfaces: { expected_interval_min: 15, amber_failures: 3, red_failures: 5, window_min: 60 },
    lab_analyser: { expected_interval_min: 15, amber_failures: 3, red_failures: 5, window_min: 60 },
    pacs: { expected_interval_min: 30, amber_failures: 2, red_failures: 4, window_min: 60 },
    hr: { expected_interval_min: 60, amber_failures: 2, red_failures: 3, window_min: 120 },
    attendance: { expected_interval_min: 60, amber_failures: 2, red_failures: 3, window_min: 120 },
    notifications: { expected_interval_min: 10, amber_failures: 5, red_failures: 10, window_min: 60 },
    sms: { expected_interval_min: 10, amber_failures: 5, red_failures: 10, window_min: 60 },
    whatsapp: { expected_interval_min: 10, amber_failures: 5, red_failures: 10, window_min: 60 },
    email: { expected_interval_min: 10, amber_failures: 5, red_failures: 10, window_min: 60 },
    payment_gateway: { expected_interval_min: 30, amber_failures: 2, red_failures: 4, window_min: 60 },
    abdm: { expected_interval_min: 60, amber_failures: 3, red_failures: 6, window_min: 120 },
  },
  downtime: {
    back_entry_hours: 24,
    banner_text: 'Hospital System Maintenance in effect.',
    readiness_checklist: [
      'emergency_forms_printed',
      'ipd_ward_backup_charts_ready',
      'backup_power_generator_online',
    ],
    printout_max_age_min: 60,
  },
  security_watch: {
    failed_logins_per_user: 5,
    failed_logins_per_ip: 10,
    window_min: 15,
    unusual_hours: { start: 23, end: 5 },
    allowed_networks: [],
  },
  integration_event_retention_days: 90,
};

export async function getItSettings(hospitalId: string): Promise<ItSettingsInput> {
  const setting = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'it',
      },
    },
  });

  if (!setting || !setting.value || typeof setting.value !== 'object') {
    return DEFAULT_IT_SETTINGS;
  }

  const val = setting.value as Record<string, any>;
  return {
    print_routing: val.print_routing ?? DEFAULT_IT_SETTINGS.print_routing,
    ticket_targets: { ...DEFAULT_IT_SETTINGS.ticket_targets, ...(val.ticket_targets ?? {}) },
    patient_care_location_ids: val.patient_care_location_ids ?? DEFAULT_IT_SETTINGS.patient_care_location_ids,
    auto_close_days: val.auto_close_days ?? DEFAULT_IT_SETTINGS.auto_close_days,
    health_thresholds: { ...DEFAULT_IT_SETTINGS.health_thresholds, ...(val.health_thresholds ?? {}) },
    downtime: { ...DEFAULT_IT_SETTINGS.downtime, ...(val.downtime ?? {}) },
    security_watch: { ...DEFAULT_IT_SETTINGS.security_watch, ...(val.security_watch ?? {}) },
    integration_event_retention_days:
      val.integration_event_retention_days ?? DEFAULT_IT_SETTINGS.integration_event_retention_days,
  };
}

export async function updateItSettings(
  hospitalId: string,
  actorId: string,
  input: ItSettingsInput,
): Promise<ItSettingsInput> {
  const current = await getItSettings(hospitalId);
  const merged = {
    ...current,
    ...input,
    ticket_targets: input.ticket_targets
      ? { ...current.ticket_targets, ...input.ticket_targets }
      : current.ticket_targets,
    health_thresholds: input.health_thresholds
      ? { ...current.health_thresholds, ...input.health_thresholds }
      : current.health_thresholds,
    downtime: input.downtime ? { ...current.downtime, ...input.downtime } : current.downtime,
    security_watch: input.security_watch
      ? { ...current.security_watch, ...input.security_watch }
      : current.security_watch,
  };

  await prisma.hospitalSetting.upsert({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'it',
      },
    },
    create: {
      hospitalId,
      section: 'it',
      value: merged as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: merged as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it.settings.update',
    module: 'it',
    oldValues: current,
    newValues: merged,
  });

  return merged;
}
