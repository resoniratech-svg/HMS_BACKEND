import { Prisma } from '@prisma/client';

export type DecimalLike = number | string | Prisma.Decimal;

export class DecimalHelper {
  /**
   * Convert any number/string/Decimal into a Prisma.Decimal safely.
   */
  static toDecimal(val: DecimalLike | null | undefined): Prisma.Decimal {
    if (val === null || val === undefined || val === '') {
      return new Prisma.Decimal(0);
    }
    if (val instanceof Prisma.Decimal) {
      return val;
    }
    return new Prisma.Decimal(val);
  }

  /**
   * Rounds a decimal value to standard 2 decimal places.
   */
  static round(val: DecimalLike, dp = 2): Prisma.Decimal {
    const d = this.toDecimal(val);
    return new Prisma.Decimal(d.toFixed(dp));
  }

  /**
   * Returns numeric float representation (for JSON serialization).
   */
  static toNumber(val: DecimalLike | null | undefined, dp = 2): number {
    return Number(this.round(this.toDecimal(val), dp).toFixed(dp));
  }

  /**
   * Sum multiple values with decimal precision.
   */
  static add(...vals: (DecimalLike | null | undefined)[]): Prisma.Decimal {
    return vals.reduce<Prisma.Decimal>(
      (acc, curr) => acc.add(this.toDecimal(curr)),
      new Prisma.Decimal(0)
    );
  }

  /**
   * Subtract b from a (a - b).
   */
  static sub(a: DecimalLike, b: DecimalLike): Prisma.Decimal {
    return this.toDecimal(a).sub(this.toDecimal(b));
  }

  /**
   * Multiply two values (a * b).
   */
  static mul(a: DecimalLike, b: DecimalLike): Prisma.Decimal {
    return this.toDecimal(a).mul(this.toDecimal(b));
  }

  /**
   * Divide a by b (a / b). Returns 0 if b is 0.
   */
  static div(a: DecimalLike, b: DecimalLike): Prisma.Decimal {
    const d2 = this.toDecimal(b);
    if (d2.isZero()) return new Prisma.Decimal(0);
    return this.toDecimal(a).div(d2);
  }

  /**
   * Compute GST breakdown from a gross tax-inclusive amount.
   * taxable = gross / (1 + gstPercent / 100)
   * cgst = (gross - taxable) / 2
   * sgst = gross - taxable - cgst
   */
  static calcTaxInclusiveGst(
    gross: DecimalLike,
    gstPercent: DecimalLike
  ): {
    gross: number;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalGst: number;
  } {
    const g = this.round(gross);
    const p = this.toDecimal(gstPercent);

    if (p.isZero()) {
      const gNum = this.toNumber(g);
      return { gross: gNum, taxable: gNum, cgst: 0, sgst: 0, igst: 0, totalGst: 0 };
    }

    const divisor = new Prisma.Decimal(1).add(p.div(100));
    const taxable = this.round(g.div(divisor));
    const totalGstDec = g.sub(taxable);
    const cgst = this.round(totalGstDec.div(2));
    const sgst = this.round(totalGstDec.sub(cgst));

    return {
      gross: this.toNumber(g),
      taxable: this.toNumber(taxable),
      cgst: this.toNumber(cgst),
      sgst: this.toNumber(sgst),
      igst: 0,
      totalGst: this.toNumber(totalGstDec),
    };
  }

  /**
   * Compute GST from a tax-exclusive base amount.
   * totalGst = taxable * (gstPercent / 100)
   * gross = taxable + totalGst
   */
  static calcTaxExclusiveGst(
    taxable: DecimalLike,
    gstPercent: DecimalLike
  ): {
    gross: number;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalGst: number;
  } {
    const t = this.round(taxable);
    const p = this.toDecimal(gstPercent);
    const totalGstDec = this.round(t.mul(p).div(100));
    const cgst = this.round(totalGstDec.div(2));
    const sgst = this.round(totalGstDec.sub(cgst));
    const gross = t.add(totalGstDec);

    return {
      gross: this.toNumber(gross),
      taxable: this.toNumber(t),
      cgst: this.toNumber(cgst),
      sgst: this.toNumber(sgst),
      igst: 0,
      totalGst: this.toNumber(totalGstDec),
    };
  }

  /**
   * Calculates TDS deduction given base amount and rate percent.
   */
  static calcTds(base: DecimalLike, ratePercent: DecimalLike): {
    gross: number;
    tdsAmount: number;
    net: number;
  } {
    const g = this.round(base);
    const r = this.toDecimal(ratePercent);
    const tds = this.round(g.mul(r).div(100));
    const net = g.sub(tds);

    return {
      gross: this.toNumber(g),
      tdsAmount: this.toNumber(tds),
      net: this.toNumber(net),
    };
  }

  /**
   * Safe comparison helper: a > b
   */
  static isGreaterThan(a: DecimalLike, b: DecimalLike): boolean {
    return this.toDecimal(a).gt(this.toDecimal(b));
  }

  /**
   * Safe comparison helper: a >= b
   */
  static isGreaterOrEqual(a: DecimalLike, b: DecimalLike): boolean {
    return this.toDecimal(a).gte(this.toDecimal(b));
  }

  /**
   * Safe comparison helper: a < b
   */
  static isLessThan(a: DecimalLike, b: DecimalLike): boolean {
    return this.toDecimal(a).lt(this.toDecimal(b));
  }

  /**
   * Safe comparison helper: a == b
   */
  static isEqual(a: DecimalLike, b: DecimalLike): boolean {
    return this.toDecimal(a).eq(this.toDecimal(b));
  }
}
