import { prisma } from '../../../../db/prisma';

/**
 * One early-warning scorer for every portal (nurse vitals, shared observations). The scoring table is
 * configurable in hospital_settings 'clinical'.ews_table; the default is RCP NEWS2.
 */

/** A band scores `score` when value <= upTo; the last band (no upTo) catches the rest. Bands are ascending. */
export interface EwsBand {
  upTo?: number;
  score: number;
}

export interface EwsTable {
  rr: EwsBand[];
  spo2: EwsBand[];
  bp_sys: EwsBand[];
  pulse: EwsBand[];
  temp: EwsBand[];
  /** Score for supplemental oxygen */
  o2_support: number;
  /** Score when not Alert (AVPU V/P/U) or GCS below 15 */
  consciousness: number;
  /** Aggregate score from which risk is medium / high */
  medium_from: number;
  high_from: number;
  /** A single parameter scoring 3 makes the risk at least medium (NEWS2 "red score") */
  single_three_is_medium: boolean;
}

export const DEFAULT_EWS_TABLE: EwsTable = {
  rr: [{ upTo: 8, score: 3 }, { upTo: 11, score: 1 }, { upTo: 20, score: 0 }, { upTo: 24, score: 2 }, { score: 3 }],
  spo2: [{ upTo: 91, score: 3 }, { upTo: 93, score: 2 }, { upTo: 95, score: 1 }, { score: 0 }],
  bp_sys: [{ upTo: 90, score: 3 }, { upTo: 100, score: 2 }, { upTo: 110, score: 1 }, { upTo: 219, score: 0 }, { score: 3 }],
  pulse: [{ upTo: 40, score: 3 }, { upTo: 50, score: 1 }, { upTo: 90, score: 0 }, { upTo: 110, score: 1 }, { upTo: 130, score: 2 }, { score: 3 }],
  temp: [{ upTo: 35.0, score: 3 }, { upTo: 36.0, score: 1 }, { upTo: 38.0, score: 0 }, { upTo: 39.0, score: 1 }, { score: 2 }],
  o2_support: 2,
  consciousness: 3,
  medium_from: 5,
  high_from: 7,
  single_three_is_medium: true,
};

export interface EwsInput {
  rr?: number | null;
  spo2?: number | null;
  o2Support?: boolean | null;
  bpSys?: number | null;
  pulse?: number | null;
  avpu?: string | null;
  gcs?: number | null;
  temp?: number | null;
}

export interface EwsResult {
  score: number;
  system: 'NEWS2' | 'PEWS';
  riskLevel: 'low' | 'medium' | 'high';
  singleParameterExtreme: boolean;
  breakdown: Record<string, number>;
}

function bandScore(bands: EwsBand[], value: number): number {
  for (const b of bands) {
    if (b.upTo === undefined || value <= b.upTo) return b.score;
  }
  return bands[bands.length - 1]?.score ?? 0;
}

// Readings are banded at charting precision: temperature to 0.1 °C, the rest to whole numbers,
// so values between published bands (35.05 °C, 90.5 mmHg) never fall through
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Scores the readings present; null when none of RR, SpO2, systolic BP, pulse or temperature is given. */
export function scoreEws(input: EwsInput, table: EwsTable = DEFAULT_EWS_TABLE): EwsResult | null {
  const has = (v: unknown) => v !== undefined && v !== null && !(typeof v === 'number' && Number.isNaN(v));
  const { rr, spo2, o2Support, bpSys, pulse, avpu, gcs, temp } = input;
  if (![rr, spo2, bpSys, pulse, temp].some(has)) return null;

  const breakdown: Record<string, number> = {};
  if (has(rr)) breakdown.rr = bandScore(table.rr, Math.round(rr!));
  if (has(spo2)) breakdown.spo2 = bandScore(table.spo2, Math.round(spo2!));
  if (has(o2Support)) breakdown.o2Support = o2Support ? table.o2_support : 0;
  if (has(bpSys)) breakdown.bpSys = bandScore(table.bp_sys, Math.round(bpSys!));
  if (has(pulse)) breakdown.pulse = bandScore(table.pulse, Math.round(pulse!));
  if (has(avpu)) breakdown.consciousness = String(avpu).toUpperCase() === 'A' ? 0 : table.consciousness;
  else if (has(gcs)) breakdown.consciousness = gcs! >= 15 ? 0 : table.consciousness;
  if (has(temp)) breakdown.temp = bandScore(table.temp, round1(temp!));

  const score = Object.values(breakdown).reduce((a, b) => a + b, 0);
  const singleParameterExtreme = Object.entries(breakdown).some(([k, s]) => k !== 'o2Support' && s >= 3);
  let riskLevel: EwsResult['riskLevel'] = 'low';
  if (score >= table.high_from) riskLevel = 'high';
  else if (score >= table.medium_from || (table.single_three_is_medium && singleParameterExtreme)) riskLevel = 'medium';

  return { score, system: 'NEWS2', riskLevel, singleParameterExtreme, breakdown };
}

