import request from 'supertest';
import { randomUUID } from 'crypto';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';
import { bootstrapHospital } from '../../src/modules/hospital/common/bootstrap';

export const HOSPITAL_API = '/api/v1/hospital';
export const PASSWORD = 'ValidHospitalPass@1';

export function uniq(): string {
  return randomUUID().slice(0, 8);
}

export function randomMobile(): string {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}

export async function createHospitalFixture(opts: {
  hospitalStatus?: string;
  enabledModules?: string[];
  maxUsers?: number;
  maxBeds?: number;
  maxBranches?: number;
} = {}) {
  const tag = uniq();
  const plan = await prisma.plan.create({
    data: {
      name: `Test Plan ${tag}`,
      code: `P${tag.toUpperCase()}`,
      priceMonthly: 5000,
      priceYearly: 50000,
      trialDays: 14,
      modules: opts.enabledModules ?? [
        'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy',
        'inventory', 'laboratory', 'radiology', 'ot', 'emergency', 'nursing', 'icu_nicu',
        'mrd', 'housekeeping', 'teleconsult', 'blood_bank', 'asset_management',
        'ambulance', 'biomedical_waste', 'dietary', 'cssd', 'feedback',
        'insurance', 'queue_management', 'marketing', 'sms_campaign', 'reports', 'settings'
      ],
      maxUsers: opts.maxUsers ?? 10,
      maxBeds: opts.maxBeds ?? 20,
      maxBranches: opts.maxBranches ?? 2,
      storageGb: 10,
      smsCredits: 500,
    },
  });

  const hospital = await prisma.hospital.create({
    data: {
      code: `H${tag.slice(0, 6).toUpperCase()}`,
      name: `Hospital ${tag}`,
      legalName: `Hospital ${tag} Healthcare Private Limited`,
      hospitalType: 'multi_speciality',
      email: `hospital.${tag}@test.local`,
      phone: randomMobile(),
      addressLine1: '42 Medical Center Way',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      subdomain: `hosp-${tag}`,
      planId: plan.id,
      billingCycle: 'monthly',
      enabledModules: opts.enabledModules ?? [
        'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy',
        'inventory', 'laboratory', 'radiology', 'ot', 'emergency', 'nursing', 'icu_nicu',
        'mrd', 'housekeeping', 'teleconsult', 'blood_bank', 'asset_management',
        'ambulance', 'biomedical_waste', 'dietary', 'cssd', 'feedback',
        'insurance', 'queue_management', 'marketing', 'sms_campaign', 'reports', 'settings'
      ],
      limits: {
        max_users: opts.maxUsers ?? 10,
        max_beds: opts.maxBeds ?? 20,
        max_branches: opts.maxBranches ?? 2,
        storage_gb: 10,
        sms_credits: 500,
      },
      status: opts.hospitalStatus ?? 'active',
    },
  });

  // Seed default settings and system roles
  await bootstrapHospital(hospital.id);

  // Retrieve admin role
  const adminRole = await prisma.role.findFirst({
    where: {
      hospitalId: hospital.id,
      OR: [
        { code: 'hospital_admin' },
        { baseRoleCode: 'hospital_admin' },
        { code: 'ROLE_HOSPITAL_ADMIN' },
      ],
    },
  });

  const adminUser = await prisma.user.create({
    data: {
      hospitalId: hospital.id,
      name: `Admin ${tag}`,
      email: `admin.${tag}@test.local`,
      mobile: randomMobile(),
      role: 'hospital_admin',
      roleId: adminRole?.id ?? null,
      passwordHash: await hashPassword(PASSWORD),
      mustChangePassword: false,
      status: 'active',
      loginChannels: ['web', 'doctor_app'],
    },
  });

  return { plan, hospital, adminRole, adminUser };
}

export async function loginHospital(emailOrMobile: string, password = PASSWORD): Promise<{
  status: number;
  token: string;
  cookie: string;
  body: Record<string, any>;
}> {
  const res = await request(app)
    .post(`${HOSPITAL_API}/auth/login`)
    .send({ emailOrMobile, password });

  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.find((c) => c.startsWith('refresh_token=')) ?? '';
  return {
    status: res.status,
    token: res.body.data?.accessToken ?? '',
    cookie: cookie.split(';')[0],
    body: res.body,
  };
}

