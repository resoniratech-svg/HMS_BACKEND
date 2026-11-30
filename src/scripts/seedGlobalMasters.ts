import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';

type Seed = { code: string; name: string; data: Record<string, unknown> };

// Section 6 starting rows. Re-runnable: missing rows are created; rows never edited in the portal
// (updated_by is null) are brought up to the section 6 fields; edited rows are left alone.

export const DEFAULT_PROCEDURES: Seed[] = [
  { code: 'PROC_APP', name: 'Appendectomy', data: { speciality: 'General Surgery', typical_duration_minutes: 60, anaesthesia_type: 'GA', is_surgery: true } },
  { code: 'PROC_CHOLE', name: 'Laparoscopic Cholecystectomy', data: { speciality: 'General Surgery', typical_duration_minutes: 90, anaesthesia_type: 'GA', is_surgery: true } },
  { code: 'PROC_HERNIA', name: 'Inguinal Hernia Repair', data: { speciality: 'General Surgery', typical_duration_minutes: 60, anaesthesia_type: 'spinal', is_surgery: true } },
  { code: 'PROC_CS', name: 'Caesarean Section (LSCS)', data: { speciality: 'Obstetrics & Gynaecology', typical_duration_minutes: 45, anaesthesia_type: 'spinal', is_surgery: true } },
  { code: 'PROC_NVD', name: 'Normal Vaginal Delivery', data: { speciality: 'Obstetrics & Gynaecology', typical_duration_minutes: 30, anaesthesia_type: 'local', is_surgery: false } },
  { code: 'PROC_TKR', name: 'Total Knee Replacement', data: { speciality: 'Orthopaedics', typical_duration_minutes: 120, anaesthesia_type: 'spinal', is_surgery: true } },
  { code: 'PROC_THR', name: 'Total Hip Replacement', data: { speciality: 'Orthopaedics', typical_duration_minutes: 120, anaesthesia_type: 'spinal', is_surgery: true } },
  { code: 'PROC_CAT', name: 'Cataract Surgery (Phaco)', data: { speciality: 'Ophthalmology', typical_duration_minutes: 30, anaesthesia_type: 'local', is_surgery: true } },
  { code: 'PROC_ENDO', name: 'Upper GI Endoscopy', data: { speciality: 'Gastroenterology', typical_duration_minutes: 20, anaesthesia_type: 'local', is_surgery: false } },
  { code: 'PROC_COLO', name: 'Colonoscopy', data: { speciality: 'Gastroenterology', typical_duration_minutes: 30, anaesthesia_type: 'local', is_surgery: false } },
  { code: 'PROC_CORO', name: 'Coronary Angiography (CAG)', data: { speciality: 'Cardiology', typical_duration_minutes: 45, anaesthesia_type: 'local', is_surgery: false } },
  { code: 'PROC_PTCA', name: 'Coronary Angioplasty (PTCA)', data: { speciality: 'Cardiology', typical_duration_minutes: 90, anaesthesia_type: 'local', is_surgery: true } },
  { code: 'PROC_TONSIL', name: 'Tonsillectomy', data: { speciality: 'ENT', typical_duration_minutes: 45, anaesthesia_type: 'GA', is_surgery: true } },
  { code: 'PROC_SEPT', name: 'Septoplasty', data: { speciality: 'ENT', typical_duration_minutes: 60, anaesthesia_type: 'GA', is_surgery: true } },
  { code: 'PROC_TURP', name: 'Transurethral Resection of Prostate (TURP)', data: { speciality: 'Urology', typical_duration_minutes: 60, anaesthesia_type: 'spinal', is_surgery: true } },
  { code: 'PROC_URSL', name: 'Ureteroscopic Lithotripsy (URSL)', data: { speciality: 'Urology', typical_duration_minutes: 45, anaesthesia_type: 'spinal', is_surgery: true } },
  { code: 'PROC_DEBRID', name: 'Surgical Wound Debridement', data: { speciality: 'General Surgery', typical_duration_minutes: 30, anaesthesia_type: 'local', is_surgery: true } },
  { code: 'PROC_SUT', name: 'Laceration Suturing', data: { speciality: 'Emergency Medicine', typical_duration_minutes: 20, anaesthesia_type: 'local', is_surgery: false } },
  { code: 'PROC_INC_DRN', name: 'Incision & Drainage (I&D)', data: { speciality: 'General Surgery', typical_duration_minutes: 20, anaesthesia_type: 'local', is_surgery: false } },
  { code: 'PROC_DIAL', name: 'Haemodialysis Session', data: { speciality: 'Nephrology', typical_duration_minutes: 240, anaesthesia_type: 'none', is_surgery: false } },
  { code: 'PROC_CHEST_TUBE', name: 'Intercostal Chest Tube Insertion (ICD)', data: { speciality: 'Pulmonology', typical_duration_minutes: 30, anaesthesia_type: 'local', is_surgery: false } },
];

