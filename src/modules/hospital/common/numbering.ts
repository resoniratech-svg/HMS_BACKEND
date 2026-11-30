import { prisma } from '../../../db/prisma';

export interface NumberingConfig {
  prefix: string;
  start: number;
  digits?: number;
  fyReset?: boolean;
}

export type NumberingSequenceKey =
  | 'patient'
  | 'ipd'
  | 'opd'
  | 'opd_visit'
  | 'emergency'
  | 'daycare'
  | 'bill'
  | 'receipt'
  | 'deposit'
  | 'refund'
  | 'ledger'
  | 'order'
  | 'approval'
  | 'inspection'
  | 'licence'
  | 'task'
  | 'po'
  | 'grn'
  | 'requisition'
  | 'issue'
  | 'adjustment'
  | 'transfer'
  | 'stock_audit'
  | 'stock_return'
  | 'mrd'
  | 'coupon'
  | 'incident'
  | 'mlc'
  // Laboratory sequence keys
  | 'barcode'
  | 'lab_report'
  | 'blood_donor'
  | 'blood_unit'
  | 'crossmatch'
  // Radiology sequence keys
  | 'accession'
  | 'radiology_report'
  | 'pcpndt_register'
  // Pharmacy sequence keys
  | 'dispensation'
  | 'recall'
  | 'purchase_request'
  // Accounts sequence keys
  | 'payer_case'
  | 'payer_invoice'
  | 'payment_out'
  | 'petty_cash'
  | 'main_ledger'
  | 'bank_deposit'
  // HR sequence keys
  | 'employee'
  | 'job_opening'
  | 'leave_request'
  // IT sequence keys
  | 'downtime'
  | 'it_ticket'
  // MOD sequence keys
  | 'mod_shift'
  // Marketing sequence keys
  | 'partner'
  | 'field_visit'
  | 'camp'
  | 'camp_slip'
  | 'lead'
  | 'campaign';

const DEFAULT_NUMBERING_CONFIGS: Record<NumberingSequenceKey, NumberingConfig> = {
  patient: { prefix: 'UHID-', start: 1, digits: 6, fyReset: false },
  ipd: { prefix: 'IPD-', start: 1, digits: 5, fyReset: true },
  opd: { prefix: 'OPD-', start: 1, digits: 6, fyReset: true },
  opd_visit: { prefix: 'OPD-', start: 1, digits: 6, fyReset: true },
  emergency: { prefix: 'ER-', start: 1, digits: 5, fyReset: true },
  daycare: { prefix: 'DC-', start: 1, digits: 5, fyReset: true },
  bill: { prefix: 'BILL-', start: 1, digits: 6, fyReset: true },
  receipt: { prefix: 'REC-', start: 1, digits: 6, fyReset: true },
  deposit: { prefix: 'DEP-', start: 1, digits: 5, fyReset: true },
  refund: { prefix: 'REF-', start: 1, digits: 5, fyReset: true },
  ledger: { prefix: 'CSH-', start: 1, digits: 6, fyReset: false },
  order: { prefix: 'ORD-', start: 1, digits: 6, fyReset: true },
  approval: { prefix: 'APP-', start: 1, digits: 5, fyReset: false },
  inspection: { prefix: 'INS-', start: 1, digits: 4, fyReset: true },
  licence: { prefix: 'LIC-', start: 1, digits: 4, fyReset: false },
  task: { prefix: 'TSK-', start: 1, digits: 6, fyReset: false },
  po: { prefix: 'PO-', start: 1, digits: 5, fyReset: true },
  grn: { prefix: 'GRN-', start: 1, digits: 5, fyReset: true },
  requisition: { prefix: 'REQ-', start: 1, digits: 5, fyReset: true },
  issue: { prefix: 'ISS-', start: 1, digits: 5, fyReset: true },
  adjustment: { prefix: 'ADJ-', start: 1, digits: 5, fyReset: true },
  transfer: { prefix: 'TRF-', start: 1, digits: 5, fyReset: true },
  stock_audit: { prefix: 'AUD-', start: 1, digits: 5, fyReset: true },
  stock_return: { prefix: 'RET-', start: 1, digits: 5, fyReset: true },
  mrd: { prefix: 'MRD-', start: 1, digits: 5, fyReset: false },
  coupon: { prefix: 'CPN-', start: 1, digits: 6, fyReset: false },
  incident: { prefix: 'INC-', start: 1, digits: 6, fyReset: false },
  mlc: { prefix: 'MLC-', start: 1, digits: 5, fyReset: true },
  // Laboratory numbering defaults
  barcode: { prefix: 'LAB-', start: 1, digits: 6, fyReset: true },
  lab_report: { prefix: 'REP-', start: 1, digits: 6, fyReset: true },
  blood_donor: { prefix: 'DON-', start: 1, digits: 5, fyReset: false },
  blood_unit: { prefix: 'UNT-', start: 1, digits: 6, fyReset: true },
  crossmatch: { prefix: 'XM-', start: 1, digits: 5, fyReset: true },
  // Radiology numbering defaults
  accession: { prefix: 'ACC-', start: 1, digits: 6, fyReset: true },
  radiology_report: { prefix: 'RAD-', start: 1, digits: 6, fyReset: true },
  pcpndt_register: { prefix: 'PNDT-', start: 1, digits: 5, fyReset: true },
  // Pharmacy numbering defaults
  dispensation: { prefix: 'DSP-', start: 1, digits: 6, fyReset: true },
  recall: { prefix: 'RCL-', start: 1, digits: 5, fyReset: false },
  purchase_request: { prefix: 'PR-', start: 1, digits: 5, fyReset: true },
  // Accounts numbering defaults
  payer_case: { prefix: 'CASE-', start: 1, digits: 5, fyReset: true },
  payer_invoice: { prefix: 'PINV-', start: 1, digits: 5, fyReset: true },
  payment_out: { prefix: 'VCH-', start: 1, digits: 6, fyReset: true },
  petty_cash: { prefix: 'PCV-', start: 1, digits: 5, fyReset: true },
  main_ledger: { prefix: 'MLG-', start: 1, digits: 5, fyReset: true },
  bank_deposit: { prefix: 'BDS-', start: 1, digits: 5, fyReset: true },
  // HR numbering defaults
  employee: { prefix: 'EMP-', start: 1, digits: 5, fyReset: false },
  job_opening: { prefix: 'JOB-', start: 1, digits: 4, fyReset: true },
  leave_request: { prefix: 'LEV-', start: 1, digits: 5, fyReset: true },
  // IT numbering defaults
  downtime: { prefix: 'DT-', start: 1, digits: 5, fyReset: true },
  it_ticket: { prefix: 'IT-', start: 1, digits: 6, fyReset: false },
  // MOD numbering defaults
  mod_shift: { prefix: 'MOD-', start: 1, digits: 5, fyReset: true },
  // Marketing numbering defaults
  partner: { prefix: 'REF-', start: 1001, digits: 4, fyReset: false },
  field_visit: { prefix: 'VISIT-', start: 1, digits: 5, fyReset: true },
  camp: { prefix: 'CMP-', start: 1, digits: 4, fyReset: true },
  camp_slip: { prefix: 'SLIP-', start: 1, digits: 5, fyReset: false },
  lead: { prefix: 'LEAD-', start: 1, digits: 5, fyReset: true },
  campaign: { prefix: 'CMPN-', start: 1, digits: 4, fyReset: true },
};

function getFinancialYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-12
  // Indian FY is April-March
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = String(startYear + 1).slice(-2);
  return `${startYear}-${endYearShort}`;
}

/**
 * Concurrency-safe sequence numbering generator:
 * - Locks hospital_settings row for section 'counters' with SELECT ... FOR UPDATE
 * - Increments counter and formats with prefix and zero padding
 * - Honors financial-year reset if configured
 */
export async function getNextSequenceNumber(
  hospitalId: string,
  key: NumberingSequenceKey,
): Promise<string> {
  return prisma.$transaction(async (tx) => {
    // 1. Fetch numbering configuration
    const settingsRow = await tx.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'numbering' } },
    });
    const configs = ((settingsRow?.value as unknown) as Record<string, NumberingConfig>) ?? {};
    const config: NumberingConfig = configs[key] ?? DEFAULT_NUMBERING_CONFIGS[key];

    // 2. Fetch and lock 'counters' row with SELECT ... FOR UPDATE
    const rows = await tx.$queryRawUnsafe<Array<{ value: unknown; version: number }>>(
      `SELECT value, version FROM hospital_settings WHERE hospital_id = $1::uuid AND section = 'counters' FOR UPDATE`,
      hospitalId,
    );

    let counters: Record<string, { current: number; fy?: string }> = {};
    let version = 1;

    if (rows && rows.length > 0) {
      counters = (rows[0].value as Record<string, { current: number; fy?: string }>) ?? {};
      version = rows[0].version;
    } else {
      // Initialize counters row if absent
      await tx.$executeRawUnsafe(
        `INSERT INTO hospital_settings (hospital_id, section, value, version, updated_at)
         VALUES ($1::uuid, 'counters', '{}'::jsonb, 1, now())
         ON CONFLICT (hospital_id, section) DO NOTHING`,
        hospitalId,
      );
    }

    const currentFy = getFinancialYear();
    const entry = counters[key] ?? { current: (config.start ?? 1) - 1, fy: currentFy };

    // Reset if new financial year and fyReset is enabled
    if (config.fyReset && entry.fy !== currentFy) {
      entry.current = (config.start ?? 1) - 1;
      entry.fy = currentFy;
    }

    entry.current += 1;
    counters[key] = entry;

    await tx.$executeRawUnsafe(
      `UPDATE hospital_settings
       SET value = $1::jsonb, version = version + 1, updated_at = now()
       WHERE hospital_id = $2::uuid AND section = 'counters'`,
      JSON.stringify(counters),
      hospitalId,
    );

    const digits = config.digits ?? 5;
    const numStr = String(entry.current).padStart(digits, '0');
    const fyPart = config.fyReset ? `${currentFy}/` : '';
    return `${config.prefix ?? ''}${fyPart}${numStr}`;
  });
}