export async function cleanupHospitalFixture(hospitalId: string, planId?: string) {
  // Clear any references from users to branches/departments
  await prisma.user.updateMany({
    where: { hospitalId },
    data: { branchId: null, departmentId: null, roleId: null },
  });

  // Clear department heads
  await prisma.department.updateMany({
    where: { hospitalId },
    data: { headUserId: null },
  });

  // Delete child records across all 16 tables
  await prisma.stockMovement.deleteMany({ where: { hospitalId } });
  await prisma.stockDocument.deleteMany({ where: { hospitalId } });
  await prisma.item.deleteMany({ where: { hospitalId } });
  await prisma.mrdEntry.deleteMany({ where: { hospitalId } });
  await prisma.task.deleteMany({ where: { hospitalId } });
  await prisma.complianceRecord.deleteMany({ where: { hospitalId } });

  // Break circular / cross references for accounts before deletion
  await prisma.cashLedgerEntry.updateMany({
    where: { hospitalId },
    data: { bankItemId: null, sourceLedgerId: null },
  });
  await prisma.payment.updateMany({
    where: { hospitalId },
    data: { bankItemId: null, payerCaseId: null, payerInvoiceId: null },
  });
  await prisma.bill.updateMany({
    where: { hospitalId },
    data: { payerInvoiceId: null },
  });
  await prisma.encounter.updateMany({
    where: { hospitalId },
    data: { payerCaseId: null },
  });

  // Delete accounts tables
  await prisma.paymentOut.deleteMany({ where: { hospitalId } });
  await prisma.bankItem.deleteMany({ where: { hospitalId } });
  await prisma.payerInvoice.deleteMany({ where: { hospitalId } });
  await prisma.payerCase.deleteMany({ where: { hospitalId } });
  await prisma.accountClose.deleteMany({ where: { hospitalId } });

  // Delete clinical, diagnostic and nursing records linked to encounters
  await prisma.radiologyReport.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.imagingStudy.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.specimen.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.medicationAdministration.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.medicationOrder.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.clinicalNote.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.diagnosis.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.observation.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.allergy.deleteMany({ where: { hospitalId } }).catch(() => {});

  // Delete reception and core clinical-operations tables in foreign-key safe order
  await prisma.charge.deleteMany({ where: { hospitalId } });
  await prisma.payment.deleteMany({ where: { hospitalId } });
  await prisma.bill.deleteMany({ where: { hospitalId } });
  await prisma.cashLedgerEntry.deleteMany({ where: { hospitalId } });
  await prisma.cashLedger.deleteMany({ where: { hospitalId } });
  await prisma.serviceOrder.deleteMany({ where: { hospitalId } });
  await prisma.encounterLocation.deleteMany({ where: { hospitalId } });
  await prisma.encounter.deleteMany({ where: { hospitalId } });
  await prisma.patient.deleteMany({ where: { hospitalId } });

  await prisma.approval.deleteMany({ where: { hospitalId } });
  await prisma.coupon.deleteMany({ where: { hospitalId } });
  await prisma.rule.deleteMany({ where: { hospitalId } });
  await prisma.priceItem.deleteMany({ where: { hospitalId } });
  await prisma.party.deleteMany({ where: { hospitalId } });

  await prisma.notification.deleteMany({ where: { hospitalId } });
  await prisma.hospitalSetting.deleteMany({ where: { hospitalId } });
  await prisma.department.deleteMany({ where: { hospitalId } });

  // Delete locations (child first by removing parent references)
  await prisma.location.updateMany({
    where: { hospitalId },
    data: { parentId: null, branchId: null },
  });
  await prisma.location.deleteMany({ where: { hospitalId } });

  // Delete HR portal tables & duty roster before users
  await prisma.payslip.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.payrollRun.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.attendance.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.leaveRequest.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.candidate.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.jobOpening.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
  await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});

  // Delete users and refresh tokens
  const users = await prisma.user.findMany({ where: { hospitalId }, select: { id: true } });
  const userIds = users.map((u) => u.id);
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.auditLog.deleteMany({ where: { hospitalId } });
  await prisma.user.deleteMany({ where: { hospitalId } });

  // Delete roles
  await prisma.role.deleteMany({ where: { hospitalId } });

  // Delete support tickets, invoices, data imports associated with hospital
  await prisma.supportTicket.deleteMany({ where: { hospitalId } });
  await prisma.invoice.deleteMany({ where: { hospitalId } });
  await prisma.dataImport.deleteMany({ where: { hospitalId } });

  // Delete hospital and plan
  await prisma.hospital.delete({ where: { id: hospitalId } });
  if (planId) {
    await prisma.plan.delete({ where: { id: planId } });
  }
}