// Codes from section 6, including topical and cosmetic forms
export const DEFAULT_DOSAGE_FORMS: Seed[] = [
  { code: 'TAB', name: 'Tablet', data: { print_prefix: 'TAB', default_unit: 'tab', route: 'oral' } },
  { code: 'CAP', name: 'Capsule', data: { print_prefix: 'CAP', default_unit: 'tab', route: 'oral' } },
  { code: 'SYP', name: 'Syrup / Suspension', data: { print_prefix: 'SYP', default_unit: 'ml', route: 'oral' } },
  { code: 'INJ', name: 'Injection', data: { print_prefix: 'INJ', default_unit: 'ml', route: 'iv' } },
  { code: 'LOTION', name: 'Lotion', data: { print_prefix: 'LOTION', default_unit: 'application', route: 'topical' } },
  { code: 'CREAM', name: 'Cream', data: { print_prefix: 'CREAM', default_unit: 'application', route: 'topical' } },
  { code: 'GEL', name: 'Gel', data: { print_prefix: 'GEL', default_unit: 'application', route: 'topical' } },
  { code: 'OINT', name: 'Ointment', data: { print_prefix: 'OINT', default_unit: 'application', route: 'topical' } },
  { code: 'SHAMPOO', name: 'Shampoo', data: { print_prefix: 'SHAMPOO', default_unit: 'application', route: 'topical' } },
  { code: 'SOAP', name: 'Soap / Cleanser', data: { print_prefix: 'SOAP', default_unit: 'application', route: 'topical' } },
  { code: 'OIL', name: 'Oil', data: { print_prefix: 'OIL', default_unit: 'application', route: 'topical' } },
  { code: 'DROPS', name: 'Drops (Eye / Ear / Nasal)', data: { print_prefix: 'DROPS', default_unit: 'drops', route: 'ophthalmic' } },
  { code: 'INHALER', name: 'Inhaler / Rotacap / Respules', data: { print_prefix: 'INHALER', default_unit: 'application', route: 'inhalation' } },
  { code: 'OTH', name: 'Other', data: { print_prefix: '', default_unit: 'application' } },
];
// Earlier rows replaced by the section 6 codes: deactivated (never deleted) when never edited
const REPLACED_DOSAGE_FORMS: Record<string, string> = { SYR: 'SYP', INH: 'INHALER', PATCH: 'OTH' };

export const DEFAULT_FREQUENCIES: Seed[] = [
  { code: 'DAILY', name: 'Daily', data: { times_per_week: 7 } },
  { code: 'ALT_DAYS', name: 'Alternate days', data: { times_per_week: 3.5 } },
  { code: 'WEEKLY_1', name: 'Weekly once', data: { times_per_week: 1 } },
  { code: 'WEEKLY_2', name: 'Weekly twice', data: { times_per_week: 2 } },
  { code: 'WEEKLY_3', name: 'Weekly thrice', data: { times_per_week: 3 } },
  { code: 'MONTHLY', name: 'Monthly', data: { times_per_week: 0.25 } },
  { code: 'SOS', name: 'SOS', data: { times_per_week: null } },
];
// Earlier dose-pattern rows (1-0-1 …) stay; they get times_per_week so they validate like the rest
const LEGACY_FREQUENCY_TIMES: Record<string, number | null> = {
  '1-0-1': 7, '1-1-1': 7, '1-0-0': 7, '0-0-1': 7, STAT: null, Q4H: 7, Q6H: 7, Q8H: 7, EMPTY_STOMACH: 7, WEEKLY: 1,
};

