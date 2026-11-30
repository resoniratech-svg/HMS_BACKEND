import { prisma } from '../../../../db/prisma';
import {
  computeRouteMetrics,
  GeoPoint,
} from '../tracking/tracking.utils';
import { trackingService } from '../tracking/tracking.service';

export interface StartDutyInput {
  consent: {
    tracking_consent: boolean;
    battery_pct?: number | null;
  };
  startGeo?: {
    lat: number;
    lng: number;
    accuracy_m?: number | null;
    address?: string | null;
  } | null;
  batteryPct?: number | null;
  branchId?: string | null;
}

export interface EndDutyInput {
  endGeo?: {
    lat: number;
    lng: number;
    accuracy_m?: number | null;
    address?: string | null;
  } | null;
  batteryPct?: number | null;
  endMode?: 'manual' | 'auto' | 'admin';
}

export class MyDayService {
  /**
   * Starts a new field duty session for the executive.
   * Enforces single active session per user.
   */
  async startDuty(hospitalId: string, userId: string, data: StartDutyInput) {
    // 1. Check for existing active duty session
    const existing = await prisma.fieldDutySession.findFirst({
      where: {
        hospitalId,
        userId,
        status: 'on_duty',
      },
    });

    if (existing) {
      const err = new Error('You already have an active duty session in progress');
      (err as any).statusCode = 409;
      (err as any).code = 'DUTY_ALREADY_ACTIVE';
      throw err;
    }

    const now = new Date();

    const consentData = {
      tracking_consent: true,
      timestamp: now.toISOString(),
      battery_pct: data.batteryPct ?? data.consent.battery_pct ?? null,
    };

    // 2. Create new session
    const session = await prisma.fieldDutySession.create({
      data: {
        hospitalId,
        userId,
        branchId: data.branchId ?? null,
        consent: consentData,
        startedAt: now,
        startGeo: data.startGeo ? (data.startGeo as any) : undefined,
        status: 'on_duty',
        lastPointAt: now,
        summary: {},
      },
    });

    // 3. If startGeo provided, record as initial location point
    if (data.startGeo) {
      await prisma.locationPoint.create({
        data: {
          hospitalId,
          sessionId: session.id,
          userId,
          recordedAt: now,
          lat: data.startGeo.lat,
          lng: data.startGeo.lng,
          accuracyM: data.startGeo.accuracy_m ?? null,
          batteryPct: data.batteryPct ?? null,
          isOutlier: false,
        },
      });
    }

    return session;
  }

