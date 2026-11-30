import { prisma } from '../../../../db/prisma';
import { Prisma } from '@prisma/client';

export interface DashboardKpis {
  activeExecutives: number;
  visitsToday: {
    total: number;
    completed: number;
    pending: number;
  };
  campsThisMonth: number;
  activeLeads: number;
  conversionsThisMonth: number;
  totalReferralsThisMonth: number;
  feedbackSatisfactionAvg: number;
  recentActivity: Array<{
    type: 'visit' | 'lead' | 'camp' | 'feedback';
    id: string;
    title: string;
    status: string;
    timestamp: Date;
  }>;
}

export interface DashboardUpdates {
  serverTime: string;
  sessions: any[];
  visits: any[];
  leads: any[];
  camps: any[];
}

export async function getDashboardKpis(
  hospitalId: string,
  userId?: string,
  userRole?: string
): Promise<DashboardKpis> {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

  const activeExecutives = await prisma.fieldDutySession.count({
    where: {
      hospitalId,
      status: 'on_duty',
      ...(userRole === 'pro' && userId ? { userId } : {}),
    },
  });

  const [visitsTotal, visitsCompleted] = await Promise.all([
    prisma.fieldVisit.count({
      where: {
        hospitalId,
        plannedDate: { gte: startOfDay, lte: endOfDay },
        ...(userRole === 'pro' && userId ? { userId } : {}),
      },
    }),
    prisma.fieldVisit.count({
      where: {
        hospitalId,
        plannedDate: { gte: startOfDay, lte: endOfDay },
        status: 'done',
        ...(userRole === 'pro' && userId ? { userId } : {}),
      },
    }),
  ]);

  const campsThisMonth = await prisma.healthCamp.count({
    where: {
      hospitalId,
      campDate: { gte: startOfMonth },
    },
  });

  const activeLeads = await prisma.lead.count({
    where: {
      hospitalId,
      status: { in: ['new', 'contacted', 'interested', 'appointment_requested', 'appointment_booked'] },
      ...(userRole === 'pro' && userId ? { assignedTo: userId } : {}),
    },
  });

  const conversionsThisMonth = await prisma.lead.count({
    where: {
      hospitalId,
      status: 'visited',
      updatedAt: { gte: startOfMonth },
      ...(userRole === 'pro' && userId ? { assignedTo: userId } : {}),
    },
  });

  const totalReferralsThisMonth = await prisma.encounter.count({
    where: {
      hospitalId,
      createdAt: { gte: startOfMonth },
      NOT: {
        referral: { equals: Prisma.DbNull },
      },
    },
  });

  const feedbacks = await prisma.feedback.findMany({
    where: {
      hospitalId,
      status: 'submitted',
      submittedAt: { gte: startOfMonth },
    },
    select: { ratings: true },
  });

  let totalRating = 0;
  let ratedCount = 0;
  for (const f of feedbacks) {
    const r = (f.ratings as Record<string, any>) || {};
    const val = Number(r.overall ?? r.score ?? r.rating);
    if (!isNaN(val) && val > 0) {
      totalRating += val;
      ratedCount++;
    }
  }
  const feedbackSatisfactionAvg = ratedCount > 0 ? Math.round((totalRating / ratedCount) * 10) / 10 : 0;

  // Recent activity: latest 5 visits, 5 leads
  const [recentVisits, recentLeads] = await Promise.all([
    prisma.fieldVisit.findMany({
      where: {
        hospitalId,
        ...(userRole === 'pro' && userId ? { userId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      select: { id: true, visitNo: true, status: true, updatedAt: true },
    }),
    prisma.lead.findMany({
      where: {
        hospitalId,
        ...(userRole === 'pro' && userId ? { assignedTo: userId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      select: { id: true, leadNo: true, status: true, updatedAt: true },
    }),
  ]);

  const recentActivity = [
    ...recentVisits.map((v) => ({
      type: 'visit' as const,
      id: v.id,
      title: `Visit ${v.visitNo}`,
      status: v.status,
      timestamp: v.updatedAt,
    })),
    ...recentLeads.map((l) => ({
      type: 'lead' as const,
      id: l.id,
      title: `Lead ${l.leadNo}`,
      status: l.status,
      timestamp: l.updatedAt,
    })),
  ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()).slice(0, 10);

  return {
    activeExecutives,
    visitsToday: {
      total: visitsTotal,
      completed: visitsCompleted,
      pending: Math.max(0, visitsTotal - visitsCompleted),
    },
    campsThisMonth,
    activeLeads,
    conversionsThisMonth,
    totalReferralsThisMonth,
    feedbackSatisfactionAvg,
    recentActivity,
  };
}

export async function getDashboardUpdates(
  hospitalId: string,
  sinceIso: string,
  userId?: string,
  userRole?: string
): Promise<DashboardUpdates> {
  const since = new Date(sinceIso);
  if (isNaN(since.getTime())) {
    throw new Error('Invalid ISO date string for since parameter');
  }

  const [sessions, visits, leads, camps] = await Promise.all([
    prisma.fieldDutySession.findMany({
      where: {
        hospitalId,
        createdAt: { gt: since },
        ...(userRole === 'pro' && userId ? { userId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.fieldVisit.findMany({
      where: {
        hospitalId,
        updatedAt: { gt: since },
        ...(userRole === 'pro' && userId ? { userId } : {}),
      },
      orderBy: { updatedAt: 'asc' },
    }),
    prisma.lead.findMany({
      where: {
        hospitalId,
        updatedAt: { gt: since },
        ...(userRole === 'pro' && userId ? { assignedTo: userId } : {}),
      },
      orderBy: { updatedAt: 'asc' },
    }),
    prisma.healthCamp.findMany({
      where: {
        hospitalId,
        updatedAt: { gt: since },
      },
      orderBy: { updatedAt: 'asc' },
    }),
  ]);

  return {
    serverTime: new Date().toISOString(),
    sessions,
    visits,
    leads,
    camps,
  };
}
