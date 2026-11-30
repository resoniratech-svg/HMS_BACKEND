// Run by tests/setup/globalSetup.ts in a child process (DATABASE_URL = test database), so Prisma is never
// loaded into Jest's parent context (under --runInBand that leaks Date / Error objects across realms).
import { prisma } from '../../src/db/prisma';
import { bootstrapHospital } from '../../src/modules/hospital/common/bootstrap';

// Two hospitals: suites use the first active one, and tenant-isolation tests need a second
const SHARED_HOSPITALS = [
  { code: 'HTESTSHD', name: 'Shared Test Hospital', subdomain: 'shared-test-hospital', phone: '9000000000' },
  { code: 'HTESTSH2', name: 'Second Test Hospital', subdomain: 'second-test-hospital', phone: '9000000001' },
];
const PLAN_CODE = 'HTESTSHD';

async function main(): Promise<void> {
  // Hospital creation needs SMTP configured and tested; nodemailer is stubbed for every test file
  // (tests/setup/noRealEmail.ts), so marking it tested here never sends real email.
  const smtp = await prisma.platformSetting.findUnique({ where: { key: 'smtp' } });
  const smtpValue = (smtp?.value ?? {}) as Record<string, unknown>;
  if (smtp && (!smtpValue.enabled || !smtpValue.last_tested)) {
    await prisma.platformSetting.update({
      where: { key: 'smtp' },
      data: { value: { ...smtpValue, enabled: true, last_tested: new Date().toISOString() } },
    });
  }

    const modules = [
      'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy', 'inventory', 'laboratory', 'radiology',
      'ot', 'emergency', 'nursing', 'icu_nicu', 'mrd', 'housekeeping', 'reports', 'settings',
    ];
    const plan = await prisma.plan.upsert({
      where: { code: PLAN_CODE },
      update: {},
      create: {
        name: 'Shared Test Plan',
        code: PLAN_CODE,
        priceMonthly: 5000,
        priceYearly: 50000,
        modules,
        maxUsers: 1000,
        maxBeds: 1000,
        maxBranches: 10,
        storageGb: 10,
      },
    });
    for (const h of SHARED_HOSPITALS) {
      const existing = await prisma.hospital.findFirst({ where: { code: h.code } });
      if (existing) {
        const missing = modules.filter((m) => !existing.enabledModules.includes(m));
        if (missing.length) await prisma.hospital.update({ where: { id: existing.id }, data: { enabledModules: [...existing.enabledModules, ...missing] } });
        continue;
      }
      const hospital = await prisma.hospital.create({
        data: {
          code: h.code,
          name: h.name,
          legalName: `${h.name} Private Limited`,
          hospitalType: 'multi_speciality',
          email: `${h.subdomain}@test.local`,
          phone: h.phone,
          addressLine1: '1 Test Street',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          subdomain: h.subdomain,
          planId: plan.id,
          billingCycle: 'monthly',
          enabledModules: modules,
          limits: { max_users: 1000, max_beds: 1000, max_branches: 10, storage_gb: 10, sms_credits: 500 },
          status: 'active',
        },
      });
      await bootstrapHospital(hospital.id);
    }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