  /**
   * Retrieves current duty status for the calling executive.
   */
  async getCurrentStatus(hospitalId: string, userId: string) {
    const session = await prisma.fieldDutySession.findFirst({
      where: {
        hospitalId,
        userId,
        status: 'on_duty',
      },
      orderBy: {
        startedAt: 'desc',
      },
    });

    if (!session) {
      return {
        active: false,
        session: null,
      };
    }

    const now = new Date();
    const durationMinutes = Math.floor(
      (now.getTime() - session.startedAt.getTime()) / (1000 * 60)
    );

    // Fetch points to compute metrics so far
    const points = await prisma.locationPoint.findMany({
      where: {
        sessionId: session.id,
      },
      orderBy: {
        recordedAt: 'asc',
      },
    });

    const geoPoints: GeoPoint[] = points.map((p) => ({
      lat: Number(p.lat),
      lng: Number(p.lng),
      recordedAt: p.recordedAt,
      accuracyM: p.accuracyM ? Number(p.accuracyM) : null,
      isOutlier: p.isOutlier,
    }));

    const metrics = computeRouteMetrics(geoPoints);

    // Fetch today's visits
    const todayStr = now.toISOString().slice(0, 10);
    const startOfDay = new Date(`${todayStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${todayStr}T23:59:59.999Z`);

    const visits = await prisma.fieldVisit.findMany({
      where: {
        hospitalId,
        userId,
        plannedDate: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      select: {
        id: true,
        visitNo: true,
        partnerId: true,
        village: true,
        purpose: true,
        status: true,
        arrivedAt: true,
        leftAt: true,
      },
    });

    const plannedCount = visits.length;
    const completedCount = visits.filter((v) => v.status === 'done').length;
    const inProgressCount = visits.filter((v) => v.status === 'in_progress').length;
    const pendingCount = visits.filter((v) => v.status === 'planned').length;

    return {
      active: true,
      session: {
        id: session.id,
        startedAt: session.startedAt.toISOString(),
        durationMinutes,
        lastPointAt: session.lastPointAt?.toISOString() ?? null,
        startGeo: session.startGeo,
        status: session.status,
      },
      metrics: {
        totalDistanceKm: metrics.totalDistanceKm,
        stationaryStopsCount: metrics.stationaryStopsCount,
        stationaryMinutes: metrics.stationaryMinutes,
        pointsCount: points.length,
      },
      visits: {
        total: plannedCount,
        completed: completedCount,
        inProgress: inProgressCount,
        pending: pendingCount,
        list: visits,
      },
    };
  }

  /**
   * Ends an active field duty session.
   * Computes final distance, stationary stops, visit completion counts,
   * and saves them to summary JSON.
   */
  async endDuty(hospitalId: string, userId: string, data: EndDutyInput) {
    const session = await prisma.fieldDutySession.findFirst({
      where: {
        hospitalId,
        userId,
        status: 'on_duty',
      },
    });

    if (!session) {
      const err = new Error('No active duty session in progress to end');
      (err as any).statusCode = 404;
      (err as any).code = 'NO_ACTIVE_DUTY_SESSION';
      throw err;
    }

    const now = new Date();

    // If endGeo provided, record final location point
    if (data.endGeo) {
      await prisma.locationPoint.create({
        data: {
          hospitalId,
          sessionId: session.id,
          userId,
          recordedAt: now,
          lat: data.endGeo.lat,
          lng: data.endGeo.lng,
          accuracyM: data.endGeo.accuracy_m ?? null,
          batteryPct: data.batteryPct ?? null,
          isOutlier: false,
        },
      });
    }

    // Fetch all points for this session
    const points = await prisma.locationPoint.findMany({
      where: {
        sessionId: session.id,
      },
      orderBy: {
        recordedAt: 'asc',
      },
    });

    const geoPoints: GeoPoint[] = points.map((p) => ({
      lat: Number(p.lat),
      lng: Number(p.lng),
      recordedAt: p.recordedAt,
      accuracyM: p.accuracyM ? Number(p.accuracyM) : null,
      isOutlier: p.isOutlier,
    }));

    const metrics = computeRouteMetrics(geoPoints);

    // Compute visit counts for session or today
    const sessionDayStr = session.startedAt.toISOString().slice(0, 10);
    const startOfDay = new Date(`${sessionDayStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${sessionDayStr}T23:59:59.999Z`);

    const visits = await prisma.fieldVisit.findMany({
      where: {
        hospitalId,
        userId,
        OR: [
          { sessionId: session.id },
          { plannedDate: { gte: startOfDay, lte: endOfDay } },
        ],
      },
    });

    const visitsPlanned = visits.length;
    const visitsCompleted = visits.filter((v) => v.status === 'done').length;
    const visitsMissed = visits.filter((v) => v.status === 'missed' || v.status === 'planned').length;

    const durationMinutes = Math.floor(
      (now.getTime() - session.startedAt.getTime()) / (1000 * 60)
    );

    const summary = {
      distance_km: metrics.totalDistanceKm,
      stationary_stops_count: metrics.stationaryStopsCount,
      stationary_minutes: metrics.stationaryMinutes,
      visits_planned: visitsPlanned,
      visits_completed: visitsCompleted,
      visits_missed: visitsMissed,
      duration_minutes: durationMinutes,
      end_battery_pct: data.batteryPct ?? null,
      ended_at: now.toISOString(),
    };

    const updated = await prisma.fieldDutySession.update({
      where: { id: session.id },
      data: {
        status: 'ended',
        endedAt: now,
        endMode: data.endMode ?? 'manual',
        endGeo: data.endGeo ? (data.endGeo as any) : undefined,
        summary,
        lastPointAt: now,
      },
    });

    return updated;
  }

  /**
   * Retrieves summary for a specific duty session or the latest session.
   */
  async getSummary(hospitalId: string, userId: string, sessionId?: string) {
    const session = sessionId
      ? await prisma.fieldDutySession.findFirst({
          where: { id: sessionId, hospitalId, userId },
        })
      : await prisma.fieldDutySession.findFirst({
          where: { hospitalId, userId },
          orderBy: { startedAt: 'desc' },
        });

    if (!session) {
      const err = new Error('Duty session not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    // Fetch visits associated with this session
    const visits = await prisma.fieldVisit.findMany({
      where: {
        hospitalId,
        sessionId: session.id,
      },
      include: {
        partner: {
          select: {
            id: true,
            name: true,
            attributes: true,
          },
        },
      },
      orderBy: {
        arrivedAt: 'asc',
      },
    });

    return {
      session,
      visits: visits.map((v) => ({
        id: v.id,
        visitNo: v.visitNo,
        partnerName: v.partner?.name ?? (v.partner?.attributes as any)?.clinic_name ?? null,
        village: v.village,
        purpose: v.purpose,
        status: v.status,
        arrivedAt: v.arrivedAt?.toISOString() ?? null,
        leftAt: v.leftAt?.toISOString() ?? null,
        outcome: v.outcome,
      })),
    };
  }

  /**
   * Retrieves PRO's own route for a given date or today.
   */
  async getOwnRoute(hospitalId: string, userId: string, dateStr?: string) {
    return trackingService.getRouteHistory(hospitalId, userId, userId, dateStr);
  }
}

export const myDayService = new MyDayService();