export const DEFAULT_BED_TYPES: Seed[] = [
  { code: 'general', name: 'General', data: { is_critical_care: false, default_nurse_ratio: '1:6' } },
  { code: 'semi_private', name: 'Semi-private', data: { is_critical_care: false, default_nurse_ratio: '1:4' } },
  { code: 'private', name: 'Private', data: { is_critical_care: false, default_nurse_ratio: '1:3' } },
  { code: 'icu', name: 'ICU', data: { is_critical_care: true, default_nurse_ratio: '1:2' } },
  { code: 'nicu', name: 'NICU', data: { is_critical_care: true, default_nurse_ratio: '1:1' } },
  { code: 'isolation', name: 'Isolation', data: { is_critical_care: false, default_nurse_ratio: '1:2' } },
  { code: 'day_care', name: 'Day-care', data: { is_critical_care: false, default_nurse_ratio: '1:6' } },
  { code: 'labour', name: 'Labour', data: { is_critical_care: false, default_nurse_ratio: '1:2' } },
];

export const DEFAULT_INSPECTION_CHECKLISTS: Seed[] = [
  {
    code: 'NABH_CORE',
    name: 'NABH 5th Edition Core Hospital Checklist',
    data: {
      authority: 'nabh',
      area: 'Hospital Wide',
      pass_score: 85,
      items: [
        { question: 'Are patient identification protocols followed (2 identifiers)?', expected: 'Yes', weight: 10 },
        { question: 'Is medication reconciliation performed at admission and transfer?', expected: 'Yes', weight: 10 },
        { question: 'Are emergency code call systems (Code Blue) tested monthly?', expected: 'Yes', weight: 10 },
        { question: 'Is biomedical waste segregation strictly compliant with CPCB guidelines?', expected: 'Yes', weight: 10 },
        { question: 'Are fire safety NOC and equipment inspection dates valid?', expected: 'Yes', weight: 10 },
      ],
    },
  },
  {
    code: 'FIRE_SAFETY_INSP',
    name: 'Hospital Fire & Life Safety Audit',
    data: {
      authority: 'fire_safety',
      area: 'All Buildings',
      pass_score: 90,
      items: [
        { question: 'Are fire exits unblocked and illuminated?', expected: 'Yes', weight: 20 },
        { question: 'Are fire extinguishers in-date and pressure gauge in green zone?', expected: 'Yes', weight: 20 },
        { question: 'Is smoke detection and alarm panel operational?', expected: 'Yes', weight: 20 },
      ],
    },
  },
  {
    code: 'DRUG_INSPECTOR_AUDIT',
    name: 'Drug Inspector Statutory Pharmacy Audit',
    data: {
      authority: 'drug_inspector',
      area: 'Pharmacy & Drug Store',
      pass_score: 95,
      items: [
        { question: 'Is Schedule H1 register updated with doctor name, patient name, and batch number?', expected: 'Yes', weight: 25 },
        { question: 'Are cold chain vaccines/insulins maintained at 2-8 deg C with temperature log?', expected: 'Yes', weight: 25 },
        { question: 'Is expired stock segregated in a locked Quarantine area?', expected: 'Yes', weight: 25 },
      ],
    },
  },
  {
    code: 'INTERNAL_CLINICAL_AUDIT',
    name: 'Internal Clinical Governance & Prescription Audit',
    data: {
      authority: 'internal',
      area: 'OPD & IPD',
      pass_score: 80,
      items: [
        { question: 'Are prescriptions legible with capital letters and generic composition?', expected: 'Yes', weight: 20 },
        { question: 'Are antibiotic prescriptions accompanied by clinical indication?', expected: 'Yes', weight: 20 },
      ],
    },
  },
];

