import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { hashPassword } from '../../../src/utils/crypto';
import {
  HOSPITAL_API,
  PASSWORD,
  createHospitalFixture,
  cleanupHospitalFixture,
  loginHospital,
  randomMobile,
  uniq,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Admin Portal — Deep Edge Cases & Security Boundary Tests', () => {
  let fixtureA: Awaited<ReturnType<typeof createHospitalFixture>>;
  let fixtureB: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminTokenA: string;
  let adminTokenB: string;

  beforeAll(async () => {
    fixtureA = await createHospitalFixture({
      enabledModules: [
        'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy',
        'store', 'inventory', 'mrd', 'medical_records', 'housekeeping', 'reports', 'settings',
        'inspections', 'pricing', 'approvals', 'coupons', 'users', 'access',
      ],
      maxUsers: 10,
      maxBeds: 15,
      maxBranches: 2,
    });

    fixtureB = await createHospitalFixture({
      enabledModules: ['dashboard', 'opd', 'billing', 'reports'],
      maxUsers: 5,
      maxBeds: 5,
    });

    const loginResA = await loginHospital(fixtureA.adminUser.email);
    adminTokenA = loginResA.token;

    const loginResB = await loginHospital(fixtureB.adminUser.email);
    adminTokenB = loginResB.token;
  });

  afterAll(async () => {
    if (fixtureA?.hospital?.id) {
      await cleanupHospitalFixture(fixtureA.hospital.id, fixtureA.plan.id);
    }
    if (fixtureB?.hospital?.id) {
      await cleanupHospitalFixture(fixtureB.hospital.id, fixtureB.plan.id);
    }
  });

  // ─── 1. USER EXTRA ACCESS EDGE CASES ──────────────────────────────────────────

  describe('1. Per-User Extra Access Edge Cases', () => {
    let doctorUser: any;
    let doctorToken: string;

    beforeAll(async () => {
      const doctorRole = await prisma.role.findFirst({
        where: { hospitalId: fixtureA.hospital.id, baseRoleCode: 'doctor' },
      });

      const email = `doctor.edge.${uniq()}@test.local`;
      const mobile = randomMobile();

      doctorUser = await prisma.user.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          name: 'Dr. Extra Access Test',
          email,
          mobile,
          role: 'doctor',
          roleId: doctorRole?.id,
          passwordHash: await hashPassword(PASSWORD),
          mustChangePassword: false,
          status: 'active',
          loginChannels: ['web'],
          profile: {
            clinical: {
              registration_no: 'REG-MMC-99881',
              registration_expiry: '2030-12-31',
            },
          },
        },
      });

      const docLogin = await loginHospital(email);
      doctorToken = docLogin.token;
    });

    it('Doctor without extra access receives 403 on store items catalog', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/store/items`)
        .set('Authorization', `Bearer ${doctorToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('Admin grants extra_access for store module to this specific doctor', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/users/${doctorUser.id}/extra-access`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          extraAccess: {
            store: ['view', 'create'],
          },
          reason: 'Doctor assigned as Temporary Central Store Supervisor',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.extraAccess).toEqual({
        store: ['view', 'create'],
      });
    });

    it('Same doctor can now successfully access store endpoints via extra_access', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/store/items`)
        .set('Authorization', `Bearer ${doctorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('Doctor in Hospital B cannot access store endpoints', async () => {
      // Create doctor in Hospital B (where store is not part of plan)
      const docBEmail = `docb.${uniq()}@test.local`;
      await prisma.user.create({
        data: {
          hospitalId: fixtureB.hospital.id,
          name: 'Dr. Hospital B Staff',
          email: docBEmail,
          mobile: randomMobile(),
          role: 'doctor',
          passwordHash: await hashPassword(PASSWORD),
          mustChangePassword: false,
          status: 'active',
          loginChannels: ['web'],
        },
      });

      const docBLogin = await loginHospital(docBEmail);

      const checkRes = await request(app)
        .get(`${HOSPITAL_API}/store/purchase-orders`)
        .set('Authorization', `Bearer ${docBLogin.token}`);

      expect(checkRes.status).toBe(403);
      expect(checkRes.body.success).toBe(false);
    });
  });

  // ─── 2. LOCKOUT & LAST ADMIN SAFEGUARD EDGE CASES ─────────────────────────────

  describe('2. Lockout & Last Admin Safeguards', () => {
    it('Admin cannot deactivate their own user account', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/users/${fixtureA.adminUser.id}/status`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          status: 'inactive',
          reason: 'Accidental self deactivation',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/(cannot deactivate|lock).*(own account|yourself|self)/i);
    });

    it('Admin cannot deactivate the sole remaining active hospital_admin', async () => {
      // Create second admin
      const secondAdminRes = await request(app)
        .post(`${HOSPITAL_API}/users`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          name: 'Second Admin',
          email: `admin2.${uniq()}@test.local`,
          mobile: randomMobile(),
          role: 'hospital_admin',
          password: PASSWORD,
        });

      expect(secondAdminRes.status).toBe(201);
      const secondAdminId = secondAdminRes.body.data.id;

      // Deactivate second admin (works because primary admin is active)
      const deactRes = await request(app)
        .patch(`${HOSPITAL_API}/users/${secondAdminId}/status`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({ status: 'inactive', reason: 'Resigned' });

      expect(deactRes.status).toBe(200);

      // Now attempting to deactivate primary admin fails as only 1 active admin remains
      const failDeact = await request(app)
        .patch(`${HOSPITAL_API}/users/${fixtureA.adminUser.id}/status`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({ status: 'inactive', reason: 'Attempt to leave hospital with 0 admins' });

      expect(failDeact.status).toBe(400);
    });
  });

  // ─── 3. BED STATE MACHINE & BLOCK SAFEGUARD EDGE CASES ────────────────────────

  describe('3. Bed State Machine & Block Safeguards', () => {
    let bedId: string;

    beforeAll(async () => {
      const locRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          locationType: 'bed',
          code: `BED-EDGE-${uniq()}`,
          name: 'ICU Critical Care Bed 9',
          bedStatus: 'available',
        });

      expect(locRes.status).toBe(201);
      bedId = locRes.body.data.id;
    });

    it('Beds with occupied status cannot be blocked', async () => {
      // Manually set status to occupied to simulate an admitted inpatient
      await prisma.location.update({
        where: { id: bedId },
        data: { bedStatus: 'occupied' },
      });

      const blockRes = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/${bedId}/block`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          blockReason: 'Painting and wall repair',
          blockUntil: '2026-11-01',
        });

      expect(blockRes.status).toBe(400);
      expect(blockRes.body.success).toBe(false);
      expect(blockRes.body.message).toMatch(/cannot block an occupied bed/i);
    });

    it('Beds with occupied status cannot be deactivated', async () => {
      const deactRes = await request(app)
        .patch(`${HOSPITAL_API}/locations/${bedId}/status`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({ status: 'inactive' });

      expect(deactRes.status).toBe(400);
      expect(deactRes.body.success).toBe(false);
      expect(deactRes.body.message).toMatch(/cannot deactivate.*occupied/i);
    });

    it('Available bed can be blocked and unblocked successfully', async () => {
      await prisma.location.update({
        where: { id: bedId },
        data: { bedStatus: 'available' },
      });

      const blockRes = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/${bedId}/block`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          blockReason: 'Electrical inspection',
          blockUntil: '2026-10-30',
        });

      expect(blockRes.status).toBe(200);
      expect(blockRes.body.data.bedStatus).toBe('blocked');

      const unblockRes = await request(app)
        .post(`${HOSPITAL_API}/locations/beds/${bedId}/unblock`)
        .set('Authorization', `Bearer ${adminTokenA}`);

      expect(unblockRes.status).toBe(200);
      expect(unblockRes.body.data.bedStatus).toBe('available');
    });
  });

  // ─── 4. APPROVALS SELF-DECISION & IDEMPOTENCY EDGE CASES ───────────────────────

  describe('4. Approvals Self-Approval Prevention & Decision Idempotency', () => {
    let approvalId: string;

    it('Requester cannot approve their own approval request (CANNOT_SELF_APPROVE)', async () => {
      // Admin A creates approval request
      const createRes = await request(app)
        .post(`${HOSPITAL_API}/approvals`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          approvalType: 'discount',
          sourceType: 'bill',
          amount: 5000,
          reason: 'Special concession request for patient',
        });

      expect(createRes.status).toBe(201);
      approvalId = createRes.body.data.id;

      // Admin A attempts to approve it themselves
      const decideRes = await request(app)
        .post(`${HOSPITAL_API}/approvals/${approvalId}/decide`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({ decision: 'approve', comment: 'Self approving concession' });

      expect(decideRes.status).toBe(400);
      expect(decideRes.body.success).toBe(false);
      expect(decideRes.body.code).toBe('CANNOT_SELF_APPROVE');
    });

    it('Separate authorized user can approve the request, and second approval attempt fails with 409', async () => {
      // Create a manager approver user in hospital A
      const approverEmail = `manager.${uniq()}@test.local`;
      await prisma.user.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          name: 'Finance Manager Approver',
          email: approverEmail,
          mobile: randomMobile(),
          role: 'accounts',
          subRole: 'finance_manager',
          passwordHash: await hashPassword(PASSWORD),
          mustChangePassword: false,
          status: 'active',
          loginChannels: ['web'],
          extraAccess: { approvals: ['view', 'approve'] },
        },
      });

      const managerLogin = await loginHospital(approverEmail);

      // Finance manager approves request
      const approveRes = await request(app)
        .post(`${HOSPITAL_API}/approvals/${approvalId}/decide`)
        .set('Authorization', `Bearer ${managerLogin.token}`)
        .send({ decision: 'approve', comment: 'Concession approved per hospital charity policy' });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('approved');

      // Attempting to decide already approved request fails with 409 ALREADY_DECIDED
      const duplicateRes = await request(app)
        .post(`${HOSPITAL_API}/approvals/${approvalId}/decide`)
        .set('Authorization', `Bearer ${managerLogin.token}`)
        .send({ decision: 'reject', comment: 'Attempting to reject an already approved request' });

      expect(duplicateRes.status).toBe(409);
      expect(duplicateRes.body.code).toBe('ALREADY_DECIDED');
    });
  });

  // ─── 5. COUPONS USAGE & THRESHOLD EDGE CASES ──────────────────────────────────

  describe('5. Coupon Validity & Threshold Validation Edge Cases', () => {
    let activeCouponCode: string;
    let couponId: string;

    beforeAll(async () => {
      const today = new Date().toISOString().slice(0, 10);
      const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const res = await request(app)
        .post(`${HOSPITAL_API}/coupons`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          couponType: 'goodwill',
          patientName: 'Test Patient Once',
          valueType: 'percent',
          value: 10,
          maxValue: 200,
          services: ['opd_consultation', 'lab_test'],
          validFrom: today,
          validTill: nextMonth,
          usesAllowed: 1,
          issueReason: 'Foundation day patient promotion voucher',
        });

      expect(res.status).toBe(201);
      couponId = res.body.data.id;
      activeCouponCode = res.body.data.code;
    });

    it('Active coupon validates successfully for matching service and bill amount', async () => {
      const valRes = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${activeCouponCode}&service=opd_consultation&billAmount=1000`,
        )
        .set('Authorization', `Bearer ${adminTokenA}`);

      expect(valRes.status).toBe(200);
      expect(valRes.body.data.valid).toBe(true);
      expect(valRes.body.data.discountAmount).toBe(100); // 10% of 1000
    });

    it('Coupon validation returns invalid when requested service is not eligible', async () => {
      const valRes = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${activeCouponCode}&service=pharmacy_sales&billAmount=1000`,
        )
        .set('Authorization', `Bearer ${adminTokenA}`);

      expect(valRes.status).toBe(200);
      expect(valRes.body.data.valid).toBe(false);
      expect(valRes.body.data.reason).toMatch(/not valid for service/i);
    });

    it('Coupon validation returns invalid after voucher is cancelled / voided', async () => {
      const voidRes = await request(app)
        .post(`${HOSPITAL_API}/coupons/${couponId}/void`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({ reason: 'Voided by audit' });

      expect(voidRes.status).toBe(200);

      const checkRes = await request(app)
        .get(
          `${HOSPITAL_API}/coupons/validate?code=${activeCouponCode}&service=opd_consultation&billAmount=1000`,
        )
        .set('Authorization', `Bearer ${adminTokenA}`);

      expect(checkRes.status).toBe(200);
      expect(checkRes.body.data.valid).toBe(false);
      expect(checkRes.body.data.reason).toMatch(/cancelled/i);
    });
  });

  // ─── 6. STORE INVENTORY BALANCE SAFEGUARD EDGE CASES ──────────────────────────

  describe('6. Store Inventory Balance Safeguard Edge Cases', () => {
    let itemId: string;
    let storeLocId: string;
    let deptId: string;

    beforeAll(async () => {
      // Create store location
      const storeRes = await request(app)
        .post(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          locationType: 'store',
          code: `STR-EDG-${uniq()}`,
          name: 'Main Emergency Pharmacy Store',
        });
      storeLocId = storeRes.body.data.id;

      // Create department
      const deptRes = await request(app)
        .post(`${HOSPITAL_API}/departments`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          code: `DEP-EDG-${uniq()}`,
          name: 'Emergency Ward Department',
          deptType: 'clinical',
        });
      deptId = deptRes.body.data.id;

      // Create item
      const itemRes = await request(app)
        .post(`${HOSPITAL_API}/store/items`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          code: `ITM-EDG-${uniq()}`,
          name: 'Surgical Gauze Pads Sterile 10x10',
          category: 'consumables',
          unit: 'pack',
          reorderLevel: 50,
          minStock: 20,
        });
      itemId = itemRes.body.data.id;

      // Seed only 10 units in stock_movements
      await prisma.stockMovement.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          itemId,
          locationId: storeLocId,
          batchNo: 'BATCH-GZ-01',
          qty: 10,
          movementType: 'grn',
        },
      });
    });

    it('Issuing stock with quantity > available on-hand aborts with INSUFFICIENT_STOCK', async () => {
      const issueRes = await request(app)
        .post(`${HOSPITAL_API}/store/issues`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          fromLocationId: storeLocId,
          departmentId: deptId,
          lines: [
            {
              itemId,
              qty: 50, // Available is only 10!
            },
          ],
        });

      expect(issueRes.status).toBe(400);
      expect(issueRes.body.code).toBe('INSUFFICIENT_STOCK');
    });

    it('Issuing stock within available on-hand balance succeeds and updates ledger', async () => {
      const issueRes = await request(app)
        .post(`${HOSPITAL_API}/store/issues`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          fromLocationId: storeLocId,
          departmentId: deptId,
          lines: [
            {
              itemId,
              qty: 4, // Available is 10, so 4 is valid
              batchNo: 'BATCH-GZ-01',
            },
          ],
        });

      expect(issueRes.status).toBe(201);
      expect(issueRes.body.success).toBe(true);
      expect(issueRes.body.data.docNo).toMatch(/^ISS-/);

      // Verify remaining stock is now 6 (10 - 4)
      const balances = await prisma.stockMovement.aggregate({
        where: { hospitalId: fixtureA.hospital.id, itemId, locationId: storeLocId },
        _sum: { qty: true },
      });
      expect(Number(balances._sum.qty)).toBe(6);
    });
  });

  // ─── 7. MRD RESTRICTED CASE LEGAL GUARD EDGE CASES ────────────────────────────

  describe('7. MRD Restricted Case (MLC/VIP) Legal Guard & Audit Edge Cases', () => {
    let restrictedEntryId: string;

    beforeAll(async () => {
      const mrdRes = await request(app)
        .post(`${HOSPITAL_API}/mrd`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          entryType: 'mlc',
          restricted: true,
          data: {
            policeStation: 'Cantonment Police Station',
            firNumber: 'FIR/2026/8941',
            confidentialFindings: 'Gunshot entry wound at left subcostal margin',
          },
        });

      expect(mrdRes.status).toBe(201);
      restrictedEntryId = mrdRes.body.data.id;
    });

    it('Standard GET on restricted record masks confidential clinical/legal payload', async () => {
      const getRes = await request(app)
        .get(`${HOSPITAL_API}/mrd/${restrictedEntryId}`)
        .set('Authorization', `Bearer ${adminTokenA}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.success).toBe(true);
      expect(getRes.body.data.restricted).toBe(true);
      // Payload is masked
      expect(getRes.body.data.data._restricted).toBe(true);
      expect(getRes.body.data.data.confidentialFindings).toBeUndefined();
    });

    it('Opening restricted record with reason reveals payload and creates audit row', async () => {
      const openSuccess = await request(app)
        .post(`${HOSPITAL_API}/mrd/${restrictedEntryId}/open`)
        .set('Authorization', `Bearer ${adminTokenA}`)
        .send({
          reason: 'Subpoena received from Sessions Court Criminal Bench Order 44/2026',
        });

      expect(openSuccess.status).toBe(200);
      expect(openSuccess.body.success).toBe(true);
      expect(openSuccess.body.data.data.confidentialFindings).toContain('Gunshot entry wound');
      expect(openSuccess.body.data.data.firNumber).toBe('FIR/2026/8941');

      // Verify permanent audit record
      const auditRow = await prisma.auditLog.findFirst({
        where: {
          hospitalId: fixtureA.hospital.id,
          module: 'mrd',
          entityId: restrictedEntryId,
        },
      });

      expect(auditRow).toBeDefined();
    });
  });

  // ─── 8. STRICT TENANT ISOLATION CROSS-TENANT ATTACK EDGE CASES ────────────────

  describe('8. Cross-Tenant Data Isolation Edge Cases', () => {
    it('Admin B cannot view Hospital A locations or resources', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/locations`)
        .set('Authorization', `Bearer ${adminTokenB}`);

      expect(res.status).toBe(200);
      // None of Hospital A's locations can leak into Hospital B
      const ids = res.body.data.map((loc: any) => loc.hospitalId);
      for (const hId of ids) {
        expect(hId).toBe(fixtureB.hospital.id);
        expect(hId).not.toBe(fixtureA.hospital.id);
      }
    });

    it('Admin B cannot mutate Hospital A users or extra access', async () => {
      const attackRes = await request(app)
        .put(`${HOSPITAL_API}/users/${fixtureA.adminUser.id}/extra-access`)
        .set('Authorization', `Bearer ${adminTokenB}`)
        .send({
          extraAccess: { billing: ['approve'] },
          reason: 'Cross tenant attack attempt',
        });

      expect(attackRes.status).toBe(404);
      expect(attackRes.body.success).toBe(false);
    });

    it('Admin B cannot inspect Hospital A audit log records', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/audit`)
        .set('Authorization', `Bearer ${adminTokenB}`);

      expect(res.status).toBe(200);
      const auditLogs = res.body.logs ?? [];
      for (const log of auditLogs) {
        expect(log.hospitalId).toBe(fixtureB.hospital.id);
        expect(log.hospitalId).not.toBe(fixtureA.hospital.id);
      }
    });
  });
});
