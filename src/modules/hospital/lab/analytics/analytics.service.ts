import { prisma } from '../../../../db/prisma';

export interface AnalyticsFilter {
  from?: Date;
  to?: Date;
  section?: string;
}

export async function getTestsAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const orders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      createdAt: { gte: from, lte: to },
    },
    select: {
      id: true,
      labStatus: true,
      priority: true,
      encounter: { select: { encounterType: true } },
      createdAt: true,
    },
  });

  const totalOrders = orders.length;
  const byPriority: Record<string, number> = { routine: 0, urgent: 0, stat: 0 };
  const byEncounterType: Record<string, number> = { opd: 0, ipd: 0, emergency: 0, other: 0 };
  const byStatus: Record<string, number> = {};

  for (const o of orders) {
    byPriority[o.priority] = (byPriority[o.priority] || 0) + 1;

    const encType = o.encounter?.encounterType?.toLowerCase() || 'other';
    if (encType.includes('opd')) byEncounterType.opd = (byEncounterType.opd || 0) + 1;
    else if (encType.includes('ipd') || encType.includes('admission')) byEncounterType.ipd = (byEncounterType.ipd || 0) + 1;
    else if (encType.includes('emergency')) byEncounterType.emergency = (byEncounterType.emergency || 0) + 1;
    else byEncounterType.other = (byEncounterType.other || 0) + 1;

    const st = o.labStatus || 'none';
    byStatus[st] = (byStatus[st] || 0) + 1;
  }

  return {
    period: { from, to },
    totalOrders,
    byPriority,
    byEncounterType,
    byStatus,
  };
}

/**
 * Evaluates turnaround time (TAT) adherence across service orders.
 */
export function calculateTatAdherence(
  orders: Array<{ createdAt: Date; completedAt: Date; tatDueAt?: Date | null }>,
) {
  let onTime = 0;
  let breached = 0;
  const durations: number[] = [];

  for (const o of orders) {
    const diffMin = Math.max(0, Math.round((o.completedAt.getTime() - o.createdAt.getTime()) / 60000));
    durations.push(diffMin);
    if (o.tatDueAt) {
      if (o.completedAt <= o.tatDueAt) {
        onTime++;
      } else {
        breached++;
      }
    } else {
      onTime++;
    }
  }

  durations.sort((a, b) => a - b);
  const total = orders.length;
  const avg = total > 0 ? Math.round(durations.reduce((sum, v) => sum + v, 0) / total) : 0;
  const p90 = total > 0 ? durations[Math.floor(total * 0.9)] : 0;
  const adherence = total > 0 ? Math.round((onTime / total) * 100) : 100;

  return { total, onTime, breached, adherence, avg, p90 };
}

/**
 * Calculates specimen rejection rates and aggregates causes.
 */
export function calculateRejectionRate(
  specimens: Array<{ status: string; rejectReason?: string | null }>,
) {
  const total = specimens.length;
  const rejected = specimens.filter((s) => s.status === 'rejected');
  const byReason: Record<string, number> = {};

  for (const r of rejected) {
    const reason = r.rejectReason || 'unspecified';
    byReason[reason] = (byReason[reason] || 0) + 1;
  }

  const rate = total > 0 ? Number(((rejected.length / total) * 100).toFixed(1)) : 0;
  return { total, rejectedCount: rejected.length, rate, byReason };
}

export async function getTatAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const reports = await prisma.labReport.findMany({
    where: {
      hospitalId,
      createdAt: { gte: from, lte: to },
    },
    select: {
      id: true,
      createdAt: true,
      orderId: true,
    },
  });

  // Calculate TAT against service orders
  const completedOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      labStatus: 'released',
      createdAt: { gte: from, lte: to },
    },
    select: {
      id: true,
      priority: true,
      tatDueAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const tatResult = calculateTatAdherence(
    completedOrders.map((o) => ({
      createdAt: o.createdAt,
      completedAt: o.updatedAt,
      tatDueAt: o.tatDueAt,
    })),
  );

  return {
    period: { from, to },
    totalCompletedOrders: tatResult.total,
    onTimeCount: tatResult.onTime,
    breachedCount: tatResult.breached,
    adherenceRatePercent: tatResult.adherence,
    avgTatMinutes: tatResult.avg,
    p90TatMinutes: tatResult.p90,
  };
}

export async function getRejectionsAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const [totalSpecimens, rejectedSpecimens] = await Promise.all([
    prisma.specimen.count({
      where: { hospitalId, createdAt: { gte: from, lte: to } },
    }),
    prisma.specimen.findMany({
      where: { hospitalId, status: 'rejected', createdAt: { gte: from, lte: to } },
      select: { rejectReason: true, sampleType: true, section: true },
    }),
  ]);

  const { rejectedCount, rate, byReason } = calculateRejectionRate(
    rejectedSpecimens.map((s) => ({ status: 'rejected', rejectReason: s.rejectReason })),
  );

  const rejectionRate = totalSpecimens > 0 ? Number(((rejectedCount / totalSpecimens) * 100).toFixed(2)) : 0;

  return {
    period: { from, to },
    totalSpecimens,
    rejectedCount,
    rejectionRatePercent: rejectionRate,
    byReason,
  };
}

