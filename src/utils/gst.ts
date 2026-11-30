import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../db/prisma';

export interface GstResult {
  taxableAmount: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  total: Decimal;
}

/**
 * Calculate GST amounts.
 * If hospital state === company state → CGST + SGST (split equally).
 * Otherwise → IGST.
 */
export async function calculateGst(
  amount: number,
  discount: number,
  gstPercent: number,
  hospitalState: string,
): Promise<GstResult> {
  const companySetting = await prisma.platformSetting.findUnique({ where: { key: 'company' } });
  const companyState = companySetting ? String((companySetting.value as Record<string, unknown>).state ?? '') : '';

  const taxable = new Decimal(amount).minus(new Decimal(discount));
  const gstAmount = taxable.times(new Decimal(gstPercent)).dividedBy(100).toDecimalPlaces(2);

  const isSameState = companyState && hospitalState &&
    companyState.toLowerCase().trim() === hospitalState.toLowerCase().trim();

  if (isSameState) {
    const half = gstAmount.dividedBy(2).toDecimalPlaces(2);
    const otherHalf = gstAmount.minus(half); // handles rounding
    return {
      taxableAmount: taxable,
      cgst: half,
      sgst: otherHalf,
      igst: new Decimal(0),
      total: taxable.plus(gstAmount),
    };
  } else {
    return {
      taxableAmount: taxable,
      cgst: new Decimal(0),
      sgst: new Decimal(0),
      igst: gstAmount,
      total: taxable.plus(gstAmount),
    };
  }
}
