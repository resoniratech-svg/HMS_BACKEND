import request from 'supertest';
import { randomUUID } from 'crypto';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';

export const API = '/api/v1/superadmin';
export const PASSWORD = 'ValidPass@1';

export function uniq(): string {
  return randomUUID().slice(0, 8);
}

export function randomMobile(): string {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}

type Role = 'super_admin' | 'support_engineer' | 'platform_finance' | 'hospital_admin';

export async function createUser(role: Role, opts: { hospitalId?: string; mustChangePassword?: boolean; password?: string } = {}) {
  const tag = uniq();
  return prisma.user.create({
    data: {
      name: `Test ${role} ${tag}`,
      email: `${role}.${tag}@test.local`,
      mobile: randomMobile(),
      role,
      hospitalId: opts.hospitalId ?? null,
      passwordHash: await hashPassword(opts.password ?? PASSWORD),
      mustChangePassword: opts.mustChangePassword ?? false,
      status: 'active',
    },
  });
}

export async function login(emailOrMobile: string, password = PASSWORD): Promise<{ token: string; cookie: string; body: Record<string, unknown> }> {
  const res = await request(app).post(`${API}/auth/login`).send({ emailOrMobile, password });
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.find((c) => c.startsWith('refresh_token=')) ?? '';
  return { token: res.body.data?.accessToken ?? '', cookie: cookie.split(';')[0], body: res.body };
}

export async function loginAs(role: Role, opts: { hospitalId?: string } = {}) {
  const user = await createUser(role, opts);
  const { token } = await login(user.email);
  return { user, token };
}

export async function createPlan(overrides: Partial<{ priceMonthly: number; priceYearly: number; trialDays: number }> = {}) {
  const tag = uniq().toUpperCase();
  return prisma.plan.create({
    data: {
      name: `Test Plan ${tag}`,
      code: `T${tag}`,
      priceMonthly: overrides.priceMonthly ?? 1000,
      priceYearly: overrides.priceYearly ?? 10000,
      trialDays: overrides.trialDays ?? 14,
      modules: ['registration', 'billing', 'opd', 'reports'],
      maxUsers: 10, maxBeds: 20, maxBranches: 1, storageGb: 5, smsCredits: 0,
    },
  });
}

export async function createHospital(planId: string, overrides: Partial<{ status: string; state: string; trialEndsAt: Date | null }> = {}) {
  const tag = uniq();
  return prisma.hospital.create({
    data: {
      code: `TST${tag.slice(0, 6).toUpperCase()}`,
      name: `Test Hospital ${tag}`,
      legalName: `Test Hospital ${tag} Pvt Ltd`,
      hospitalType: 'clinic',
      email: `hospital.${tag}@test.local`,
      phone: randomMobile(),
      addressLine1: '1 Test Road',
      city: 'Hyderabad',
      state: overrides.state ?? 'Telangana',
      pincode: '500001',
      subdomain: `test-${tag}`,
      planId,
      billingCycle: 'monthly',
      enabledModules: ['registration', 'billing'],
      limits: { max_users: 10, max_beds: 20, max_branches: 1, storage_gb: 5, sms_credits: 0 },
      status: overrides.status ?? 'active',
      trialEndsAt: overrides.trialEndsAt ?? null,
    },
  });
}

// Removes everything created for the given hospitals and users
export async function cleanup(ids: { hospitalIds?: string[]; userIds?: string[]; planIds?: string[] }) {
  const hospitalIds = ids.hospitalIds ?? [];
  const hospitalUsers = hospitalIds.length
    ? (await prisma.user.findMany({ where: { hospitalId: { in: hospitalIds } }, select: { id: true } })).map((u) => u.id)
    : [];
  const userIds = [...(ids.userIds ?? []), ...hospitalUsers];

  await prisma.auditLog.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { hospitalId: { in: hospitalIds } }] } });
  await prisma.dataImport.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.supportTicket.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.invoice.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.hospital.deleteMany({ where: { id: { in: hospitalIds } } });
  if (ids.planIds?.length) {
    await prisma.invoice.deleteMany({ where: { planId: { in: ids.planIds } } });
    await prisma.hospital.deleteMany({ where: { planId: { in: ids.planIds } } });
    await prisma.plan.deleteMany({ where: { id: { in: ids.planIds } } });
  }
}

export { app, prisma, request };
