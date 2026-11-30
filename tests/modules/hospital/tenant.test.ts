import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
  randomMobile,
  PASSWORD,
} from '../../helpers/hospitalTestHelper';
import { checkEntitlement } from '../../../src/modules/hospital/common/entitlementClient';
import { withTenantSession } from '../../../src/modules/hospital/common/tenantContext';
import { hasValidClinicalRegistration } from '../../../src/modules/hospital/common/hospitalAuthorize';
import { hashPassword } from '../../../src/utils/crypto';

describe('Hospital Tenant Isolation, Entitlements & Safeguards', () => {
  let fixtureA: Awaited<ReturnType<typeof createHospitalFixture>>;
  let fixtureB: Awaited<ReturnType<typeof createHospitalFixture>>;

  beforeAll(async () => {
    fixtureA = await createHospitalFixture({ maxUsers: 2, maxBeds: 5, maxBranches: 1 });
    fixtureB = await createHospitalFixture();
  });

  afterAll(async () => {
    if (fixtureA?.hospital?.id) {
      await cleanupHospitalFixture(fixtureA.hospital.id, fixtureA.plan.id);
    }
    if (fixtureB?.hospital?.id) {
      await cleanupHospitalFixture(fixtureB.hospital.id, fixtureB.plan.id);
    }
  });

  describe('PostgreSQL Row-Level Security (Multi-Tenancy)', () => {
    it('enforces isolation: tenant A session cannot see or touch tenant B locations', async () => {
      // Create location directly for B
      const locB = await prisma.location.create({
        data: {
          hospitalId: fixtureB.hospital.id,
          locationType: 'building',
          code: `BLD-${uniq()}`,
          name: 'Hospital B Block',
        },
      });

      // Query within Tenant A's RLS session
      const visibleToA = await withTenantSession(fixtureA.hospital.id, fixtureA.adminUser.id, async (tx) => {
        return tx.location.findMany({
          where: { id: locB.id },
        });
      });

      expect(visibleToA.length).toBe(0);

      // Query within Tenant B's RLS session
      const visibleToB = await withTenantSession(fixtureB.hospital.id, fixtureB.adminUser.id, async (tx) => {
        return tx.location.findMany({
          where: { id: locB.id },
        });
      });

      expect(visibleToB.length).toBe(1);
      expect(visibleToB[0].id).toBe(locB.id);
    });
  });

  describe('Entitlement Client (Package Limits)', () => {
    it('throws 409 PACKAGE_LIMIT when user limit is reached', async () => {
      // fixtureA has maxUsers = 2. It currently has 1 admin user.
      // Add 1 more user to reach limit = 2
      await prisma.user.create({
        data: {
          hospitalId: fixtureA.hospital.id,
          name: 'Staff 2',
          email: `staff2.${uniq()}@test.local`,
          mobile: randomMobile(),
          role: 'receptionist',
          passwordHash: await hashPassword(PASSWORD),
          status: 'active',
        },
      });

      // Now active users = 2 (max_users = 2)
      // Attempting to check entitlement for creating another user should throw 409
      let error: any;
      try {
        await checkEntitlement(fixtureA.hospital.id, { action: 'create_user', roleCode: 'receptionist' });
      } catch (err) {
        error = err;
      }

      expect(error).toBeDefined();
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe('PACKAGE_LIMIT');
      expect(error.details?.limit).toBe(2);
      expect(error.details?.used).toBe(2);
    });

    it('throws 409 PACKAGE_LIMIT when module is not in hospital package', async () => {
      let error: any;
      try {
        await checkEntitlement(fixtureA.hospital.id, {
          action: 'assign_module',
          moduleKey: 'non_existent_or_unlicensed_module',
        });
      } catch (err) {
        error = err;
      }

      expect(error).toBeDefined();
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe('PACKAGE_LIMIT');
    });
  });

  describe('Statutory Clinical Writing Guard', () => {
    it('refuses clinical writing permission if doctor has no registration council / number', () => {
      const profile = {
        clinical: {
          qualifications: 'MBBS',
          council: '',
          registration_no: '',
        },
      };

      const result = hasValidClinicalRegistration(profile);
      expect(result).toBe(false);
    });

    it('refuses clinical writing permission if doctor registration has expired', () => {
      const profile = {
        clinical: {
          qualifications: 'MBBS, MD',
          council: 'MCI',
          registration_no: 'MCI-12345',
          registration_expiry: '2020-01-01', // in the past
        },
      };

      const result = hasValidClinicalRegistration(profile);
      expect(result).toBe(false);
    });

    it('allows clinical writing permission if doctor has valid council and future expiry', () => {
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 2);

      const profile = {
        clinical: {
          qualifications: 'MBBS, MS',
          council: 'Maharashtra Medical Council',
          registration_no: 'MMC-987654',
          registration_expiry: futureDate.toISOString().slice(0, 10),
        },
      };

      const result = hasValidClinicalRegistration(profile);
      expect(result).toBe(true);
    });
  });
});
