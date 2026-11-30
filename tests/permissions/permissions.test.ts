jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, loginAs, cleanup, createPlan, createHospital } from '../helpers';

type Role = 'super_admin' | 'support_engineer' | 'platform_finance';

// Spec 15.3: for each module, a read endpoint and a write endpoint, with the roles allowed
const MATRIX: Array<{ module: string; read: string; write?: [string, string]; canRead: Role[]; canWrite: Role[] }> = [
  { module: 'Dashboard', read: '/dashboard', canRead: ['super_admin', 'support_engineer', 'platform_finance'], canWrite: [] },
  { module: 'Hospitals', read: '/hospitals', write: ['post', '/hospitals'], canRead: ['super_admin', 'support_engineer', 'platform_finance'], canWrite: ['super_admin'] },
  { module: 'Plans', read: '/plans', write: ['post', '/plans'], canRead: ['super_admin', 'platform_finance'], canWrite: ['super_admin'] },
  { module: 'Billing', read: '/invoices', write: ['post', '/invoices'], canRead: ['super_admin', 'platform_finance'], canWrite: ['super_admin', 'platform_finance'] },
  { module: 'Masters', read: '/masters/drug', write: ['post', '/masters/drug'], canRead: ['super_admin', 'support_engineer'], canWrite: ['super_admin'] },
  { module: 'Templates', read: '/templates', write: ['post', '/templates'], canRead: ['super_admin', 'support_engineer'], canWrite: ['super_admin'] },
  { module: 'Support tickets', read: '/tickets', write: ['post', '/tickets'], canRead: ['super_admin', 'support_engineer'], canWrite: ['super_admin', 'support_engineer'] },
  { module: 'Support imports', read: '/imports', canRead: ['super_admin', 'support_engineer'], canWrite: [] },
  { module: 'Settings', read: '/settings', write: ['put', '/settings/company'], canRead: ['super_admin'], canWrite: ['super_admin'] },
  { module: 'Platform users', read: '/users', write: ['post', '/users'], canRead: ['super_admin'], canWrite: ['super_admin'] },
  { module: 'Audit log', read: '/audit-logs', canRead: ['super_admin'], canWrite: [] },
];

const ROLES: Role[] = ['super_admin', 'support_engineer', 'platform_finance'];

describe('Permission matrix (spec 15.3)', () => {
  const tokens = {} as Record<Role | 'hospital_admin', string>;
  const userIds: string[] = [];

  beforeAll(async () => {
    for (const role of ROLES) {
      const { user, token } = await loginAs(role);
      tokens[role] = token;
      userIds.push(user.id);
    }
  });

  afterAll(async () => {
    await cleanup({ userIds });
    await prisma.$disconnect();
  });

  for (const row of MATRIX) {
    for (const role of ROLES) {
      const allowed = row.canRead.includes(role);
      it(`${role} ${allowed ? 'can' : 'cannot'} view ${row.module}`, async () => {
        const res = await request(app).get(`${API}${row.read}`).set('Authorization', `Bearer ${tokens[role]}`);
        if (allowed) expect(res.status).toBe(200);
        else expect(res.status).toBe(403);
      });

      if (row.write) {
        const [method, path] = row.write;
        const canWrite = row.canWrite.includes(role);
        it(`${role} ${canWrite ? 'can' : 'cannot'} change ${row.module}`, async () => {
          // An empty body: allowed roles reach validation (400), others are stopped first (403)
          const res = await request(app)[method as 'post' | 'put'](`${API}${path}`).set('Authorization', `Bearer ${tokens[role]}`).send({});
          if (canWrite) expect(res.status).not.toBe(403);
          else expect(res.status).toBe(403);
        });
      }
    }
  }

  it('rejects requests without a token', async () => {
    const res = await request(app).get(`${API}/hospitals`);
    expect(res.status).toBe(401);
  });

  it('hospital admins cannot use the Super Admin API', async () => {
    const plan = await createPlan();
    const hospital = await createHospital(plan.id);
    const { user, token } = await loginAs('hospital_admin', { hospitalId: hospital.id });
    for (const path of ['/dashboard', '/hospitals', '/plans', '/invoices', '/users', '/audit-logs']) {
      const res = await request(app).get(`${API}${path}`).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
    await cleanup({ hospitalIds: [hospital.id], userIds: [user.id], planIds: [plan.id] });
  });
});
