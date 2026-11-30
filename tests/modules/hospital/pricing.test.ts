import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Pricing & Parties API (/api/v1/hospital/parties and /pricing)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let testPartyId: string;
  let departmentId: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'pricing'],
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    const dept = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `GEN-${uniq().toUpperCase()}`,
        name: 'General Medicine',
        deptType: 'clinical',
      },
    });
    departmentId = dept.id;
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  // ─── 1. Parties (TPA, Insurance, Corporate) ────────────────────────────────

  describe('Parties Endpoints (/parties)', () => {
    it('POST /parties creates a TPA / Insurer party', async () => {
      const code = `TPA-${uniq().toUpperCase()}`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/parties`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          partyType: 'tpa',
          code,
          name: 'Star Health TPA Services',
          gstin: '27AABCU9603R1ZM',
          contact: {
            contact_person: 'Rajesh Verma',
            phone: '9876543210',
            email: 'claims@starhealth.test',
            city: 'Mumbai',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe(code);
      expect(res.body.data.partyType).toBe('tpa');
      testPartyId = res.body.data.id;
    });

    it('GET /parties lists parties with filters', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/parties?partyType=tpa`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].partyType).toBe('tpa');
    });

    it('GET /parties/:id retrieves full party details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/parties/${testPartyId}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testPartyId);
      expect(res.body.data.name).toBe('Star Health TPA Services');
    });

    it('PATCH /parties/:id updates party details', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/parties/${testPartyId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Star Health Allied Insurance TPA',
          contact: {
            contact_person: 'Rajesh Verma (Senior Manager)',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Star Health Allied Insurance TPA');
    });
  });

  // ─── 2. Charges & Price Items ──────────────────────────────────────────────

  describe('Price Catalog & Versioning (/pricing)', () => {
    let priceItemId: string;
    const itemCode = `OPD-CONS-${uniq().toUpperCase()}`;

    it('POST /pricing creates a new price item (Version 1)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/pricing`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          priceType: 'consultation',
          itemCode,
          name: 'Senior Specialist Consultation',
          departmentId,
          amount: 600,
          gstPercent: 0,
          effectiveFrom: '2026-01-01',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.itemCode).toBe(itemCode);
      expect(Number(res.body.data.amount)).toBe(600);
      expect(res.body.data.version).toBe(1);
      priceItemId = res.body.data.id;
    });

    it('POST /pricing/versions creates Version 2 and automatically closes Version 1', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/pricing/versions`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          priceItemId,
          amount: 750,
          effectiveFrom: '2026-10-01',
          reason: 'Annual tariff revision',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.version).toBe(2);
      expect(Number(res.body.data.amount)).toBe(750);

      // Verify Version 1 effectiveTo was closed automatically to 2026-09-30
      const v1 = await prisma.priceItem.findUnique({ where: { id: priceItemId } });
      expect(v1?.effectiveTo?.toISOString().slice(0, 10)).toBe('2026-09-30');
    });

    it('GET /pricing resolves correct price version based on effectiveDate', async () => {
      // Historical lookup for June 2026 should return Version 1 (Amount = 600)
      const resOld = await request(app)
        .get(`${HOSPITAL_API}/pricing?search=${itemCode}&effectiveDate=2026-06-15`)
        .set('Authorization', `Bearer ${token}`);

      expect(resOld.status).toBe(200);
      expect(resOld.body.data.items).toHaveLength(1);
      expect(Number(resOld.body.data.items[0].amount)).toBe(600);

      // Current lookup for October 2026 should return Version 2 (Amount = 750)
      const resNew = await request(app)
        .get(`${HOSPITAL_API}/pricing?search=${itemCode}&effectiveDate=2026-10-15`)
        .set('Authorization', `Bearer ${token}`);

      expect(resNew.status).toBe(200);
      expect(resNew.body.data.items).toHaveLength(1);
      expect(Number(resNew.body.data.items[0].amount)).toBe(750);
    });

    it('GET /pricing/versions returns full historical versions of an item', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/pricing/versions?itemCode=${itemCode}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
      expect(res.body.data[0].version).toBe(2);
      expect(res.body.data[1].version).toBe(1);
    });

    it('POST /pricing creates a party-specific tariff (TPA Rate)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/pricing`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          priceType: 'consultation',
          itemCode,
          name: 'Specialist Consultation - Star Health TPA',
          departmentId,
          partyId: testPartyId,
          amount: 500, // discounted tariff agreed with TPA
          gstPercent: 0,
          effectiveFrom: '2026-10-01',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.partyId).toBe(testPartyId);
      expect(Number(res.body.data.amount)).toBe(500);
    });
  });

  // ─── 3. Pricing Rules ──────────────────────────────────────────────────────

  describe('Pricing Rules (/pricing/rules)', () => {
    it('POST /pricing/rules creates a discount limit rule', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/pricing/rules`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          ruleType: 'discount_limit',
          subjectType: 'role',
          subjectId: 'cashier',
          params: {
            max_opd_discount_percent: 10,
            max_bill_discount_inr: 500,
            requires_approval_above: 200,
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ruleType).toBe('discount_limit');
    });

    it('GET /pricing/rules lists active hospital pricing rules', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/pricing/rules`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ─── 4. Excel Import & Export ──────────────────────────────────────────────

  describe('Price Catalog Excel Operations', () => {
    it('GET /pricing/export generates Excel sheet', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/pricing/export`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toMatch(/filename="price-catalog-/i);
    });

    it('GET /pricing/import/template returns sample template', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/pricing/import/template`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toMatch(/filename="price-import-template.xlsx"/i);
    });
  });
});