export async function getCriticalAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const criticalOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      orderType: 'lab',
      isCritical: true,
      createdAt: { gte: from, lte: to },
    },
    select: {
      id: true,
      orderNo: true,
      criticalAckBy: true,
      criticalAckAt: true,
      createdAt: true,
    },
  });

  let acknowledgedCount = 0;
  let unacknowledgedCount = 0;
  const ackLatenciesMinutes: number[] = [];

  for (const o of criticalOrders) {
    if (o.criticalAckBy) {
      acknowledgedCount++;
      if (o.criticalAckAt) {
        const ackTime = new Date(o.criticalAckAt).getTime();
        const diff = Math.max(0, Math.round((ackTime - o.createdAt.getTime()) / 60000));
        ackLatenciesMinutes.push(diff);
      }
    } else {
      unacknowledgedCount++;
    }
  }

  const avgLatency =
    ackLatenciesMinutes.length > 0
      ? Math.round(ackLatenciesMinutes.reduce((s, v) => s + v, 0) / ackLatenciesMinutes.length)
      : 0;

  return {
    period: { from, to },
    totalCriticalValues: criticalOrders.length,
    acknowledgedCount,
    unacknowledgedCount,
    readBackCompletedPercent:
      criticalOrders.length > 0 ? Math.round((acknowledgedCount / criticalOrders.length) * 100) : 100,
    avgAckLatencyMinutes: avgLatency,
  };
}

export async function getRerunsAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const results = await prisma.labResult.findMany({
    where: {
      hospitalId,
      enteredAt: { gte: from, lte: to },
    },
    select: {
      parameterCode: true,
      reruns: true,
    },
  });

  const byReason: Record<string, number> = {};
  const byTest: Record<string, number> = {};
  let totalReruns = 0;

  for (const r of results) {
    const rerunsList = Array.isArray(r.reruns) ? (r.reruns as any[]) : [];
    if (rerunsList.length > 0) {
      totalReruns += rerunsList.length;
      byTest[r.parameterCode] = (byTest[r.parameterCode] || 0) + rerunsList.length;
      for (const item of rerunsList) {
        const reason = item?.reason || item?.rerunReason || 'delta_check';
        byReason[reason] = (byReason[reason] || 0) + 1;
      }
    }
  }

  return {
    period: { from, to },
    totalReruns,
    byReason,
    byTest,
  };
}

export async function getQcAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const qcRuns = await prisma.qcRun.findMany({
    where: {
      hospitalId,
      runAt: { gte: from, lte: to },
    },
    select: {
      analyserCode: true,
      ruleResult: true,
      rulesBroken: true,
    },
  });

  let pass = 0;
  let warning = 0;
  let reject = 0;
  const byAnalyser: Record<string, { pass: number; warning: number; reject: number }> = {};

  for (const r of qcRuns) {
    if (r.ruleResult === 'pass') pass++;
    else if (r.ruleResult === 'warning') warning++;
    else if (r.ruleResult === 'reject') reject++;

    if (!byAnalyser[r.analyserCode]) {
      byAnalyser[r.analyserCode] = { pass: 0, warning: 0, reject: 0 };
    }
    if (r.ruleResult === 'pass') byAnalyser[r.analyserCode].pass++;
    else if (r.ruleResult === 'warning') byAnalyser[r.analyserCode].warning++;
    else if (r.ruleResult === 'reject') byAnalyser[r.analyserCode].reject++;
  }

  const total = qcRuns.length;
  const passRate = total > 0 ? Number(((pass / total) * 100).toFixed(1)) : 100;

  return {
    period: { from, to },
    totalRuns: total,
    passCount: pass,
    warningCount: warning,
    rejectCount: reject,
    passRatePercent: passRate,
    byAnalyser,
  };
}

export async function getBloodBankAnalytics(hospitalId: string, filter?: AnalyticsFilter) {
  const from = filter?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = filter?.to ?? new Date();

  const [donors, bleeds, components, issued, discarded] = await Promise.all([
    prisma.bloodDonor.count({
      where: { hospitalId, createdAt: { gte: from, lte: to } },
    }),
    prisma.bloodUnit.count({
      where: { hospitalId, component: 'whole_blood', collectedAt: { gte: from, lte: to } },
    }),
    prisma.bloodUnit.count({
      where: { hospitalId, parentUnitId: { not: null }, createdAt: { gte: from, lte: to } },
    }),
    prisma.bloodUnit.count({
      where: { hospitalId, status: 'issued', updatedAt: { gte: from, lte: to } },
    }),
    prisma.bloodUnit.findMany({
      where: { hospitalId, status: 'discarded', updatedAt: { gte: from, lte: to } },
      select: { discardReason: true, component: true },
    }),
  ]);

  const discardReasons: Record<string, number> = {};
  for (const d of discarded) {
    const r = d.discardReason || 'unspecified';
    discardReasons[r] = (discardReasons[r] || 0) + 1;
  }

  return {
    period: { from, to },
    donorsScreened: donors,
    donationsCollected: bleeds,
    componentsPrepared: components,
    unitsIssued: issued,
    totalDiscards: discarded.length,
    discardReasons,
  };
}
