import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';
import { reserveBedCore } from '../../../src/modules/hospital/core/bed-flow.core';

describe('Receptionist Portal Phase 8: Tenant Isolation, Concurrency & Comprehensive Governance', () => {
  let fixtureA: Awaited<ReturnType<typeof createHospitalFixture>>;
  let fixtureB: Awaited<ReturnType<typeof createHospitalFixture>>;
  let tokenA: string;
  let tokenB: string;
  let userA: any;
  let userB: any;
  let branchA1: any;
  let wardA: any;
  let bedA1: any;

  beforeAll(async () => {
    fixtureA = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd', 'ipd', 'emergency'],
      maxBeds: 20,
    });
    fixtureB = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd', 'ipd', 'emergency'],
      maxBeds: 20,
    });

    const roleA = await prisma.role.findFirst({
      where: { hospitalId: fixtureA.hospital.id, OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }] },
    });
    const roleB = await prisma.role.findFirst({
      where: { hospitalId: fixtureB.hospital.id, OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }] },
    });

    branchA1 = await prisma.location.create({
      data: {
        hospitalId: fixtureA.hospital.id,
        locationType: 'branch',
        code: `BR-${uniq().slice(0, 4)}`,
        name: 'Main Hospital Branch',
        status: 'active',
      },
    });

    wardA = await prisma.location.create({
      data: {
        hospitalId: fixtureA.hospital.id,
        parentId: branchA1.id,
        locationType: 'ward',
        code: `WRD-${uniq().slice(0, 4)}`,
        name: 'General Ward A',
        status: 'active',
      },
    });

    bedA1 = await prisma.location.create({
      data: {
        hospitalId: fixtureA.hospital.id,
        parentId: wardA.id,
        locationType: 'bed',
        code: `BED-${uniq().slice(0, 4)}`,
        name: 'Bed A-101',
        status: 'active',
        bedStatus: 'available',
        attributes: { bed_type: 'general', gender: 'any' },
      },
    });

    userA = await prisma.user.create({
      data: {
        hospitalId: fixtureA.hospital.id,
        name: 'Receptionist Tenant A',
        email: `recep.tenantA.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: roleA?.id ?? null,
        branchId: branchA1.id,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    userB = await prisma.user.create({
      data: {
        hospitalId: fixtureB.hospital.id,
        name: 'Receptionist Tenant B',
        email: `recep.tenantB.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: roleB?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    const loginResA = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: userA.email, password: PASSWORD });
    tokenA = loginResA.body.data.accessToken;

    const loginResB = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: userB.email, password: PASSWORD });
    tokenB = loginResB.body.data.accessToken;
  });

  afterAll(async () => {
    if (fixtureA?.hospital?.id) await cleanupHospitalFixture(fixtureA.hospital.id, fixtureA.plan.id);
    if (fixtureB?.hospital?.id) await cleanupHospitalFixture(fixtureB.hospital.id, fixtureB.plan.id);
  });

  describe('1. Multi-Tenant Cross-Access Isolation', () => {
    let patientAId: string;

    it('creates a patient in Tenant A', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          title: 'Mr',
          fullName: 'Suresh Kumar Isolation',
          gender: 'male',
          mobile: '9876543210',
          city: 'Hyderabad',
          payerType: 'cash',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      patientAId = res.body.data.patient.id;
    });

    it('prohibits Tenant B from fetching Tenant A patient details', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/${patientAId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('prohibits Tenant B from finding Tenant A patient via search', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/search`)
        .set('Authorization', `Bearer ${tokenB}`)
        .query({ q: 'Suresh Kumar Isolation' });

      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(0);
    });

    it('prohibits Tenant B from viewing Tenant A bed board', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/reception/admissions/bed-board`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      const beds = res.body.data.allBeds;
      const foundA1 = beds.find((b: any) => b.id === bedA1.id);
      expect(foundA1).toBeUndefined();
    });
  });

  describe('2. Sequential Numbering Concurrency & Non-Repeating Guarantee (Rule 16)', () => {
    it('concurrently generates unique patient numbers without collisions', async () => {
      const parallelRequests = 5;
      const results: string[] = await Promise.all(
        Array.from({ length: parallelRequests }).map(() =>
          getNextSequenceNumber(fixtureA.hospital.id, 'patient')
        )
      );

      expect(results).toHaveLength(parallelRequests);
      const uniqueSet = new Set(results);
      expect(uniqueSet.size).toBe(parallelRequests);
      results.forEach((no: string) => {
        expect(no).toMatch(/^UHID-\d+$/);
      });
    });

    it('concurrently generates unique bill numbers without collisions', async () => {
      const parallelRequests = 5;
      const results: string[] = await Promise.all(
        Array.from({ length: parallelRequests }).map(() =>
          getNextSequenceNumber(fixtureA.hospital.id, 'bill')
        )
      );

      expect(results).toHaveLength(parallelRequests);
      const uniqueSet = new Set(results);
      expect(uniqueSet.size).toBe(parallelRequests);
      results.forEach((no: string) => {
        expect(no).toMatch(/^BILL-/);
      });
    });
  });

  describe('3. Bed Reservation Concurrency (Rule 8 & one_active_per_bed constraint)', () => {
    let encounter1: any;
    let encounter2: any;

    beforeAll(async () => {
      const pat = await prisma.patient.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          patientNo: `PAT-${uniq().slice(0, 5)}`,
          title: 'Ms',
          fullName: 'Concurrency Test Patient',
          gender: 'female',
          status: 'active',
        },
      });

      encounter1 = await prisma.encounter.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          patientId: pat.id,
          encounterType: 'ipd',
          encounterNo: `IPD-${uniq().slice(0, 5)}`,
          status: 'open',
        },
      });

      encounter2 = await prisma.encounter.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          patientId: pat.id,
          encounterType: 'ipd',
          encounterNo: `IPD-${uniq().slice(0, 5)}`,
          status: 'open',
        },
      });
    });

    it('safely handles concurrent reservations on the same bed: exactly one succeeds', async () => {
      const attempts = await Promise.allSettled([
        reserveBedCore(fixtureA.hospital.id, encounter1.id, bedA1.id, userA.id),
        reserveBedCore(fixtureA.hospital.id, encounter2.id, bedA1.id, userA.id),
      ]);

      const fulfilled = attempts.filter((a) => a.status === 'fulfilled');
      const rejected = attempts.filter((a) => a.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      // Verify the bed in DB has bedStatus 'reserved'
      const updatedBed = await prisma.location.findUnique({ where: { id: bedA1.id } });
      expect(updatedBed?.bedStatus).toBe('reserved');
    });
  });

  describe('4. Zero Financial & Clinical Deletion Guarantee', () => {
    it('does not expose DELETE HTTP methods on critical reception modules', async () => {
      const deleteEndpoints = [
        `${HOSPITAL_API}/reception/patients/00000000-0000-0000-0000-000000000000`,
        `${HOSPITAL_API}/reception/billing/bills/00000000-0000-0000-0000-000000000000`,
        `${HOSPITAL_API}/reception/cash-ledgers/00000000-0000-0000-0000-000000000000`,
      ];

      for (const ep of deleteEndpoints) {
        const res = await request(app)
          .delete(ep)
          .set('Authorization', `Bearer ${tokenA}`);

        // Route should not exist (404/405), never execute a physical delete
        expect([404, 405]).toContain(res.status);
      }
    });
  });
});
