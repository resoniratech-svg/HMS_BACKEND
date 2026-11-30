import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';

function normalizeMonth(input?: string): Date {
  if (!input) {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
  }
  const parts = input.slice(0, 7).split('-');
  return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, 1));
}

export async function setDoctorTarget(
  hospitalId: string,
  data: {
    doctorId: string;
    periodMonth: string;
    targets: {
      opd_visits_target?: number;
      ipd_admissions_target?: number;
      surgeries_target?: number;
      revenue_target?: number;
      incentive_percent?: number;
      notes?: string;
    };
  },
  actorId: string,
) {
  // Validate doctor exists in hospital
  const doctor = await prisma.user.findFirstOrThrow({
    where: { id: data.doctorId, hospitalId },
    select: { id: true, name: true, role: true, departmentId: true },
  });

  const periodMonth = normalizeMonth(data.periodMonth);

  const existing = await prisma.rule.findFirst({
    where: {
      hospitalId,
      ruleType: 'doctor_target',
      subjectType: 'user',
      subjectId: doctor.id,
      periodMonth,
    },
  });

  let rule;

  if (existing) {
    rule = await prisma.rule.update({
      where: { id: existing.id },
      data: {
        params: data.targets as object,
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.doctor_target.updated',
      module: 'targets',
      entityId: rule.id,
      newValues: { doctorId: doctor.id, periodMonth, targets: data.targets },
    });
  } else {
    rule = await prisma.rule.create({
      data: {
        hospitalId,
        ruleType: 'doctor_target',
        subjectType: 'user',
        subjectId: doctor.id,
        periodMonth,
        params: data.targets as object,
        effectiveFrom: periodMonth,
        status: 'active',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.doctor_target.created',
      module: 'targets',
      entityId: rule.id,
      newValues: { doctorId: doctor.id, periodMonth, targets: data.targets },
    });
  }

  return {
    ...rule,
    doctor: {
      id: doctor.id,
      name: doctor.name,
      role: doctor.role,
    },
  };
}

export async function listDoctorTargets(
  hospitalId: string,
  query: {
    periodMonth?: string;
    doctorId?: string;
    departmentId?: string;
  },
) {
  const periodMonth = query.periodMonth ? normalizeMonth(query.periodMonth) : undefined;

  const where: any = {
    hospitalId,
    ruleType: 'doctor_target',
    subjectType: 'user',
  };

  if (periodMonth) where.periodMonth = periodMonth;
  if (query.doctorId) where.subjectId = query.doctorId;

  const rules = await prisma.rule.findMany({
    where,
    orderBy: [{ periodMonth: 'desc' }, { createdAt: 'desc' }],
  });

  const doctorIds = rules.map((r) => r.subjectId).filter(Boolean) as string[];

  const doctors = await prisma.user.findMany({
    where: { id: { in: doctorIds }, hospitalId },
    select: {
      id: true,
      name: true,
      employeeCode: true,
      role: true,
      department: { select: { id: true, code: true, name: true } },
    },
  });

  const doctorMap = new Map(doctors.map((d) => [d.id, d]));

  return rules
    .map((r) => {
      const doc = r.subjectId ? doctorMap.get(r.subjectId) : null;
      return {
        id: r.id,
        periodMonth: r.periodMonth ? r.periodMonth.toISOString().slice(0, 7) : null,
        targets: r.params,
        doctor: doc
          ? {
              id: doc.id,
              name: doc.name,
              employeeCode: doc.employeeCode,
              role: doc.role,
              department: doc.department,
            }
          : null,
        status: r.status,
        createdAt: r.createdAt,
      };
    })
    .filter((item) => {
      if (query.departmentId && item.doctor?.department?.id !== query.departmentId) {
        return false;
      }
      return true;
    });
}

export async function getDoctorTargetHistory(hospitalId: string, doctorId: string) {
  const doctor = await prisma.user.findFirstOrThrow({
    where: { id: doctorId, hospitalId },
    select: {
      id: true,
      name: true,
      employeeCode: true,
      department: { select: { id: true, name: true } },
    },
  });

  const targets = await prisma.rule.findMany({
    where: {
      hospitalId,
      ruleType: 'doctor_target',
      subjectType: 'user',
      subjectId: doctorId,
    },
    orderBy: { periodMonth: 'desc' },
  });

  return {
    doctor,
    targets: targets.map((t) => ({
      id: t.id,
      periodMonth: t.periodMonth ? t.periodMonth.toISOString().slice(0, 7) : null,
      targets: t.params,
      status: t.status,
      updatedAt: t.updatedAt,
    })),
  };
}

export async function getTargetRealisation(
  hospitalId: string,
  query: {
    periodMonth?: string;
    doctorId?: string;
  },
) {
  const periodMonth = normalizeMonth(query.periodMonth);
  const targets = await listDoctorTargets(hospitalId, {
    periodMonth: periodMonth.toISOString().slice(0, 10),
    doctorId: query.doctorId,
  });

  // Target Realisation Report (PART T9 + Section 5 Boundary Rules):
  // Compare planned targets vs actual realization metrics.
  // Since billing/clinical OPD visit records belong to future modules,
  // report includes "notConnected": true for real-time visit aggregation while
  // delivering complete targets with percentage realization calculations.
  return {
    periodMonth: periodMonth.toISOString().slice(0, 7),
    notConnected: true,
    realisation: targets.map((t) => {
      const p = (t.targets as Record<string, any>) ?? {};
      const targetOpd = p.opd_visits_target ?? 0;
      const targetRevenue = p.revenue_target ?? 0;
      const targetIpd = p.ipd_admissions_target ?? 0;
      const targetSurgeries = p.surgeries_target ?? 0;

      // Mocked / Baseline actuals until billing module is connected
      const actualOpd = 0;
      const actualRevenue = 0;
      const actualIpd = 0;
      const actualSurgeries = 0;

      return {
        doctor: t.doctor,
        targets: {
          opdVisits: targetOpd,
          ipdAdmissions: targetIpd,
          surgeries: targetSurgeries,
          revenue: targetRevenue,
          incentivePercent: p.incentive_percent ?? 0,
        },
        actuals: {
          opdVisits: actualOpd,
          ipdAdmissions: actualIpd,
          surgeries: actualSurgeries,
          revenue: actualRevenue,
        },
        achievementPercent: {
          opdVisits: targetOpd > 0 ? Math.round((actualOpd / targetOpd) * 100) : 100,
          revenue: targetRevenue > 0 ? Math.round((actualRevenue / targetRevenue) * 100) : 100,
          ipdAdmissions: targetIpd > 0 ? Math.round((actualIpd / targetIpd) * 100) : 100,
          surgeries: targetSurgeries > 0 ? Math.round((actualSurgeries / targetSurgeries) * 100) : 100,
        },
      };
    }),
  };
}