export const DEFAULT_EXPENDITURE_CATEGORIES: Seed[] = [
  { code: 'STATIONERY', name: 'Stationery & Printing Paper', data: { approval_needed_above: 1000 } },
  { code: 'COURIER', name: 'Courier & Postal Expenses', data: { approval_needed_above: 500 } },
  { code: 'MINOR_REPAIR', name: 'Minor Repairs & Plumbing/Electrical', data: { approval_needed_above: 2000 } },
  { code: 'REFRESHMENTS', name: 'Duty Staff Tea & Refreshments', data: { approval_needed_above: 500 } },
  { code: 'TRANSPORT', name: 'Emergency Patient Transport / Fuel', data: { approval_needed_above: 1500 } },
  { code: 'HOUSEKEEPING_CONSUMABLES', name: 'Daily Cleaning & Mop Consumables', data: { approval_needed_above: 1000 } },
  { code: 'OTHER', name: 'Miscellaneous Petty Cash Expenditure', data: { approval_needed_above: 500 } },
];

export const DEFAULT_DRUG_SCHEDULES: Seed[] = [
  { code: 'H', name: 'Schedule H (Prescription Drug)', data: { prescription_required: true, register_required: false } },
  { code: 'H1', name: 'Schedule H1 (Statutory Register Required)', data: { prescription_required: true, register_required: true } },
  { code: 'X', name: 'Schedule X (Narcotics & Psychotropics)', data: { prescription_required: true, register_required: true } },
  { code: 'G', name: 'Schedule G (Medical Supervision Required)', data: { prescription_required: true, register_required: false } },
  { code: 'S', name: 'Schedule S (Cosmetics & Toiletries Standards)', data: { prescription_required: false, register_required: false } },
  { code: 'OTC', name: 'Over The Counter (General Sale)', data: { prescription_required: false, register_required: false } },
];

// Drug rows from the earlier model stored a dosage form name; section 6 stores the master code
const DOSAGE_FORM_NAME_TO_CODE: Record<string, string> = {
  tablet: 'TAB', tab: 'TAB', capsule: 'CAP', cap: 'CAP', syrup: 'SYP', suspension: 'SYP', syp: 'SYP', syr: 'SYP',
  injection: 'INJ', inj: 'INJ', lotion: 'LOTION', cream: 'CREAM', gel: 'GEL', ointment: 'OINT', oint: 'OINT',
  shampoo: 'SHAMPOO', soap: 'SOAP', oil: 'OIL', drops: 'DROPS', drop: 'DROPS', inhaler: 'INHALER', inh: 'INHALER',
};

async function upsertSeed(type: string, item: Seed): Promise<'created' | 'updated' | 'kept'> {
  const existing = await prisma.masterItem.findFirst({ where: { masterType: type, code: item.code, hospitalId: null } });
  if (!existing) {
    const created = await prisma.masterItem.create({ data: { masterType: type, code: item.code, name: item.name, data: item.data as object, status: 'active' } });
    await audit({ action: `master.${type}.seeded`, module: 'masters', entityId: created.id, userRole: 'system', newValues: { code: item.code } });
    return 'created';
  }
  if (existing.updatedBy) return 'kept';
  const merged = { ...(existing.data as Record<string, unknown>), ...item.data };
  if (JSON.stringify(merged) === JSON.stringify(existing.data) && existing.name === item.name) return 'kept';
  await prisma.masterItem.update({ where: { id: existing.id }, data: { name: item.name, data: merged as object } });
  await audit({
    action: `master.${type}.migrated`, module: 'masters', entityId: existing.id, userRole: 'system',
    oldValues: { name: existing.name, data: existing.data as Record<string, unknown> }, newValues: { name: item.name, data: merged },
  });
  return 'updated';
}

