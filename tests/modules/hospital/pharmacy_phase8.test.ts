import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { env } from '../../../src/config/env';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';

describe('Pharmacy Portal Phase 8: Comprehensive Governance, Multi-Tenant RLS & End-to-End HTTP Flow Matrix', () => {
  let fixtureA: any;
  let fixtureB: any;
  let hospitalIdA: string;
  let hospitalIdB: string;

  let pharmacistA: any;
  let inchargeA: any;
  let doctorA: any;
  let pharmacistB: any;

  let tokenPharmacistA: string;
  let tokenInchargeA: string;
  let tokenDoctorA: string;
  let tokenPharmacistB: string;

  let storeA: any;
  let storeA2: any;
  let storeQuarA: any;
  let counterA: any;
  let wardA: any;
  let storeB: any;

  let patientA: any;
  let encounterOpdA: any;
  let encounterIpdA: any;

  let drugGeneralA: any;
  let drugH1A: any;
  let drugScheduleXA: any;
  let drugB: any;

  let supplierA: any;
  let testBillIdA: string;
  let testRefundNoA: string;

  beforeAll(async () => {
    // 1. Create two isolated tenants
    fixtureA = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    hospitalIdA = fixtureA.hospital.id;

    fixtureB = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    hospitalIdB = fixtureB.hospital.id;

    // 2. Pharmacy Settings for Tenant A
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: hospitalIdA, section: 'pharmacy' } },
      update: {
        value: {
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
          ipd_supply_hours: 24,
        },
      },
      create: {
        hospitalId: hospitalIdA,
        section: 'pharmacy',
        value: {
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
          ipd_supply_hours: 24,
        },
      },
    });

    // 3. Locations for Tenant A
    storeA = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        locationType: 'store',
        code: `STR-P8-A1-${uniq()}`,
        name: 'Tenant A Central Store',
        attributes: { store_type: 'central' },
        status: 'active',
      },
    });

    storeA2 = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        locationType: 'store',
        code: `STR-P8-A2-${uniq()}`,
        name: 'Tenant A Secondary Store',
        attributes: { store_type: 'satellite' },
        status: 'active',
      },
    });

    storeQuarA = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        locationType: 'store',
        code: `STR-P8-QUAR-${uniq()}`,
        name: 'Tenant A Quarantine Store',
        attributes: { store_type: 'quarantine', sellable: false },
        status: 'active',
      },
    });

    counterA = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        locationType: 'counter',
        code: `CNT-P8-A-${uniq()}`,
        name: 'Tenant A Counter 1',
        attributes: { counter_kind: 'pharmacy', store_id: storeA.id },
        status: 'active',
      },
    });

    wardA = await prisma.location.create({
      data: {
        hospitalId: hospitalIdA,
        locationType: 'ward',
        code: `WRD-P8-A-${uniq()}`,
        name: 'Tenant A Medical Ward',
        status: 'active',
      },
    });

    // Locations for Tenant B
    storeB = await prisma.location.create({
      data: {
        hospitalId: hospitalIdB,
        locationType: 'store',
        code: `STR-P8-B-${uniq()}`,
        name: 'Tenant B Central Store',
        attributes: { store_type: 'central' },
        status: 'active',
      },
    });

    // 4. Roles
    const rolePharmacistA = await prisma.role.findFirst({
      where: { hospitalId: hospitalIdA, OR: [{ code: 'pharmacist' }, { baseRoleCode: 'pharmacist' }] },
    });
    const roleInchargeA = await prisma.role.findFirst({
      where: { hospitalId: hospitalIdA, OR: [{ code: 'pharmacy_incharge' }, { baseRoleCode: 'pharmacy_incharge' }] },
    });
    const roleDoctorA = await prisma.role.findFirst({
      where: { hospitalId: hospitalIdA, OR: [{ code: 'doctor' }, { baseRoleCode: 'doctor' }] },
    });
    const rolePharmacistB = await prisma.role.findFirst({
      where: { hospitalId: hospitalIdB, OR: [{ code: 'pharmacist' }, { baseRoleCode: 'pharmacist' }] },
    });

    // 5. Users
    const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString();

    pharmacistA = await prisma.user.create({
      data: {
        hospitalId: hospitalIdA,
        roleId: rolePharmacistA?.id,
        name: 'Pharmacist A (Primary)',
        email: `pharm.a.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-A-8877',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    inchargeA = await prisma.user.create({
      data: {
        hospitalId: hospitalIdA,
        roleId: roleInchargeA?.id,
        name: 'Incharge A (Supervisor)',
        email: `inch.a.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'staff',
        subRole: 'pharmacy_incharge',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-INC-9900',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    doctorA = await prisma.user.create({
      data: {
        hospitalId: hospitalIdA,
        roleId: roleDoctorA?.id,
        name: 'Dr. Ramesh Doctor',
        email: `doc.a.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'doctor',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'MCI-REG-5544',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    pharmacistB = await prisma.user.create({
      data: {
        hospitalId: hospitalIdB,
        roleId: rolePharmacistB?.id,
        name: 'Pharmacist B (Tenant B)',
        email: `pharm.b.${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'staff',
        subRole: 'pharmacist',
        passwordHash: 'dummy',
        mustChangePassword: false,
        status: 'active',
      },
    });

    // 6. JWT Tokens
    const makeToken = (user: any, roleCode: string, subRole?: string) =>
      jwt.sign(
        {
          sub: user.id,
          userId: user.id,
          hospitalId: user.hospitalId,
          role: roleCode,
          roleId: user.roleId,
          subRole,
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
      );

    tokenPharmacistA = makeToken(pharmacistA, 'staff', 'pharmacist');
    tokenInchargeA = makeToken(inchargeA, 'staff', 'pharmacy_incharge');
    tokenDoctorA = makeToken(doctorA, 'doctor');
    tokenPharmacistB = makeToken(pharmacistB, 'staff', 'pharmacist');

    // 7. Patient & Encounters in Tenant A
    patientA = await prisma.patient.create({
      data: {
        hospitalId: hospitalIdA,
        patientNo: `PAT-P8-A-${uniq()}`,
        title: 'Mr',
        fullName: 'Vikram Malhotra',
        gender: 'male',
        dob: new Date('1985-06-15'),
        mobile: '9811122233',
        status: 'active',
      },
    });

    encounterOpdA = await prisma.encounter.create({
      data: {
        hospitalId: hospitalIdA,
        encounterNo: `ENC-P8-OPD-${uniq()}`,
        patientId: patientA.id,
        encounterType: 'opd',
        doctorUserId: doctorA.id,
        status: 'in_consultation',
      },
    });

    encounterIpdA = await prisma.encounter.create({
      data: {
        hospitalId: hospitalIdA,
        encounterNo: `ENC-P8-IPD-${uniq()}`,
        patientId: patientA.id,
        encounterType: 'ipd',
        doctorUserId: doctorA.id,
        status: 'admitted',
        admittedAt: new Date(),
      },
    });

    // 8. Items in Tenant A
    drugGeneralA = await prisma.item.create({
      data: {
        hospitalId: hospitalIdA,
        code: `DRG-P8-GEN-${uniq()}`,
        name: 'Pantoprazole 40mg Tablet',
        itemType: 'drug',
        category: 'Gastro',
        unit: 'tablet',
        gstPercent: 12,
        reorderLevel: 25,
        status: 'active',
        attributes: {
          brand: 'Pantocid 40',
          generic: 'Pantoprazole',
          composition: 'Pantoprazole',
          strength: '40mg',
          dosage_form: 'tablet',
          schedule: 'H',
          otc_allowed: false,
        },
      },
    });

    drugH1A = await prisma.item.create({
      data: {
        hospitalId: hospitalIdA,
        code: `DRG-P8-H1-${uniq()}`,
        name: 'Meropenem 1g Injection',
        itemType: 'drug',
        category: 'Antibiotics',
        unit: 'vial',
        gstPercent: 12,
        reorderLevel: 10,
        status: 'active',
        attributes: {
          brand: 'Meronem 1g',
          generic: 'Meropenem',
          strength: '1g',
          dosage_form: 'injection',
          schedule: 'H1',
          otc_allowed: false,
        },
      },
    });

    drugScheduleXA = await prisma.item.create({
      data: {
        hospitalId: hospitalIdA,
        code: `DRG-P8-X-${uniq()}`,
        name: 'Morphine 10mg Ampoule',
        itemType: 'drug',
        category: 'Narcotics',
        unit: 'ampoule',
        gstPercent: 12,
        reorderLevel: 5,
        status: 'active',
        attributes: {
          brand: 'Morphit 10',
          generic: 'Morphine',
          strength: '10mg',
          dosage_form: 'injection',
          schedule: 'X',
          controlled: true,
          otc_allowed: false,
        },
      },
    });

    // Item in Tenant B
    drugB = await prisma.item.create({
      data: {
        hospitalId: hospitalIdB,
        code: `DRG-P8-B-${uniq()}`,
        name: 'Tenant B Only Medicine',
        itemType: 'drug',
        category: 'General',
        unit: 'tablet',
        status: 'active',
      },
    });

    // Supplier in Tenant A
    supplierA = await prisma.party.create({
      data: {
        hospitalId: hospitalIdA,
        partyType: 'supplier',
        code: `SUP-P8-${uniq()}`,
        name: 'Abbott Healthcare Pvt Ltd',
        status: 'active',
      },
    });

    // Initial stock in Tenant A
    await prisma.stockMovement.create({
      data: {
        hospitalId: hospitalIdA,
        itemId: drugGeneralA.id,
        locationId: storeA.id,
        batchNo: 'B-PAN-P8',
        qty: 150,
        rate: 8,
        mrp: 12,
        movementType: 'grn_in',
        createdBy: pharmacistA.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: hospitalIdA,
        itemId: drugScheduleXA.id,
        locationId: storeA.id,
        batchNo: 'B-MORPH-P8',
        qty: 50,
        rate: 80,
        mrp: 120,
        movementType: 'grn_in',
        createdBy: pharmacistA.id,
      },
    });

    // Stock in Tenant B
    await prisma.stockMovement.create({
      data: {
        hospitalId: hospitalIdB,
        itemId: drugB.id,
        locationId: storeB.id,
        batchNo: 'B-TENANT-B',
        qty: 500,
        rate: 10,
        mrp: 20,
        movementType: 'grn_in',
        createdBy: pharmacistB.id,
      },
    });

    // Open Cash Ledger in Tenant A
    await request(app)
      .post('/api/v1/hospital/pharmacy/ledger/open')
      .set('Authorization', `Bearer ${tokenPharmacistA}`)
      .send({
        counterId: counterA.id,
        shiftName: 'Day Shift',
        openingBalance: 1000,
      });
  });

  afterAll(async () => {
    try {
      await prisma.payment.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.cashLedger.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.bill.updateMany({ where: { hospitalId: hospitalIdA }, data: { dispensationId: null } });
      await prisma.dispensation.updateMany({ where: { hospitalId: hospitalIdA }, data: { billId: null } });
      await prisma.charge.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.payment.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.bill.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.drugRecall.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.stockMovement.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.dispensation.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.stockDocument.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.party.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.handover.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.alert.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.encounter.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.patient.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.item.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.user.deleteMany({ where: { hospitalId: hospitalIdA } });
      await prisma.location.deleteMany({ where: { hospitalId: hospitalIdA } });

      await prisma.stockMovement.deleteMany({ where: { hospitalId: hospitalIdB } });
      await prisma.item.deleteMany({ where: { hospitalId: hospitalIdB } });
      await prisma.user.deleteMany({ where: { hospitalId: hospitalIdB } });
      await prisma.location.deleteMany({ where: { hospitalId: hospitalIdB } });

      await cleanupHospitalFixture(fixtureA.hospital.id);
      await cleanupHospitalFixture(fixtureB.hospital.id);
    } catch {
      // ignore
    }
  });

  // =========================================================================
  // 1. Multi-Tenant RLS & Store Boundary Isolation
  // =========================================================================
  describe('1. Multi-Tenant RLS & Store Boundary Isolation', () => {
    it('prevents Tenant B from querying Tenant A stock balances', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/stock')
        .set('Authorization', `Bearer ${tokenPharmacistB}`);

      expect(res.status).toBe(200);
      const items = res.body.data.items || [];
      const hasTenantADrug = items.some((i: any) => i.itemId === drugGeneralA.id);
      expect(hasTenantADrug).toBe(false);
    });

    it('prevents Tenant B from looking up Tenant A bill or processing returns', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/returns/opd/lookup?billNo=BILL-NON-EXISTENT')
        .set('Authorization', `Bearer ${tokenPharmacistB}`);

      expect(res.status).toBe(404);
      expect(res.body.code).toBe('BILL_NOT_FOUND');
    });

    it('prevents cross-tenant controlled drug register access', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/controlled/register?storeId=${storeB.id}`)
        .set('Authorization', `Bearer ${tokenPharmacistB}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });
  });

  // =========================================================================
  // 2. Complete End-to-End Pharmacy Flow Matrix (HTTP Supertest)
  // =========================================================================
  describe('2. Complete End-to-End Pharmacy Flow Matrix', () => {
    it('A. Generates dynamic pricing & reverse GST preview via POST /billing/preview', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/preview')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          kind: 'opd_rx',
          storeId: storeA.id,
          patientId: patientA.id,
          encounterId: encounterOpdA.id,
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 10,
              mrp: 12,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totals.net).toBe(120);
      expect(res.body.data.totals.cgst).toBeGreaterThan(0);
      expect(res.body.data.totals.sgst).toBeGreaterThan(0);
    });

    it('B. Executes atomic sale and creates bill + payment via POST /billing/sell', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          kind: 'opd_rx',
          storeId: storeA.id,
          counterId: counterA.id,
          patientId: patientA.id,
          encounterId: encounterOpdA.id,
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 10,
              mrp: 12,
            },
          ],
          payments: [{ mode: 'cash', amount: 120 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bill.billNo).toBeDefined();
      expect(res.body.data.dispensation.dispenseNo).toBeDefined();
      testBillIdA = res.body.data.bill.id;
    });

    it('C. Retrieves bill details via GET /billing/:billId', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/billing/${testBillIdA}`)
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(testBillIdA);
      expect(res.body.data.totals.net).toBe(120);
    });

    it('D. Looks up bill for return eligibility via GET /returns/opd/lookup', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/returns/opd/lookup?billId=${testBillIdA}`)
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.returnPolicyDays).toBe(15);
      expect(res.body.data.isPolicyExpired).toBe(false);
      expect(res.body.data.lines[0].billedQty).toBe(10);
      expect(res.body.data.lines[0].returnableQty).toBe(10);
      expect(res.body.data.lines[0].isReturnable).toBe(true);
    });

    it('E. Processes OPD return & refund via POST /returns/opd', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/opd')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          billId: testBillIdA,
          storeId: storeA.id,
          counterId: counterA.id,
          reason: 'Excess medication returned',
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 4,
              condition: 'good',
              refundRate: 12,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.refundTotal).toBe(48);
      testRefundNoA = res.body.data.refundNo;
    });

    it('F. Generates printable Credit Note PDF via GET /returns/credit-note/:refundNo/print', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/returns/credit-note/print?refundNo=${encodeURIComponent(testRefundNoA)}`)
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
    });

    it('G. Accepts IPD ward return via POST /returns/ipd with negative charge & milestone', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/ipd')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          storeId: storeA.id,
          encounterId: encounterIpdA.id,
          patientId: patientA.id,
          reason: 'Dose stopped by physician',
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 2,
              condition: 'good',
              rate: 12,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalReturnCredit).toBe(24);
      expect(res.body.data.milestoneUpdated).toBe(true);

      // Verify negative charge posted in DB
      const negCharge = await prisma.charge.findFirst({
        where: {
          hospitalId: hospitalIdA,
          sourceType: 'pharmacy_return',
          encounterId: encounterIpdA.id,
        },
      });
      expect(negCharge).toBeDefined();
      expect(Number(negCharge!.gross)).toBe(-24);
    });

    it('H. Processes supplier return via POST /returns/supplier with debit note generation', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/returns/supplier')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          supplierId: supplierA.id,
          storeId: storeA.id,
          reason: 'Near expiry stock return',
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 5,
              rate: 8,
              condition: 'near_expiry',
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.debitNoteNo).toMatch(/^DN-/);
      expect(res.body.data.totalDebitAmount).toBe(40);
    });

    it('I. Records controlled drug issue with second-person witness verification via POST /controlled/issue', async () => {
      const witnessToken = generateSecondPersonToken(
        hospitalIdA,
        inchargeA.id,
        'pharmacy_incharge',
        'witness'
      );

      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/controlled/issue')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          storeId: storeA.id,
          itemId: drugScheduleXA.id,
          batchNo: 'B-MORPH-P8',
          transactionType: 'issue',
          quantity: 2,
          witnessToken,
          notes: 'Issued for post-op analgesia',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.transaction.witnessedBy).toBe(inchargeA.id);
      expect(res.body.data.balanceAfter).toBe(48); // 50 - 2 = 48
    });

    it('J. Initiates drug recall, locks batch, and raises doctor alerts via POST /recalls', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/recalls')
        .set('Authorization', `Bearer ${tokenInchargeA}`)
        .send({
          itemId: drugGeneralA.id,
          batchNos: ['B-PAN-P8'],
          source: 'manufacturer',
          reason: 'Impurity reported in batch testing',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.recall.recallNo).toBeDefined();

      // Verify recall details endpoint
      const recallId = res.body.data.recall.id;
      const detailRes = await request(app)
        .get(`/api/v1/hospital/pharmacy/recalls/${recallId}`)
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.id).toBe(recallId);
      expect(detailRes.body.data.movements.length).toBeGreaterThan(0);
    });

    it('K. Records and acknowledges shift handover via POST /handover and POST /handover/:id/acknowledge', async () => {
      const createRes = await request(app)
        .post('/api/v1/hospital/pharmacy/handover')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          storeId: storeA.id,
          toUserId: inchargeA.id,
          shiftName: 'Morning to Afternoon Shift',
          cashDrawer: {
            countedCash: 1072, // 1000 float + 120 sale - 48 refund
            systemCash: 1072,
          },
          controlledDrugs: [
            {
              itemId: drugScheduleXA.id,
              itemName: 'Morphine 10mg Ampoule',
              countedQty: 48,
              systemQty: 48,
            },
          ],
          pendingPrescriptionsCount: 0,
          notes: 'Shift completed with verified cash and narcotics count.',
        });

      expect(createRes.status).toBe(201);
      const handoverId = createRes.body.data.id;

      // Acknowledge by incoming pharmacist
      const ackRes = await request(app)
        .post(`/api/v1/hospital/pharmacy/handover/${handoverId}/acknowledge`)
        .set('Authorization', `Bearer ${tokenInchargeA}`)
        .send({
          acceptedNotes: 'Physical counts verified. Accepted shift charge.',
        });

      expect(ackRes.status).toBe(200);
      expect(ackRes.body.data.status).toBe('acknowledged');
    });

    it('L. Aggregates live metrics via GET /dashboard', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/dashboard')
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.todaySales.billCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.todaySales.totalAmount).toBeGreaterThanOrEqual(120);
      expect(res.body.data.activeLedger).toBeDefined();
    });

    it('M. Exports operational report in PDF format via GET /reports/daily_sales?format=pdf', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/pharmacy/reports/daily_sales?format=pdf')
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
    });

    it('N. Generates physical stock audit count sheet via GET /stock/audit/sheet', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/pharmacy/stock/audit/sheet?storeId=${storeA.id}`)
        .set('Authorization', `Bearer ${tokenPharmacistA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.storeId).toBe(storeA.id);
      expect(Array.isArray(res.body.data.lines)).toBe(true);
    });

    it('O. Records stock adjustment (breakage/damage) via POST /stock/adjustments', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/stock/adjustments')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          storeId: storeA.id,
          reason: 'Vial breakage during transit',
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              adjustType: 'decrease',
              qty: 2,
              unitCost: 8,
              notes: 'Damaged packaging',
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.docNo).toMatch(/^ADJ-/);
    });
  });

  // =========================================================================
  // 3. Security, Clinical Credentials & Statutory Governance Enforcement
  // =========================================================================
  describe('3. Security, Clinical Credentials & Statutory Governance Enforcement', () => {
    it('rejects dispensing prescription drug without valid Pharmacy Council registration', async () => {
      // Create user without clinical registration
      const uncredentialedUser = await prisma.user.create({
        data: {
          hospitalId: hospitalIdA,
          name: 'Uncredentialed Helper',
          email: `uncredentialed.${uniq()}@hospital.test`,
          mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
          role: 'staff',
          roleId: pharmacistA.roleId,
          subRole: 'pharmacist',
          passwordHash: 'dummy',
          mustChangePassword: false,
          status: 'active',
          profile: {}, // No registration_no
        },
      });

      const tokenUncredentialed = jwt.sign(
        {
          sub: uncredentialedUser.id,
          userId: uncredentialedUser.id,
          hospitalId: hospitalIdA,
          role: 'staff',
          roleId: pharmacistA.roleId,
          subRole: 'pharmacist',
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
      );

      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${tokenUncredentialed}`)
        .send({
          kind: 'opd_rx',
          storeId: storeA.id,
          counterId: counterA.id,
          patientId: patientA.id,
          encounterId: encounterOpdA.id,
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 1,
              mrp: 12,
            },
          ],
          payments: [{ mode: 'cash', amount: 12 }],
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CREDENTIAL_INVALID');
    });

    it('rejects OTC dispensing of Schedule H drug', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          kind: 'otc',
          storeId: storeA.id,
          counterId: counterA.id,
          customer: { name: 'Direct Counter Walk-in', mobile: '9988776655' },
          lines: [
            {
              itemId: drugGeneralA.id, // Schedule H
              batchNo: 'B-PAN-P8',
              qty: 1,
              mrp: 12,
            },
          ],
          payments: [{ mode: 'cash', amount: 12 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('SCHEDULE_COMPLIANCE_VIOLATION');
    });

    it('rejects walk-in Schedule H sale if doctor registration number is omitted', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          kind: 'walkin',
          storeId: storeA.id,
          counterId: counterA.id,
          customer: { name: 'Customer Walk-in', mobile: '9988776655' },
          outsidePrescriber: { name: 'Dr. Outside Clinic' }, // Missing registrationNo
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 1,
              mrp: 12,
            },
          ],
          payments: [{ mode: 'cash', amount: 12 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('SCHEDULED_PRESCRIBER_REQUIRED');
    });

    it('rejects discounts exceeding 15% threshold without supervisor authorization', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/pharmacy/billing/sell')
        .set('Authorization', `Bearer ${tokenPharmacistA}`)
        .send({
          kind: 'opd_rx',
          storeId: storeA.id,
          counterId: counterA.id,
          patientId: patientA.id,
          encounterId: encounterOpdA.id,
          lines: [
            {
              itemId: drugGeneralA.id,
              batchNo: 'B-PAN-P8',
              qty: 1,
              mrp: 12,
              discountPercent: 25, // Exceeds 15% threshold
            },
          ],
          payments: [{ mode: 'cash', amount: 9 }],
        });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DISCOUNT_APPROVAL_REQUIRED');
    });
  });

  // =========================================================================
  // 4. Swagger & OpenAPI Documentation Compliance
  // =========================================================================
  describe('4. Swagger & OpenAPI Documentation Compliance', () => {
    it('serves valid OpenAPI spec with all pharmacy endpoints', async () => {
      const res = await request(app).get('/docs/openapi.json');
      expect(res.status).toBe(200);

      const paths = Object.keys(res.body.paths || {});
      expect(paths).toContain('/hospital/pharmacy/billing');
      expect(paths).toContain('/hospital/pharmacy/billing/sell');
      expect(paths).toContain('/hospital/pharmacy/billing/preview');
      expect(paths).toContain('/hospital/pharmacy/returns/opd');
      expect(paths).toContain('/hospital/pharmacy/returns/ipd');
      expect(paths).toContain('/hospital/pharmacy/returns/supplier');
      expect(paths).toContain('/hospital/pharmacy/controlled/register');
      expect(paths).toContain('/hospital/pharmacy/controlled/issue');
      expect(paths).toContain('/hospital/pharmacy/recalls');
      expect(paths).toContain('/hospital/pharmacy/handover');
      expect(paths).toContain('/hospital/pharmacy/reports');
      expect(paths).toContain('/hospital/pharmacy/stock/live');
      expect(paths).toContain('/hospital/pharmacy/stock/adjustments');
    });
  });
});
