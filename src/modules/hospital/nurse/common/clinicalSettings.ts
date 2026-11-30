import { prisma } from '../../../../db/prisma';

// Defaults used when hospital_settings 'clinical' has no value (hospitals bootstrapped before the nurse portal)
export const DEFAULT_HIGH_ALERT_DRUGS = ['insulin', 'heparin', 'potassium chloride', 'kcl'];
// IST clock times for the positions of a dose pattern (morning-afternoon-[evening]-night)
export const DEFAULT_DOSE_SLOT_TIMES = { morning: '08:00', afternoon: '14:00', evening: '18:00', night: '21:00' };

export type DoseSlotTimes = typeof DEFAULT_DOSE_SLOT_TIMES;

export interface NurseClinicalSettings {
  highAlertDrugs: string[];
  doseSlotTimes: DoseSlotTimes;
}

export async function getNurseClinicalSettings(hospitalId: string): Promise<NurseClinicalSettings> {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  const value = (row?.value ?? {}) as Record<string, any>;
  return {
    highAlertDrugs: Array.isArray(value.high_alert_drugs)
      ? value.high_alert_drugs.map((d: unknown) => String(d).toLowerCase())
      : DEFAULT_HIGH_ALERT_DRUGS,
    doseSlotTimes: { ...DEFAULT_DOSE_SLOT_TIMES, ...(value.dose_slot_times ?? {}) },
  };
}

export interface VitalThresholds {
  /** Inclusive normal range per obs_type; a reading outside it is abnormal. Temperatures in °C. */
  [obsType: string]: { min?: number; max?: number };
}

// Spec PART C3 examples (systolic < 90, SpO2 < 92, pulse > 120, temperature > 102 °F = 38.9 °C)
export const DEFAULT_VITAL_THRESHOLDS: VitalThresholds = {
  bp_sys: { min: 90, max: 200 },
  spo2: { min: 92 },
  pulse: { min: 40, max: 120 },
  temp: { min: 35, max: 38.9 },
  rr: { min: 8, max: 30 },
  gcs: { min: 9 },
  sugar: { min: 70, max: 300 },
  fetal_hr: { min: 110, max: 160 },
};

async function clinicalValue(hospitalId: string): Promise<Record<string, any>> {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  return (row?.value ?? {}) as Record<string, any>;
}

// Ward default vitals interval (hours) by bed type when no doctor monitoring order applies
export const DEFAULT_VITALS_INTERVAL_HOURS: Record<string, number> = { default: 4, icu: 1, nicu: 1, labour: 1 };
export const DEFAULT_VITALS_OVERDUE_GRACE_MINUTES = 30;

export interface VitalsScheduleSettings {
  intervalHours: Record<string, number> & { default: number };
  overdueGraceMinutes: number;
}

/** hospital_settings 'clinical'.vitals_interval_hours (by bed type) and vitals_overdue_grace_minutes */
export async function getVitalsScheduleSettings(hospitalId: string): Promise<VitalsScheduleSettings> {
  const value = await clinicalValue(hospitalId);
  const intervals = { ...DEFAULT_VITALS_INTERVAL_HOURS, ...(value.vitals_interval_hours ?? {}) };
  return {
    intervalHours: intervals as VitalsScheduleSettings['intervalHours'],
    overdueGraceMinutes: Number(value.vitals_overdue_grace_minutes) >= 0 && value.vitals_overdue_grace_minutes !== undefined
      ? Number(value.vitals_overdue_grace_minutes)
      : DEFAULT_VITALS_OVERDUE_GRACE_MINUTES,
  };
}

export interface UrineOutputSettings {
  enabled: boolean;
  /** Alert when urine output over the window is below this rate */
  mlPerKgPerHour: number;
  windowHours: number;
}

/** hospital_settings 'clinical'.urine_output_alert: { enabled, ml_per_kg_per_hour, window_hours }; off unless enabled */
export async function getUrineOutputSettings(hospitalId: string): Promise<UrineOutputSettings> {
  const cfg = ((await clinicalValue(hospitalId)).urine_output_alert ?? {}) as Record<string, any>;
  return {
    enabled: cfg.enabled === true,
    mlPerKgPerHour: Number(cfg.ml_per_kg_per_hour) > 0 ? Number(cfg.ml_per_kg_per_hour) : 0.5,
    windowHours: Number(cfg.window_hours) > 0 ? Number(cfg.window_hours) : 6,
  };
}

/**
 * Whether OPD vitals are required for a department: the department's own vitals_required switch, then
 * clinical.vitals_required_by_department by speciality / department code, then its "default".
 */
export async function isOpdVitalsRequired(
  hospitalId: string,
  department: { code: string; specialityCode?: string | null; vitalsRequired?: boolean } | null,
): Promise<boolean> {
  if (department?.vitalsRequired === false) return false;
  const map = ((await clinicalValue(hospitalId)).vitals_required_by_department ?? {}) as Record<string, boolean>;
  const keys = [department?.specialityCode, department?.code].filter(Boolean).map((k) => String(k).toLowerCase());
  for (const k of keys) if (typeof map[k] === 'boolean') return map[k];
  return typeof map.default === 'boolean' ? map.default : true;
}

export interface ShiftWindow {
  name: string;
  start: Date;
  end: Date;
}

/**
 * The shift containing `at` from hospital_settings 'shifts' (general_ward or icu_nicu), with IST clock times;
 * shifts that cross midnight end on the next day.
 */
export async function getCurrentShift(hospitalId: string, at: Date = new Date(), area: 'general_ward' | 'icu_nicu' = 'general_ward'): Promise<ShiftWindow> {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'shifts' } },
  });
  const configured = ((row?.value ?? {}) as Record<string, any>)[area];
  const shifts: Array<{ start: string; end: string; name?: string }> =
    Array.isArray(configured) && configured.length
      ? configured
      : [{ start: '08:00', end: '17:00' }, { start: '17:00', end: '02:00' }, { start: '02:00', end: '08:00' }];

  const IST_MS = 330 * 60000;
  const istNow = new Date(at.getTime() + IST_MS);
  const istMidnightUtc = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - IST_MS;
  const minutes = (hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  // Check the shift starting today and the one that started yesterday (overnight shifts)
  for (const dayOffset of [0, -1]) {
    for (const s of shifts) {
      const startMin = minutes(s.start);
      let endMin = minutes(s.end);
      if (endMin <= startMin) endMin += 24 * 60;
      const start = new Date(istMidnightUtc + dayOffset * 86400000 + startMin * 60000);
      const end = new Date(istMidnightUtc + dayOffset * 86400000 + endMin * 60000);
      if (at >= start && at < end) return { name: s.name ?? `${s.start}-${s.end}`, start, end };
    }
  }
  // Settings with gaps: fall back to the last 8 hours
  return { name: 'current', start: new Date(at.getTime() - 8 * 3600000), end: at };
}

/** High-alert status is decided by the server from the hospital list, never by the client. */
export function isHighAlertOrder(
  order: { name: string; drugCode?: string | null; composition?: string | null },
  highAlertDrugs: string[],
): boolean {
  const haystack = [order.name, order.drugCode, order.composition].filter(Boolean).join(' ').toLowerCase();
  return highAlertDrugs.some((drug) => drug && haystack.includes(drug));
}