export async function seedGlobalMasters() {
  let totalCreated = 0;
  let totalUpdated = 0;
  const count = (r: string) => { if (r === 'created') totalCreated++; if (r === 'updated') totalUpdated++; };

  const seeds: Array<[string, Seed[]]> = [
    ['procedure', DEFAULT_PROCEDURES],
    ['dosage_form', DEFAULT_DOSAGE_FORMS],
    ['frequency', DEFAULT_FREQUENCIES],
    ['bed_type', DEFAULT_BED_TYPES],
    ['inspection_checklist', DEFAULT_INSPECTION_CHECKLISTS],
    ['expenditure_category', DEFAULT_EXPENDITURE_CATEGORIES],
    ['drug_schedule', DEFAULT_DRUG_SCHEDULES],
  ];
  for (const [type, items] of seeds) for (const item of items) count(await upsertSeed(type, item));

  // Earlier rows: dosage forms replaced by section 6 codes, frequency patterns, bed types and procedures
  for (const [code, replacement] of Object.entries(REPLACED_DOSAGE_FORMS)) {
    const row = await prisma.masterItem.findFirst({ where: { masterType: 'dosage_form', code, hospitalId: null } });
    if (!row || row.updatedBy || row.status === 'inactive') continue;
    await prisma.masterItem.update({ where: { id: row.id }, data: { status: 'inactive' } });
    await audit({ action: 'master.dosage_form.inactive', module: 'masters', entityId: row.id, userRole: 'system', oldValues: { status: row.status }, newValues: { status: 'inactive', replacedBy: replacement } });
    totalUpdated++;
  }
  for (const [code, times] of Object.entries(LEGACY_FREQUENCY_TIMES)) {
    const row = await prisma.masterItem.findFirst({ where: { masterType: 'frequency', code, hospitalId: null } });
    if (!row || row.updatedBy || 'times_per_week' in (row.data as object)) continue;
    count(await upsertSeed('frequency', { code, name: row.name, data: { times_per_week: times } }));
  }
  for (const row of await prisma.masterItem.findMany({ where: { masterType: 'bed_type', updatedBy: null } })) {
    const d = row.data as Record<string, unknown>;
    if ('is_critical_care' in d) continue;
    count(await upsertSeed('bed_type', {
      code: row.code, name: row.name,
      data: { is_critical_care: d.category === 'icu', default_nurse_ratio: typeof d.nurse_to_patient_ratio === 'string' ? d.nurse_to_patient_ratio : '1:6' },
    }));
  }

  // Drug rows: dosage form name → master code, composition → composition_text
  for (const row of await prisma.masterItem.findMany({ where: { masterType: 'drug' } })) {
    const d = { ...(row.data as Record<string, unknown>) };
    let changed = false;
    if (typeof d.dosage_form === 'string') {
      const code = DOSAGE_FORM_NAME_TO_CODE[d.dosage_form.trim().toLowerCase()];
      if (code && code !== d.dosage_form) { d.dosage_form = code; changed = true; }
    }
    if ('composition' in d) {
      if (d.composition_text === undefined) d.composition_text = d.composition;
      delete d.composition;
      changed = true;
    }
    if (!changed) continue;
    await prisma.masterItem.update({ where: { id: row.id }, data: { data: d as object } });
    await audit({ action: 'master.drug.migrated', module: 'masters', entityId: row.id, userRole: 'system', oldValues: { data: row.data as Record<string, unknown> }, newValues: { data: d } });
    totalUpdated++;
  }

  console.log(`✅ Global masters: ${totalCreated} created, ${totalUpdated} migrated`);
  return { totalCreated, totalUpdated };
}

// Allow direct CLI invocation
if (require.main === module) {
  seedGlobalMasters()
    .catch((err) => {
      console.error('Failed to seed global masters:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
