import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';
import { validateRows, type ValidationContext } from '../../src/modules/imports/imports.service';

describe('Phase 6: Data Imports (drug_stock 20 cols, inspections_history, staff limits/caps), Support V2 Categories & Context, Dashboard Upgrades', () => {
  let accessToken: string;
  let testUserId: string;
  let testHospitalId: string;
  let testTicketId: string;
  let testPlanId: string;

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Phase6 Tester',
        email: `phase6_${Date.now()}@test.com`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testUserId = user.id;

    // Create a plan with V2 fields: roleUserCaps and accessFeatures
    const plan = await prisma.plan.create({
      data: {
        code: `P6_${Date.now()}`,
        name: 'Phase 6 V2 Plan',
        priceMonthly: 5000,
        priceYearly: 50000,
        maxUsers: 10,
        maxBeds: 20,
        maxBranches: 1,
        storageGb: 10,
        modules: [
          'registration', 'opd', 'ipd', 'nursing', 'housekeeping', 'billing',
          'reports', 'pharmacy', 'inspections', 'live_tracking', 'it_management',
        ],
        roleUserCaps: { doctor: 2, nurse: 5 },
        accessFeatures: ['web_portal', 'doctor_app', 'live_tracking'],
        status: 'active',
      },
    });
    testPlanId = plan.id;

    // Create a hospital to test support tickets and imports
    const hospital = await prisma.hospital.create({
      data: {
        code: `H6_${Math.floor(1000 + Math.random() * 9000)}`,
        name: 'Phase 6 Test Hospital',
        legalName: 'Phase 6 Test Hospital Pvt Ltd',
        hospitalType: 'multi_speciality',
        email: `hosp6_${Date.now()}@test.com`,
        phone: '9876543210',
        addressLine1: 'Test Address 1',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500001',
        subdomain: `hosp6-${Date.now()}`,
        planId: testPlanId,
        billingCycle: 'monthly',
        status: 'active',
        enabledModules: [
          'registration', 'opd', 'ipd', 'nursing', 'housekeeping', 'billing',
          'reports', 'pharmacy', 'inspections', 'live_tracking', 'it_management',
        ],
        limits: { maxUsers: 10, maxBeds: 20, maxBranches: 1, storageGb: 10, smsCredits: 100 },
        config: { defaultTariff: 'cash', emergencyEnabled: true },
      },
    });
    testHospitalId = hospital.id;

    const loginRes = await request(app)
      .post('/api/v1/superadmin/auth/login')
      .send({ emailOrMobile: user.email, password: 'ValidPass@123' });
    accessToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    if (testTicketId) {
      await prisma.supportTicket.deleteMany({ where: { id: testTicketId } });
    }
    await prisma.supportTicket.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.hospital.deleteMany({ where: { id: testHospitalId } });
    if (testPlanId) {
      await prisma.plan.delete({ where: { id: testPlanId } }).catch(() => {});
    }
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('1. Support Ticket V2 Categories & Context-Aware Ticket Detail', () => {
    it('creates tickets with the 5 new V2 categories and existing 13-role categories', async () => {
      const categories = [
        'clinical_workflow',
        'roles_permissions',
        'roster',
        'printing',
        'integrations',
        'billing_cash_ledger',
        'pharmacy_stock',
        'inspections',
        'live_tracking',
        'package_limits',
      ];

      for (const cat of categories) {
        const res = await request(app)
          .post('/api/v1/superadmin/support/tickets')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            hospitalId: testHospitalId,
            subject: `Issue regarding ${cat}`,
            description: `Detailed description for category ${cat}`,
            category: cat,
            priority: 'medium',
          });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.data.category).toBe(cat);
        testTicketId = res.body.data.id;
      }
    });

    it('GET /api/v1/superadmin/support/tickets/:id returns enriched hospitalContext with roleUserCaps and accessFeatures', async () => {
      expect(testTicketId).toBeDefined();

      const res = await request(app)
        .get(`/api/v1/superadmin/support/tickets/${testTicketId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const ticket = res.body.data;
      expect(ticket.hospitalContext).toBeDefined();
      expect(ticket.hospitalContext.enabledModules).toContain('nursing');
      expect(ticket.hospitalContext.enabledModules).toContain('it_management');
      expect(ticket.hospitalContext.enabledModules).toContain('inspections');
      expect(ticket.hospitalContext.enabledModules).toContain('live_tracking');
      expect(Array.isArray(ticket.hospitalContext.unlockedRoles)).toBe(true);
      expect(ticket.hospitalContext.unlockedRoles).toContain('nurse');
      expect(ticket.hospitalContext.unlockedRoles).toContain('it');

      // V2 Context additions
      expect(ticket.hospitalContext.roleUserCaps).toEqual({ doctor: 2, nurse: 5 });
      expect(ticket.hospitalContext.accessFeatures).toEqual(['web_portal', 'doctor_app', 'live_tracking']);
    });
  });

  describe('2. Data Import Template Downloads', () => {
    it('downloads Excel templates for wards_beds and referral_partners', async () => {
      const wardsRes = await request(app)
        .get('/api/v1/superadmin/imports/template/wards_beds')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(wardsRes.status).toBe(200);
      expect(wardsRes.headers['content-type']).toContain('spreadsheetml');

      const refRes = await request(app)
        .get('/api/v1/superadmin/imports/template/referral_partners')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(refRes.status).toBe(200);
      expect(refRes.headers['content-type']).toContain('spreadsheetml');
    });

    it('downloads Excel template for drug_stock (20 columns)', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/imports/template/drug_stock')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toContain('drug_stock_template.xlsx');
    });

    it('downloads Excel template for inspections_history', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/imports/template/inspections_history')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toContain('inspections_history_template.xlsx');
    });
  });

  describe('3. Data Import Validations', () => {
    const baseCtx = (over: Partial<ValidationContext> = {}): ValidationContext => ({
      availableRoles: new Map([
        ['doctor', new Set(['opd_consultant', 'duty_doctor'])],
        ['nurse', new Set(['staff_nurse_icu', 'charge_nurse'])],
      ]),
      knownRoles: new Set(['doctor', 'nurse', 'radiology', 'hr']),
      bedTypeCodes: new Set(['general', 'icu']),
      doctorRefs: new Set(['9123456781', 'dr. arjun mehta']),
      ...over,
    });

    it('drug_stock: validates 20 columns, rejects expired stock, checks schedule and GST', () => {
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 2);
      const futureDateStr = futureDate.toISOString().slice(0, 10);

      const pastDate = new Date();
      pastDate.setFullYear(pastDate.getFullYear() - 1);
      const pastDateStr = pastDate.toISOString().slice(0, 10);

      const validDrug = {
        generic_composition: 'Paracetamol 500mg',
        brand: 'Crocin 500',
        manufacturer: 'GSK',
        dosage_form: 'Tablet',
        pack: '10x10',
        batch: 'B101',
        manufacturing_date: '2026-01-01',
        expiry_date: futureDateStr,
        quantity: 100,
        free_quantity: 10,
        purchase_rate: 15.5,
        mrp: 30,
        selling_rate: 28,
        hsn: '3004',
        gst_percent: 12,
        schedule: 'OTC',
        supplier: 'MedLife Pharma',
        invoice_no: 'INV-9901',
        rack: 'R1-B2',
        store: 'main',
      };

      const rows = [
        validDrug,
        { ...validDrug, brand: 'ExpiredPan', batch: 'EXP1', expiry_date: pastDateStr },
        { ...validDrug, brand: 'BadSchedule', batch: 'SCH1', schedule: 'INVALID_SCHED' },
        { ...validDrug, brand: 'BadGst', batch: 'GST1', gst_percent: 150 },
        { ...validDrug, brand: 'H1Drug', batch: 'H101', schedule: 'H1' },
      ];

      const { valid, errors } = validateRows('drug_stock', rows);
      expect(valid.length).toBe(2);
      expect(valid.map((r) => r.brand)).toEqual(['Crocin 500', 'H1Drug']);

      const expiredErr = errors.find((e) => e.row === 3);
      expect(expiredErr?.error).toBe('EXPIRED_STOCK_REJECTED');

      const schedErr = errors.find((e) => e.row === 4);
      expect(schedErr?.error).toContain('Must be one of: H, H1, X, G, S, OTC, none');

      const gstErr = errors.find((e) => e.row === 5);
      expect(gstErr?.error).toContain('percentage between 0 and 100');
    });

    it('inspections_history: validates 8 columns, score 0-100 range, unique authority+date+area', () => {
      const insp = {
        authority: 'Fire Safety Dept',
        date: '2026-05-10',
        area: 'ICU & OT Complex',
        score: 95,
        result: 'Satisfactory',
        findings: 'All fire extinguishers inspected and compliant',
        licence_certificate_no: 'FS-2026-99',
        licence_certificate_expiry: '2027-05-09',
      };

      const rows = [
        insp,
        { ...insp, score: 105 }, // score > 100
        { ...insp, score: -5 }, // score < 0
        { ...insp }, // duplicate authority + date + area
        { ...insp, area: 'OPD Pharmacy', score: 88 }, // valid different area
      ];

      const { valid, errors } = validateRows('inspections_history', rows);
      expect(valid.length).toBe(2);
      expect(valid[0].area).toBe('ICU & OT Complex');
      expect(valid[1].area).toBe('OPD Pharmacy');

      expect(errors.some((e) => e.row === 3 && e.error.includes('Score must be between 0 and 100'))).toBe(true);
      expect(errors.some((e) => e.row === 4 && (e.error.includes('Score must be between 0 and 100') || e.error.includes('number ≥ 0')))).toBe(true);
      expect(errors.some((e) => e.row === 5 && e.error.includes('Duplicate'))).toBe(true);
    });

    it('staff: enforces total user limit and roleUserCaps', () => {
      const staffRow = (i: number, role: string) => ({
        name: `Staff Member ${i}`,
        mobile: `912345678${i}`,
        email: `staff${i}@test.com`,
        role_code: role,
        sub_role_code: role === 'doctor' ? 'opd_consultant' : 'staff_nurse_icu',
        department: 'General',
        designation: 'Officer',
        council_reg_no: 'REG-123',
        council_reg_expiry: '2028-12-31',
        joining_date: '2026-10-01',
      });

      // Context with maxUsers: 3 and roleUserCaps: { doctor: 1 }
      const ctx = baseCtx({
        maxUsers: 3,
        unlimitedUsers: false,
        existingStaffCount: 1, // 1 staff already in DB
        roleUserCaps: { doctor: 1 },
        currentRoleCountMap: new Map(), // 0 doctors currently
      });

      const rows = [
        staffRow(1, 'doctor'), // doctor 1: valid (current doctor becomes 1, total becomes 2)
        staffRow(2, 'doctor'), // doctor 2: breaches roleUserCaps (cap is 1) -> ROLE_CAP_EXCEEDED
        staffRow(3, 'nurse'),  // nurse 1: valid (total becomes 3)
        staffRow(4, 'nurse'),  // nurse 2: breaches total limit 3 -> STAFF_USER_LIMIT_EXCEEDED
      ];

      const { valid, errors } = validateRows('staff', rows, ctx);
      expect(valid.length).toBe(2);
      expect(valid[0].name).toBe('Staff Member 1');
      expect(valid[1].name).toBe('Staff Member 3');

      const roleCapErr = errors.find((e) => e.row === 3);
      expect(roleCapErr?.error).toMatch(/^ROLE_CAP_EXCEEDED: the package allows 1 doctor/);

      const userLimitErr = errors.find((e) => e.row === 5);
      expect(userLimitErr?.error).toMatch(/^STAFF_USER_LIMIT_EXCEEDED: the package allows /);
    });

    it('wards_beds & referral_partners validations remain intact', () => {
      const bed = { building: 'Main', floor: '1', ward: 'General Ward A', room: '101', bed_code: 'B-101', bed_type_code: 'general', gender: 'Male', features: 'Oxygen' };
      const rows = [
        bed,
        { ...bed }, // duplicate in same ward
        { ...bed, ward: 'ICU', bed_type_code: 'ICU' }, // same code, other ward: valid
      ];
      const { valid, errors } = validateRows('wards_beds', rows, baseCtx());
      expect(valid.length).toBe(2);
      expect(errors.length).toBe(1);
    });
  });

  describe('4. Dashboard KPIs, Charts & V2 Aggregations (Zero PHI)', () => {
    it('GET /api/v1/superadmin/dashboard returns V2 module adoption, access feature adoption, role cap metric & nearCapacity suggestions', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/dashboard')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { cards, charts, lists } = res.body.data;
      expect(cards).toBeDefined();
      expect(charts).toBeDefined();
      expect(lists).toBeDefined();

      // Cards: hospitalsAtRoleCap metric
      expect(typeof cards.hospitalsAtRoleCap).toBe('number');

      // Charts: moduleAdoption includes inspections and live_tracking
      expect(charts.moduleAdoption.inspections).toBeDefined();
      expect(typeof charts.moduleAdoption.inspections.count).toBe('number');
      expect(charts.moduleAdoption.live_tracking).toBeDefined();
      expect(typeof charts.moduleAdoption.live_tracking.count).toBe('number');

      // Charts: accessFeatureAdoption distribution
      expect(charts.accessFeatureAdoption).toBeDefined();
      expect(charts.accessFeatureAdoption.web_portal).toBeDefined();
      expect(charts.accessFeatureAdoption.doctor_app).toBeDefined();
      expect(charts.accessFeatureAdoption.live_tracking).toBeDefined();
      expect(typeof charts.accessFeatureAdoption.web_portal.count).toBe('number');

      // Lists: hospitalsAtRoleCap list
      expect(Array.isArray(lists.hospitalsAtRoleCap)).toBe(true);

      // Lists: nearCapacity elements have suggestUpgrade: true
      expect(Array.isArray(lists.nearCapacity)).toBe(true);
      for (const item of lists.nearCapacity) {
        expect(item.suggestUpgrade).toBe(true);
      }

      // Zero PHI guarantee
      const rawString = JSON.stringify(res.body.data);
      expect(rawString).not.toContain('patient_name');
      expect(rawString).not.toContain('diagnosis');
      expect(rawString).not.toContain('clinical_summary');
    });
  });
});
