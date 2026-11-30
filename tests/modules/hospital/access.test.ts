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

describe('Hospital Access & Roles API (/api/v1/hospital/access and /roles)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let token: string;
  let adminRole: any;
  let nurseRole: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'opd', 'ipd', 'billing', 'pharmacy', 'mrd', 'users', 'access', 'audit'],
    });

    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    token = loginRes.body.data.accessToken;

    const roles = await prisma.role.findMany({
      where: { hospitalId: fixture.hospital.id },
    });
    adminRole = roles.find((r) => r.code === 'ROLE_HOSPITAL_ADMIN' || r.baseRoleCode === 'hospital_admin');
    nurseRole = roles.find((r) => r.code === 'ROLE_NURSE' || r.baseRoleCode === 'nurse');
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Permission Matrix Grid', () => {
    it('GET /access/matrix returns package modules and roles grid', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/access/matrix`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.modules).toBeDefined();
      expect(res.body.data.roles).toBeDefined();
      expect(res.body.data.matrix).toBeDefined();

      // Only package modules should be listed
      expect(res.body.data.modules).toContain('opd');
      expect(res.body.data.modules).toContain('billing');
    });

    it('GET /access/grid also returns package modules and roles grid', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/access/grid`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.matrix).toBeDefined();
    });
  });

  describe('Role Management', () => {
    it('GET /roles lists all roles with active user counts', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/roles`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const admin = res.body.data.find(
        (r: any) => r.code === 'ROLE_HOSPITAL_ADMIN' || r.basedOnRole === 'hospital_admin',
      );
      expect(admin).toBeDefined();
      expect(admin.isSystem).toBe(true);
      expect(admin.activeUserCount).toBeGreaterThanOrEqual(1);
    });

    it('POST /roles creates a custom role derived from a template', async () => {
      const customName = `Lead OT Nurse ${uniq()}`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/roles`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: customName,
          basedOnRole: 'nurse',
          description: 'Custom senior nurse role with OT and IPD management',
          permissions: {
            ipd: ['view', 'create', 'edit', 'print'],
            pharmacy: ['view'],
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe(customName);
      expect(res.body.data.isCustom).toBe(true);
      expect(res.body.data.baseRoleCode).toBe('nurse');
      expect(res.body.data.permissions.ipd).toContain('print');
    });
  });

  describe('Role Permissions & Admin Lockout Protection', () => {
    it('PUT /roles/:id/permissions updates role permissions', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/roles/${nurseRole.id}/permissions`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          permissions: {
            opd: ['view'],
            ipd: ['view', 'create', 'edit'],
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.permissions.ipd).toEqual(['view', 'create', 'edit']);
    });

    it('PUT /roles/:id/permissions protects hospital_admin from losing users/access/audit', async () => {
      // Attempt to strip all permissions from hospital_admin
      const res = await request(app)
        .put(`${HOSPITAL_API}/roles/${adminRole.id}/permissions`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          permissions: {
            opd: ['view'],
          },
        });

      expect(res.status).toBe(200);
      // Essential modules MUST NOT be stripped
      expect(res.body.data.permissions.users).toBeDefined();
      expect(res.body.data.permissions.access).toBeDefined();
      expect(res.body.data.permissions.audit).toBeDefined();
    });
  });

  describe('Template Comparison & Reset', () => {
    it('GET /roles/:id/compare-default detects customizations', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/roles/${nurseRole.id}/compare-default`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.differences).toBeDefined();
    });

    it('POST /roles/:id/reset reverts role back to platform template', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/roles/${nurseRole.id}/reset`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify diff is now empty or identical
      const compareRes = await request(app)
        .get(`${HOSPITAL_API}/roles/${nurseRole.id}/compare-default`)
        .set('Authorization', `Bearer ${token}`);

      expect(compareRes.body.data.isIdentical).toBe(true);
    });
  });

  describe('Sidebar Preview & Access History', () => {
    it('GET /roles/:id/preview-sidebar previews modules for a role', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/roles/${adminRole.id}/preview-sidebar`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.visibleModules.length).toBeGreaterThan(0);
      const modNames = res.body.data.visibleModules.map((m: any) => m.module);
      expect(modNames).toContain('users');
    });

    it('GET /access/history returns access change audit trail', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/access/history`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });
});
