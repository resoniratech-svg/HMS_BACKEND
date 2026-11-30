import { Prisma } from '@prisma/client';
import { IST } from './dates';

type Tx = Prisma.TransactionClient;
export type NumberKind = 'hospital' | 'invoice' | 'ticket' | 'import';

/**
 * Allocates the next number of a kind (spec 14.2). Must be called with the transaction
 * that inserts the record: the `counters` row stays locked (SELECT … FOR UPDATE) until that
 * transaction commits, and if the insert fails the increment rolls back with it, so numbers
 * never repeat and never skip.
 *
 *   hospital  HSP0001
 *   invoice   INV/2026-27/0001  (prefix from billing.invoice_prefix, sequence per financial year)
 *   ticket    TKT000001
 *   import    IMP000001
 */
export async function allocateNumber(tx: Tx, kind: NumberKind, date: Date = new Date()): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ value: Record<string, unknown> }>>`
    SELECT value FROM platform_settings WHERE key = 'counters' FOR UPDATE
  `;
  if (rows.length === 0) throw new Error('platform_settings.counters is missing — run the seed');
  const counters = rows[0].value ?? {};

  let next: number;
  let updated: Record<string, unknown>;
  let formatted: string;

  if (kind === 'invoice') {
    const fy = getFinancialYear(date);
    const perYear = (counters.invoice ?? {}) as Record<string, number>;
    next = Number(perYear[fy] ?? 0) + 1;
    updated = { ...counters, invoice: { ...perYear, [fy]: next } };
    formatted = `${await invoicePrefix(tx)}/${fy}/${String(next).padStart(4, '0')}`;
  } else {
    next = Number(counters[kind] ?? 0) + 1;
    updated = { ...counters, [kind]: next };
    const [prefix, pad] = { hospital: ['HSP', 4], ticket: ['TKT', 6], import: ['IMP', 6] }[kind] as [string, number];
    formatted = `${prefix}${String(next).padStart(pad, '0')}`;
  }

  await tx.platformSetting.update({
    where: { key: 'counters' },
    data: { value: updated as Prisma.InputJsonValue },
  });
  return formatted;
}

async function invoicePrefix(tx: Tx): Promise<string> {
  const billing = await tx.platformSetting.findUnique({ where: { key: 'billing' } });
  const prefix = String((billing?.value as Record<string, unknown> | null)?.invoice_prefix ?? 'INV').trim();
  return prefix || 'INV';
}

/** Indian financial year (April–March) of the IST date, e.g. "2026-27" */
export function getFinancialYear(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: 'numeric' }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const fyStart = month >= 4 ? year : year - 1;
  return `${fyStart}-${String(fyStart + 1).slice(2)}`;
}
