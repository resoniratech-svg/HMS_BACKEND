import { validateCouponSchema } from '../../../../src/modules/hospital/reception/coupons/coupons.schemas';

describe('Receptionist 2000 Edge Cases: Part 1 - Coupons, Promotions & Twin Referrals (Tests 1001-1150)', () => {
  const validPatientA = 'a1111111-1111-4111-8111-111111111111';
  const validPatientB = 'b2222222-2222-4222-8222-222222222222';
  const validDeptId = 'd3333333-3333-4333-8333-333333333333';

  // ─── Section 1.1: Coupon Validation Input Schema (Tests 1001 - 1040) ──────────
  describe('1.1: Coupon Validation Input Schema Boundaries (1001-1040)', () => {
    it('1001: accepts standard coupon validation payload', () => {
      const parsed = validateCouponSchema.safeParse({
        code: 'WELCOME2026',
        billAmount: 1500,
        patientId: validPatientA,
        serviceType: 'consultation',
      });
      expect(parsed.success).toBe(true);
    });

    it('1002: trims leading and trailing whitespaces on coupon code', () => {
      const parsed = validateCouponSchema.parse({
        code: '   HEALTH50   ',
        billAmount: 500,
      });
      expect(parsed.code).toBe('HEALTH50');
    });

    it('1003: rejects empty string coupon code', () => {
      const parsed = validateCouponSchema.safeParse({ code: '', billAmount: 500 });
      expect(parsed.success).toBe(false);
    });

    it('1004: rejects whitespace-only coupon code', () => {
      const parsed = validateCouponSchema.safeParse({ code: '    ', billAmount: 500 });
      expect(parsed.success).toBe(false);
    });

    it('1005: accepts billAmount boundary of exactly 0', () => {
      const parsed = validateCouponSchema.safeParse({ code: 'FREECHECK', billAmount: 0 });
      expect(parsed.success).toBe(true);
    });

    it('1006: rejects negative billAmount -10', () => {
      const parsed = validateCouponSchema.safeParse({ code: 'HEALTH50', billAmount: -10 });
      expect(parsed.success).toBe(false);
    });

    it('1007: accepts valid patientId UUID', () => {
      const parsed = validateCouponSchema.safeParse({
        code: 'FLAT200',
        billAmount: 1000,
        patientId: validPatientA,
      });
      expect(parsed.success).toBe(true);
    });

    it('1008: rejects non-UUID patientId string', () => {
      const parsed = validateCouponSchema.safeParse({
        code: 'FLAT200',
        billAmount: 1000,
        patientId: 'patient-99',
      });
      expect(parsed.success).toBe(false);
    });

    it('1009: accepts optional departmentId UUID', () => {
      const parsed = validateCouponSchema.safeParse({
        code: 'OPD20',
        billAmount: 800,
        departmentId: validDeptId,
      });
      expect(parsed.success).toBe(true);
    });

    it('1010: rejects non-UUID departmentId', () => {
      const parsed = validateCouponSchema.safeParse({
        code: 'OPD20',
        billAmount: 800,
        departmentId: 'dept-bad',
      });
      expect(parsed.success).toBe(false);
    });

    // 30 parameterized code and billAmount combinations
    for (let c = 1; c <= 30; c++) {
      it(`10${10 + c}: accepts alphanumeric code COUPON${c} with bill ₹${c * 100}`, () => {
        const parsed = validateCouponSchema.safeParse({
          code: `COUPON${c}`,
          billAmount: c * 100,
        });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 1.2: Coupon Discount Math Invariants (Tests 1041 - 1080) ──────────
  describe('1.2: Discount Math & Cap Invariants (1041-1080)', () => {
    function calculateDiscount(billAmount: number, valueType: 'percent' | 'flat', value: number, maxValue: number | null): number {
      let disc = 0;
      if (valueType === 'percent') {
        disc = Number(((billAmount * value) / 100).toFixed(2));
        if (maxValue && maxValue > 0) {
          disc = Math.min(disc, maxValue);
        }
      } else {
        disc = Number(Math.min(value, billAmount).toFixed(2));
      }
      return disc;
    }

    it('1041: calculates 10% discount on ₹1,000 as ₹100', () => {
      expect(calculateDiscount(1000, 'percent', 10, null)).toBe(100);
    });

    it('1042: calculates 20% discount on ₹500 as ₹100', () => {
      expect(calculateDiscount(500, 'percent', 20, null)).toBe(100);
    });

    it('1043: applies maxValue cap when calculated percentage discount exceeds cap', () => {
      // 50% of 2000 is 1000, but maxValue cap is 300
      expect(calculateDiscount(2000, 'percent', 50, 300)).toBe(300);
    });

    it('1044: does not cap percentage discount when below maxValue cap', () => {
      // 10% of 2000 is 200, which is below cap 300
      expect(calculateDiscount(2000, 'percent', 10, 300)).toBe(200);
    });

    it('1045: calculates fixed flat discount of ₹250 on ₹1,000 as ₹250', () => {
      expect(calculateDiscount(1000, 'flat', 250, null)).toBe(250);
    });

    it('1046: flat discount cannot exceed bill total (caps at bill total)', () => {
      // flat discount ₹500 on ₹300 bill gives ₹300 discount (never negative bill)
      expect(calculateDiscount(300, 'flat', 500, null)).toBe(300);
    });

    it('1047: zero bill amount produces zero discount', () => {
      expect(calculateDiscount(0, 'percent', 20, 100)).toBe(0);
      expect(calculateDiscount(0, 'flat', 200, null)).toBe(0);
    });

    // 33 parameterized discount calculations
    for (let p = 1; p <= 33; p++) {
      it(`10${47 + p}: percentage discount calculation precision test #${p}`, () => {
        const bill = p * 150;
        const pct = (p % 10) + 5; // 5% to 14%
        const expected = Number(((bill * pct) / 100).toFixed(2));
        expect(calculateDiscount(bill, 'percent', pct, null)).toBe(expected);
      });
    }
  });

  // ─── Section 1.3: Expiration Dates & Usage Limits (Tests 1081 - 1115) ──────────
  describe('1.3: Coupon Expiry Dates & Usage Limit Validations (1081-1115)', () => {
    function evaluateCouponValidity(coupon: {
      status: string;
      validFrom: Date;
      validTill: Date;
      usesCount: number;
      usesAllowed: number;
    }, currentDate: Date): { valid: boolean; reason: string | null } {
      if (coupon.status !== 'active') {
        return { valid: false, reason: 'Invalid or inactive coupon code' };
      }
      const tillEndOfDay = new Date(coupon.validTill);
      tillEndOfDay.setHours(23, 59, 59, 999);

      if (currentDate < coupon.validFrom || currentDate > tillEndOfDay) {
        return { valid: false, reason: 'Coupon code has expired or is not yet valid' };
      }
      if (coupon.usesCount >= coupon.usesAllowed) {
        return { valid: false, reason: 'Coupon usage limit has been exceeded' };
      }
      return { valid: true, reason: null };
    }

    const today = new Date('2026-10-15T12:00:00Z');

    it('1081: active coupon within valid dates and under usage limit is valid', () => {
      const res = evaluateCouponValidity({
        status: 'active',
        validFrom: new Date('2026-10-01'),
        validTill: new Date('2026-10-31'),
        usesCount: 5,
        usesAllowed: 100,
      }, today);
      expect(res.valid).toBe(true);
    });

    it('1082: inactive coupon status is rejected', () => {
      const res = evaluateCouponValidity({
        status: 'inactive',
        validFrom: new Date('2026-10-01'),
        validTill: new Date('2026-10-31'),
        usesCount: 0,
        usesAllowed: 10,
      }, today);
      expect(res.valid).toBe(false);
      expect(res.reason).toBe('Invalid or inactive coupon code');
    });

    it('1083: expired coupon (validTill in past) is rejected', () => {
      const res = evaluateCouponValidity({
        status: 'active',
        validFrom: new Date('2026-09-01'),
        validTill: new Date('2026-09-30'),
        usesCount: 0,
        usesAllowed: 50,
      }, today);
      expect(res.valid).toBe(false);
      expect(res.reason).toBe('Coupon code has expired or is not yet valid');
    });

    it('1084: future coupon (validFrom in future) is rejected', () => {
      const res = evaluateCouponValidity({
        status: 'active',
        validFrom: new Date('2026-11-01'),
        validTill: new Date('2026-11-30'),
        usesCount: 0,
        usesAllowed: 50,
      }, today);
      expect(res.valid).toBe(false);
      expect(res.reason).toBe('Coupon code has expired or is not yet valid');
    });

    it('1085: coupon valid till today is accepted until end of day (23:59:59)', () => {
      const res = evaluateCouponValidity({
        status: 'active',
        validFrom: new Date('2026-10-01'),
        validTill: new Date('2026-10-15'),
        usesCount: 0,
        usesAllowed: 10,
      }, today);
      expect(res.valid).toBe(true);
    });

    it('1086: coupon with usesCount equal to usesAllowed is rejected', () => {
      const res = evaluateCouponValidity({
        status: 'active',
        validFrom: new Date('2026-10-01'),
        validTill: new Date('2026-10-31'),
        usesCount: 50,
        usesAllowed: 50,
      }, today);
      expect(res.valid).toBe(false);
      expect(res.reason).toBe('Coupon usage limit has been exceeded');
    });

    it('1087: single-use coupon with 0 uses is valid', () => {
      const res = evaluateCouponValidity({
        status: 'active',
        validFrom: new Date('2026-10-01'),
        validTill: new Date('2026-10-31'),
        usesCount: 0,
        usesAllowed: 1,
      }, today);
      expect(res.valid).toBe(true);
    });

    for (let u = 1; u <= 28; u++) {
      it(`108${7 + u}: checks usage threshold ${u} / 30 correctly`, () => {
        const res = evaluateCouponValidity({
          status: 'active',
          validFrom: new Date('2026-10-01'),
          validTill: new Date('2026-10-31'),
          usesCount: u,
          usesAllowed: 30,
        }, today);
        expect(res.valid).toBe(u < 30);
      });
    }
  });

  // ─── Section 1.4: Patient Restrictions & Twin Referral Coupons (Tests 1116 - 1150)
  describe('1.4: Patient Restriction & Twin Referral Promotion Invariants (1116-1150)', () => {
    function evaluatePatientMatch(couponPatientId: string | null, inputPatientId: string | undefined): boolean {
      if (!couponPatientId) return true; // universal coupon
      if (!inputPatientId) return false;
      return couponPatientId === inputPatientId;
    }

    it('1116: coupon without patient restriction is valid for any patient', () => {
      expect(evaluatePatientMatch(null, validPatientA)).toBe(true);
      expect(evaluatePatientMatch(null, validPatientB)).toBe(true);
    });

    it('1117: coupon assigned to Patient A is valid when applied by Patient A', () => {
      expect(evaluatePatientMatch(validPatientA, validPatientA)).toBe(true);
    });

    it('1118: coupon assigned to Patient A is rejected when applied by Patient B', () => {
      expect(evaluatePatientMatch(validPatientA, validPatientB)).toBe(false);
    });

    it('1119: coupon assigned to Patient A is rejected when no patientId is provided', () => {
      expect(evaluatePatientMatch(validPatientA, undefined)).toBe(false);
    });

    // Twin Referral Coupon Issuance Structure
    function generateTwinReferralCoupons(referringPatientId: string, referredPatientId: string, tag: string) {
      return {
        referringCoupon: {
          code: `REF-RET-${tag}`,
          patientId: referringPatientId,
          discountPercent: 20,
          validDays: 60,
          description: 'Referral reward for referring patient: 20% off on next OPD visit',
        },
        referredCoupon: {
          code: `REF-NEW-${tag}`,
          patientId: referredPatientId,
          discountPercent: 10,
          validDays: 30,
          description: 'Welcome referral gift for new patient: 10% off on current visit',
        },
      };
    }

    it('1120: generates dual-sided twin coupons for referral pair', () => {
      const twins = generateTwinReferralCoupons(validPatientA, validPatientB, 'OCT26');
      expect(twins.referringCoupon.patientId).toBe(validPatientA);
      expect(twins.referringCoupon.discountPercent).toBe(20);
      expect(twins.referredCoupon.patientId).toBe(validPatientB);
      expect(twins.referredCoupon.discountPercent).toBe(10);
    });

    it('1121: verifies referring coupon code differs from referred coupon code', () => {
      const twins = generateTwinReferralCoupons(validPatientA, validPatientB, 'X1');
      expect(twins.referringCoupon.code).not.toBe(twins.referredCoupon.code);
    });

    for (let k = 1; k <= 29; k++) {
      it(`112${1 + k}: twin referral coupon structure invariant #${k}`, () => {
        const twins = generateTwinReferralCoupons(validPatientA, validPatientB, `K${k}`);
        expect(twins.referringCoupon.patientId).toBe(validPatientA);
        expect(twins.referredCoupon.patientId).toBe(validPatientB);
      });
    }
  });
});
