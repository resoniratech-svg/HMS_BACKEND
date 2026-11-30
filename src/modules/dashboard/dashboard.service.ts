import { computeUsage, computeOnboarding } from '../hospitals/hospitalInsights';
import { prisma } from '../../db/prisma';
import { resolveHospitalPackage } from '../../utils/packageEntitlements';
import { isSmtpConfigured } from '../../utils/mailer';
import { canAccess } from '../../config/permissions';
import { todayIst, addDays, daysBetween } from '../../utils/dates';

interface MonthSeries { month: string; count: number }
interface RevenueSeries { month: string; amount: number }

export async function getDashboard(role = '') {
  const now = new Date();
  // Date-only columns hold the IST calendar date as UTC midnight
  const today = todayIst(now);
  const in30Days = addDays(today, 30);
  // Start of the current month in IST, as an instant (for paid_at, a timestamp)
  const startOfMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1) - 5.5 * 3600000);

  // ─── Summary cards ─────────────────────────────────────────────────────────
  const [
    totalHospitals, activeCount, trialCount, graceOrSuspendedCount,
    expiringCount, openTickets,
  ] = await Promise.all([
    prisma.hospital.count({ where: { status: { not: 'terminated' } } }),
    prisma.hospital.count({ where: { status: 'active' } }),
    prisma.hospital.count({ where: { status: 'trial' } }),
    prisma.hospital.count({ where: { status: { in: ['grace', 'suspended'] } } }),
    prisma.hospital.count({
      where: {
        status: { not: 'terminated' },
        OR: [
          { subscriptionEndsAt: { gte: today, lte: in30Days } },
          { trialEndsAt: { gte: today, lte: in30Days } },
        ],
      },
    }),
    prisma.supportTicket.count({ where: { status: { notIn: ['resolved', 'closed'] } } }),
  ]);

  // MRR: sum of monthly equivalent of active hospitals
  const activeHospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    include: { plan: { select: { priceMonthly: true, priceYearly: true } } },
  });

  const mrr = activeHospitals.reduce((sum, h) => {
    const monthlyEquiv = h.billingCycle === 'yearly'
      ? Number(h.plan.priceYearly) / 12
      : Number(h.plan.priceMonthly);
    return sum + monthlyEquiv;
  }, 0);

  // Collected this month
  const collectedThisMonth = await prisma.invoice.aggregate({
    _sum: { total: true },
    where: { status: 'paid', paidAt: { gte: startOfMonth } },
  });

  // Overdue amount
  const overdueAmount = await prisma.invoice.aggregate({
    _sum: { total: true },
    where: { status: 'overdue' },
  });

  // ─── Charts ────────────────────────────────────────────────────────────────
  const twelveMonthsAgo = new Date(now);
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
  twelveMonthsAgo.setDate(1);
  twelveMonthsAgo.setHours(0, 0, 0, 0);

  const hospitalsPerMonth = await prisma.$queryRaw<MonthSeries[]>`
    SELECT TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month,
           COUNT(*)::int AS count
    FROM hospitals
    WHERE created_at >= ${twelveMonthsAgo}
    GROUP BY month ORDER BY month
  `;

  const revenuePerMonth = await prisma.$queryRaw<RevenueSeries[]>`
    SELECT TO_CHAR(paid_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month,
           COALESCE(SUM(total), 0)::float AS amount
    FROM invoices
    WHERE status = 'paid' AND paid_at >= ${twelveMonthsAgo}
    GROUP BY month ORDER BY month
  `;

  const hospitalsByPlan = await prisma.hospital.groupBy({
    by: ['planId'],
    where: { status: { not: 'terminated' } },
    _count: { id: true },
  });

  const planNames = await prisma.plan.findMany({
    where: { id: { in: hospitalsByPlan.map((h) => h.planId) } },
    select: { id: true, name: true },
  });

  const planMap = Object.fromEntries(planNames.map((p) => [p.id, p.name]));
  const hospitalsByPlanSeries = hospitalsByPlan.map((h) => ({
    planName: planMap[h.planId] ?? 'Unknown',
    count: h._count.id,
  }));

  // ─── Lists ────────────────────────────────────────────────────────────────
  const renewalsDue = await prisma.hospital.findMany({
    where: {
      status: { not: 'terminated' },
      OR: [
        { subscriptionEndsAt: { gte: today, lte: in30Days } },
        { trialEndsAt: { gte: today, lte: in30Days } },
      ],
    },
    select: {
      id: true, name: true, subscriptionEndsAt: true, trialEndsAt: true, status: true,
      plan: { select: { name: true } },
    },
    take: 20,
    orderBy: { subscriptionEndsAt: 'asc' },
  });

  const overdueInvoices = await prisma.invoice.findMany({
    where: { status: 'overdue' },
    select: {
      id: true, invoiceNo: true, total: true, dueDate: true,
      hospital: { select: { name: true } },
    },
    take: 20,
    orderBy: { dueDate: 'asc' },
  });

  const latestTickets = await prisma.supportTicket.findMany({
    where: { status: { notIn: ['resolved', 'closed'] } },
    select: {
      id: true, ticketNo: true, priority: true, status: true, subject: true,
      hospital: { select: { name: true } },
    },
    take: 10,
    orderBy: { createdAt: 'desc' },
  });

  // Spec 11.1: warn until SMTP is configured and a test email has succeeded
  const warnings: string[] = [];
  if (!(await isSmtpConfigured())) {
    warnings.push('SMTP is not configured and tested. Creating hospitals and users is blocked until a test email succeeds.');
  }

  // Hospital admins' password requests waiting for approval — only for roles that can act on them
  const showPasswordRequests = canAccess(role, 'passwordRequests', 'read');
  const [pendingPasswordRequests, passwordRequests] = showPasswordRequests
    ? await Promise.all([
      prisma.passwordResetRequest.count({ where: { status: 'pending' } }),
      prisma.passwordResetRequest.findMany({
        where: { status: 'pending' }, orderBy: { createdAt: 'asc' }, take: 10,
        select: {
          id: true, createdAt: true,
          user: { select: { name: true, email: true, mobile: true } },
          hospital: { select: { code: true, name: true } },
        },
      }),
    ])
    : [null, null];

  // ─── Phase 6: Aggregate metrics across non-terminated hospitals (Zero PHI) ───
  const allHospitalsForStats = await prisma.hospital.findMany({
    where: { status: { not: 'terminated' } },
    select: {
      id: true, name: true, code: true, hospitalType: true, status: true, enabledModules: true, limits: true, createdAt: true, planId: true,
      plan: { select: { maxUsers: true, maxBeds: true, maxBranches: true, storageGb: true, roleUserCaps: true, accessFeatures: true, unlimitedUsers: true } },
    },
  });

  // 1. Hospitals by enabled module count
  const moduleCountMap: Record<number, number> = {};
  for (const h of allHospitalsForStats) {
    const count = h.enabledModules.length;
    moduleCountMap[count] = (moduleCountMap[count] ?? 0) + 1;
  }
  const hospitalsByModuleCount = Object.entries(moduleCountMap)
    .map(([moduleCount, count]) => ({ moduleCount: Number(moduleCount), count }))
    .sort((a, b) => a.moduleCount - b.moduleCount);

  // 2. Module adoption metrics (including V2 modules)
  const modulesToTrack = [
    'nursing', 'icu_nicu', 'ot', 'mod_operations', 'it_management',
    'marketing', 'store', 'reports', 'insurance', 'aarogyasri',
    'inspections', 'live_tracking',
  ];
  const moduleAdoption: Record<string, { count: number; percent: number }> = {};
  const totalHospCount = allHospitalsForStats.length || 1;
  for (const mod of modulesToTrack) {
    const count = allHospitalsForStats.filter((h) => h.enabledModules.includes(mod)).length;
    moduleAdoption[mod] = {
      count,
      percent: Math.round((count / totalHospCount) * 100),
    };
  }

  // 3. Access feature adoption distribution
  const accessFeaturesToTrack = ['web_portal', 'doctor_app', 'patient_app', 'live_tracking', 'api_access'];
  const accessFeatureAdoption: Record<string, { count: number; percent: number }> = {};
  for (const feat of accessFeaturesToTrack) {
    const count = allHospitalsForStats.filter((h) => {
      // The hospital's own features (per-hospital overrides first, then the plan)
      const pkg = resolveHospitalPackage(h.limits, h.plan);
      return pkg.accessFeatures.includes(feat);
    }).length;
    accessFeatureAdoption[feat] = {
      count,
      percent: Math.round((count / totalHospCount) * 100),
    };
  }

  // 4. Usage against limits and the onboarding checklist, computed as on the hospital's own tabs
  const insights = await Promise.all(allHospitalsForStats.map(async (h) => ({
    h, usage: await computeUsage(h), onboarding: await computeOnboarding(h),
  })));

  // Identify hospitals at or above a role user cap
  const hospitalsAtRoleCapList: Array<{ id: string; name: string; code: string; role: string; used: number; cap: number }> = [];
  for (const { h, usage } of insights) {
    const roleCaps = usage.utilisation.roleCaps ?? {};
    for (const [role, meter] of Object.entries(roleCaps)) {
      if (meter.used >= meter.limit && meter.limit > 0) {
        hospitalsAtRoleCapList.push({
          id: h.id,
          name: h.name,
          code: h.code,
          role,
          used: meter.used,
          cap: meter.limit,
        });
      }
    }
  }
  const hospitalsAtRoleCapCount = new Set(hospitalsAtRoleCapList.map((x) => x.id)).size;

  // Suggest upgrade: the cheapest active plan with every module the hospital uses and more room
  // than it has now for users and beds. The action is PATCH /hospitals/:id/plan with that plan.
  const activePlans = await prisma.plan.findMany({
    where: { status: 'active' }, orderBy: { priceMonthly: 'asc' },
    select: { id: true, name: true, code: true, priceMonthly: true, modules: true, maxUsers: true, maxBeds: true, unlimitedUsers: true },
  });
  const suggestPlan = (h: (typeof allHospitalsForStats)[number], usage: Awaited<ReturnType<typeof computeUsage>>) => {
    const users = usage.utilisation.users;
    const beds = usage.utilisation.beds;
    const p = activePlans.find((c) => c.id !== h.planId
      && h.enabledModules.every((m) => c.modules.includes(m))
      && (c.unlimitedUsers || c.maxUsers > users.limit || !users.nearLimit)
      && (c.maxBeds > beds.limit || !beds.nearLimit)
      && (c.unlimitedUsers || c.maxUsers >= users.limit) && c.maxBeds >= beds.limit);
    return p ? { id: p.id, name: p.name, code: p.code, priceMonthly: Number(p.priceMonthly) } : null;
  };

  // Near limits: users, beds, or any role cap at or above 90 percent
  const nearCapacity = insights
    .filter(({ usage }) => usage.nearLimit.length > 0 || usage.utilisation.users.nearLimit || usage.utilisation.beds.nearLimit)
    .map(({ h, usage }) => {
      const nearLimitRoles = Object.entries(usage.utilisation.roleCaps ?? {})
        .filter(([, m]) => m.nearLimit)
        .map(([role, m]) => ({ role, used: m.used, cap: m.limit, percent: m.percent }));

      return {
        id: h.id,
        name: h.name,
        code: h.code,
        usersCount: usage.totalUsers,
        maxUsers: usage.utilisation.users.limit,
        usersPercent: usage.utilisation.users.percent,
        bedsCount: usage.totalBeds,
        maxBeds: usage.utilisation.beds.limit,
        bedsPercent: usage.utilisation.beds.percent,
        nearLimitRoles,
        suggestUpgrade: true,
        suggestedPlan: suggestPlan(h, usage),
      };
    });

  // Onboarding incomplete (top 10, oldest first)
  const onboardingIncomplete = insights
    .filter(({ onboarding }) => onboarding.overallStatus !== 'completed')
    .sort((a, b) => a.h.createdAt.getTime() - b.h.createdAt.getTime())
    .slice(0, 10)
    .map(({ h, onboarding }) => ({
      id: h.id, name: h.name, code: h.code, hospitalType: h.hospitalType, status: h.status,
      completedSteps: onboarding.completedCount, totalSteps: onboarding.totalCount, percentage: onboarding.percentage,
      pending: onboarding.items.filter((i) => !i.done).map((i) => i.key),
      createdAt: h.createdAt,
    }));

  return {
    warnings,
    cards: {
      ...(showPasswordRequests && { pendingPasswordRequests }),
      totalHospitals,
      active: activeCount,
      trial: trialCount,
      graceOrSuspended: graceOrSuspendedCount,
      expiringIn30Days: expiringCount,
      mrr: Number(mrr.toFixed(2)),
      collectedThisMonth: Number(collectedThisMonth._sum.total ?? 0),
      overdueAmount: Number(overdueAmount._sum.total ?? 0),
      openTickets,
      hospitalsAtRoleCap: hospitalsAtRoleCapCount,
    },
    charts: {
      hospitalsPerMonth,
      revenuePerMonth,
      hospitalsByPlan: hospitalsByPlanSeries,
      hospitalsByModuleCount,
      moduleAdoption,
      accessFeatureAdoption,
    },
    lists: {
      ...(showPasswordRequests && {
        passwordRequests: (passwordRequests ?? []).map((r) => ({
          id: r.id, requestedAt: r.createdAt,
          adminName: r.user.name, adminEmail: r.user.email, adminMobile: r.user.mobile,
          hospitalCode: r.hospital.code, hospitalName: r.hospital.name,
        })),
      }),
      renewalsDue: renewalsDue.map((h) => ({
        id: h.id, name: h.name,
        planName: h.plan.name,
        status: h.status,
        endDate: h.status === 'trial' ? h.trialEndsAt : (h.subscriptionEndsAt ?? h.trialEndsAt),
      })),
      overdueInvoices: overdueInvoices.map((i) => ({
        id: i.id, invoiceNo: i.invoiceNo,
        hospitalName: i.hospital.name,
        amount: Number(i.total),
        dueDate: i.dueDate,
        daysOverdue: i.dueDate ? daysBetween(i.dueDate, today) : 0,
      })),
      latestTickets: latestTickets.map((t) => ({
        id: t.id, ticketNo: t.ticketNo,
        hospitalName: t.hospital.name,
        priority: t.priority, status: t.status, subject: t.subject,
      })),
      onboardingIncomplete,
      nearCapacity,
      hospitalsAtRoleCap: hospitalsAtRoleCapList,
    },
  };
}