/** Scores a list of observation items (obsType / valueNum / valueText), as the shared observations API receives them. */
export function scoreEwsItems(
  items: Array<{ obsType: string; valueNum?: number | null; valueText?: string | null }>,
  table: EwsTable = DEFAULT_EWS_TABLE,
): EwsResult | null {
  const num = (t: string) => {
    const v = items.find((i) => i.obsType === t)?.valueNum;
    return v === undefined || v === null ? null : Number(v);
  };
  const o2 = items.find((i) => i.obsType === 'o2_support');
  const avpu = items.find((i) => i.obsType === 'avpu');
  return scoreEws(
    {
      rr: num('rr'),
      spo2: num('spo2'),
      bpSys: num('bp_sys'),
      pulse: num('pulse'),
      temp: num('temp'),
      gcs: num('gcs'),
      avpu: avpu?.valueText ?? null,
      o2Support: o2 ? Number(o2.valueNum) > 0 || /oxygen|o2|mask|cannula/i.test(o2.valueText ?? '') : null,
    },
    table,
  );
}

/** Hospital scoring table: hospital_settings 'clinical'.ews_table merged over the NEWS2 default. */
export async function getEwsTable(hospitalId: string): Promise<EwsTable> {
  const row = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'clinical' } },
  });
  const configured = ((row?.value ?? {}) as Record<string, any>).ews_table;
  if (!configured || typeof configured !== 'object') return DEFAULT_EWS_TABLE;
  return { ...DEFAULT_EWS_TABLE, ...configured };
}

/**
 * Display flag for a single reading outside the adult normal range (shown red in both portals).
 * Alerting uses the configurable thresholds in nurse/common/vitalsAlerts, not this flag.
 */
export function isOutOfNormalRange(obsType: string, valueNum?: number | null): boolean {
  if (valueNum === undefined || valueNum === null || Number.isNaN(valueNum)) return false;
  switch (obsType) {
    case 'temp':
      return valueNum < 35.5 || valueNum > 38.3;
    case 'pulse':
      return valueNum < 50 || valueNum > 100;
    case 'bp_sys':
      return valueNum < 90 || valueNum > 140;
    case 'bp_dia':
      return valueNum < 60 || valueNum > 90;
    case 'rr':
      return valueNum < 12 || valueNum > 20;
    case 'spo2':
      return valueNum < 94;
    case 'sugar':
      return valueNum < 70 || valueNum > 200;
    case 'gcs':
      return valueNum < 15;
    case 'pain':
      return valueNum >= 4;
    case 'ews':
      return valueNum >= 3;
    default:
      return false;
  }
}

/** Age in whole years on `at` (birthday-exact, not a year subtraction). */
export function ageInYears(dob: Date, at: Date = new Date()): number {
  let age = at.getUTCFullYear() - dob.getUTCFullYear();
  const m = at.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < dob.getUTCDate())) age--;
  return age;
}
