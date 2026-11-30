/* eslint-disable @typescript-eslint/no-explicit-any -- API response bodies are untyped JSON */
import ExcelJS from 'exceljs';
import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { MASTER_TYPES } from '../../src/config/constants';
import { hashPassword } from '../../src/utils/crypto';

describe('Phase 4: Global Masters Expansion & Lookups (V2)', () => {
  let accessToken: string;
  let testUserId: string;
  const createdMasterIds: string[] = [];

  beforeAll(async () => {
    const hash = await hashPassword('ValidPass@123');
    const user = await prisma.user.create({
      data: {
        name: 'Phase4 Tester',
        email: `phase4_${Date.now()}@test.com`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'super_admin',
        passwordHash: hash,
        status: 'active',
        mustChangePassword: false,
      },
    });
    testUserId = user.id;

    const loginRes = await request(app)
      .post('/api/v1/superadmin/auth/login')
      .send({ emailOrMobile: user.email, password: 'ValidPass@123' });
    accessToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    for (const id of createdMasterIds) {
      await prisma.auditLog.deleteMany({ where: { entityId: id } });
      await prisma.masterItem.deleteMany({ where: { id } });
    }
    await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId } });
    await prisma.user.deleteMany({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('1. Fixed Lookups Endpoint (GET /api/v1/superadmin/lookups)', () => {
    it('returns all V2 expanded operational lookup categories and values', async () => {
      const res = await request(app)
        .get('/api/v1/superadmin/lookups')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      const data = res.body.data;

      // Existing lookups preserved
      expect(data.visit_types).toEqual(expect.arrayContaining(['new', 'follow_up', 'emergency']));
      expect(data.admission_types).toEqual(expect.arrayContaining(['planned', 'emergency', 'day_care']));
      expect(data.bed_statuses).toEqual(expect.arrayContaining(['available', 'reserved', 'occupied', 'cleaning', 'blocked']));
      expect(data.triage_levels).toEqual(expect.arrayContaining(['red', 'orange', 'yellow', 'green']));
      expect(data.payer_types).toEqual(expect.arrayContaining(['cash', 'corporate', 'insurance', 'aarogyasri']));

      // V2 additions
      expect(data.payment_modes).toEqual(expect.arrayContaining(['cash', 'card', 'upi', 'cheque', 'bank_transfer', 'split']));
      expect(data.bill_types).toEqual(expect.arrayContaining(['opd', 'ipd', 'lab', 'radiology', 'pharmacy', 'otc']));
      expect(data.cash_ledger_entry_types).toEqual(
        expect.arrayContaining(['opening', 'collection', 'refund', 'expenditure', 'handover', 'bank_deposit', 'closing'])
      );
      expect(data.inspection_types).toEqual(expect.arrayContaining(['external', 'internal']));
      expect(data.action_item_statuses).toEqual(expect.arrayContaining(['open', 'in_progress', 'closed']));
      expect(data.pharmacy_stores).toEqual(expect.arrayContaining(['main', 'opd_counter', 'ward_store']));
    });
  });

  describe('2. Master Types & Schema Validation for 3 New Master Types', () => {
    it('MASTER_TYPES constant contains all 3 new master types', () => {
      expect(MASTER_TYPES).toContain('inspection_checklist');
      expect(MASTER_TYPES).toContain('expenditure_category');
      expect(MASTER_TYPES).toContain('drug_schedule');
    });

    it('creates an inspection_checklist master item with authority, items, and pass_score', async () => {
      const code = `CHK_${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/masters/inspection_checklist')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code,
          name: 'NABH Nursing Station Audit',
          data: {
            authority: 'nabh',
            area: 'Ward Nursing Station',
            pass_score: 90,
            items: [
              { question: 'High risk medications labeled with warning sticker?', expected: 'Yes', weight: 20 },
              { question: 'Crash cart defibrillator check performed every shift?', expected: 'Yes', weight: 20 },
            ],
          },
        });

      expect(res.status).toBe(201);
      createdMasterIds.push(res.body.data.id);
      expect(res.body.data.code).toBe(code);
      expect(res.body.data.data.authority).toBe('nabh');
      expect(res.body.data.data.pass_score).toBe(90);
      expect(res.body.data.data.items.length).toBe(2);
    });

    it('creates an expenditure_category master item with approval_needed_above', async () => {
      const code = `EXP_${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/masters/expenditure_category')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code,
          name: 'Medical Waste Collection Fee',
          data: {
            approval_needed_above: 2500,
          },
        });

      expect(res.status).toBe(201);
      createdMasterIds.push(res.body.data.id);
      expect(res.body.data.code).toBe(code);
      expect(res.body.data.data.approval_needed_above).toBe(2500);
    });

    it('creates a drug_schedule master item with prescription_required and register_required', async () => {
      const code = `SCH_${Date.now().toString().slice(-4)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/masters/drug_schedule')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code,
          name: 'Schedule X Narcotics Category',
          data: {
            prescription_required: true,
            register_required: true,
          },
        });

      expect(res.status).toBe(201);
      createdMasterIds.push(res.body.data.id);
      expect(res.body.data.code).toBe(code);
      expect(res.body.data.data.prescription_required).toBe(true);
      expect(res.body.data.data.register_required).toBe(true);
    });

    it('rejects an invalid master type with INVALID_TYPE error', async () => {
      const res = await request(app)
        .post('/api/v1/superadmin/masters/unknown_category')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ code: 'TEST', name: 'Test' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TYPE');
    });
  });

  describe('3. Drug Master Enhancements (V2)', () => {
    it('creates a drug with V2 fields: optional schedule, manufacturer, pack_size, is_cosmetic', async () => {
      const code = `DRUG_${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/masters/drug')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code,
          name: 'Moisturizing Cleanser Lotion',
          data: {
            brand_names: ['Cetaphil Gentle Skin'],
            strength: '250ml',
            composition_text: 'Cetyl alcohol, Stearyl alcohol',
            dosage_form: 'LOTION',
            route: 'topical',
            schedule: 'S', // Schedule S for cosmetics
            manufacturer: 'Galderma India Pvt Ltd',
            pack_size: '250 ml Bottle',
            is_cosmetic: true,
            prescription_required: false,
          },
        });

      expect(res.status).toBe(201);
      createdMasterIds.push(res.body.data.id);
      expect(res.body.data.code).toBe(code);
      expect(res.body.data.data.schedule).toBe('S');
      expect(res.body.data.data.manufacturer).toBe('Galderma India Pvt Ltd');
      expect(res.body.data.data.pack_size).toBe('250 ml Bottle');
      expect(res.body.data.data.is_cosmetic).toBe(true);
      expect(res.body.data.data.prescription_required).toBe(false);
    });

    it('creates a drug without schedule (schedule is optional)', async () => {
      const code = `DRUG_NOSCH_${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/masters/drug')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code,
          name: 'Vitamin C Chewable',
          data: {
            strength: '500mg',
            composition_text: 'Ascorbic Acid 500mg',
            dosage_form: 'TAB',
            route: 'oral',
            is_cosmetic: false,
            prescription_required: false,
          },
        });

      expect(res.status).toBe(201);
      createdMasterIds.push(res.body.data.id);
      expect(res.body.data.data.schedule).toBeUndefined();
    });

    it('rejects an invalid drug schedule value', async () => {
      const code = `DRUG_INVSCH_${Date.now().toString().slice(-6)}`;
      const res = await request(app)
        .post('/api/v1/superadmin/masters/drug')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code,
          name: 'Invalid Schedule Drug',
          data: {
            composition_text: 'Some formula',
            dosage_form: 'TAB',
            schedule: 'INVALID_SCHEDULE',
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  const fetchBinary = async (url: string): Promise<Buffer> => {
    const res = await request(app)
      .get(url)
      .set('Authorization', `Bearer ${accessToken}`)
      .buffer(true)
      .parse((response, callback) => {
        const data: Buffer[] = [];
        response.on('data', (chunk: Buffer) => data.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(data)));
      });
    return res.body as Buffer;
  };

  describe('4. Excel Import Templates for New Masters & Drug', () => {
    it('generates Excel template for inspection_checklist with expected headers', async () => {
      const buf = await fetchBinary('/api/v1/superadmin/masters/inspection_checklist/template');
      expect(buf).toBeInstanceOf(Buffer);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as any);
      const sheet = wb.worksheets[0];
      const headers = sheet.getRow(1).values as string[];

      expect(headers).toContain('Code');
      expect(headers).toContain('Name');
      expect(headers).toContain('Authority');
      expect(headers).toContain('Area');
      expect(headers).toContain('Pass Score');
    });

    it('generates Excel template for expenditure_category with expected headers', async () => {
      const buf = await fetchBinary('/api/v1/superadmin/masters/expenditure_category/template');
      expect(buf).toBeInstanceOf(Buffer);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as any);
      const sheet = wb.worksheets[0];
      const headers = sheet.getRow(1).values as string[];

      expect(headers).toContain('Code');
      expect(headers).toContain('Name');
      expect(headers).toContain('Approval Needed Above');
    });

    it('generates Excel template for drug_schedule with expected headers', async () => {
      const buf = await fetchBinary('/api/v1/superadmin/masters/drug_schedule/template');
      expect(buf).toBeInstanceOf(Buffer);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as any);
      const sheet = wb.worksheets[0];
      const headers = sheet.getRow(1).values as string[];

      expect(headers).toContain('Code');
      expect(headers).toContain('Name');
      expect(headers).toContain('Prescription Required');
      expect(headers).toContain('Register Required');
    });

    it('generates Excel template for drug with expanded V2 headers', async () => {
      const buf = await fetchBinary('/api/v1/superadmin/masters/drug/template');
      expect(buf).toBeInstanceOf(Buffer);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as any);
      const sheet = wb.worksheets[0];
      const headers = sheet.getRow(1).values as string[];

      expect(headers).toContain('Manufacturer');
      expect(headers).toContain('Pack Size');
      expect(headers).toContain('Is Cosmetic');
      expect(headers).toContain('Prescription Required');
    });
  });

  describe('5. Seeded Master Data Verification (V2)', () => {
    it('verifies seeded inspection_checklist items (NABH_CORE, FIRE_SAFETY_INSP, etc.)', async () => {
      const nabh = await prisma.masterItem.findFirst({
        where: { masterType: 'inspection_checklist', code: 'NABH_CORE', hospitalId: null },
      });
      expect(nabh).toBeDefined();
      expect(nabh?.name).toContain('NABH 5th Edition');
      expect((nabh?.data as any).pass_score).toBe(85);

      const fire = await prisma.masterItem.findFirst({
        where: { masterType: 'inspection_checklist', code: 'FIRE_SAFETY_INSP', hospitalId: null },
      });
      expect(fire).toBeDefined();
      expect((fire?.data as any).authority).toBe('fire_safety');
    });

    it('verifies seeded expenditure_category items (STATIONERY, COURIER, REFRESHMENTS, etc.)', async () => {
      const stationery = await prisma.masterItem.findFirst({
        where: { masterType: 'expenditure_category', code: 'STATIONERY', hospitalId: null },
      });
      expect(stationery).toBeDefined();
      expect((stationery?.data as any).approval_needed_above).toBe(1000);

      const courier = await prisma.masterItem.findFirst({
        where: { masterType: 'expenditure_category', code: 'COURIER', hospitalId: null },
      });
      expect(courier).toBeDefined();
      expect((courier?.data as any).approval_needed_above).toBe(500);
    });

    it('verifies seeded drug_schedule items (H, H1, X, G, S, OTC)', async () => {
      const h1 = await prisma.masterItem.findFirst({
        where: { masterType: 'drug_schedule', code: 'H1', hospitalId: null },
      });
      expect(h1).toBeDefined();
      expect((h1?.data as any).prescription_required).toBe(true);
      expect((h1?.data as any).register_required).toBe(true);

      const otc = await prisma.masterItem.findFirst({
        where: { masterType: 'drug_schedule', code: 'OTC', hospitalId: null },
      });
      expect(otc).toBeDefined();
      expect((otc?.data as any).prescription_required).toBe(false);
      expect((otc?.data as any).register_required).toBe(false);

      const schedS = await prisma.masterItem.findFirst({
        where: { masterType: 'drug_schedule', code: 'S', hospitalId: null },
      });
      expect(schedS).toBeDefined();
      expect(schedS?.name).toContain('Cosmetics');
    });
  });
});
