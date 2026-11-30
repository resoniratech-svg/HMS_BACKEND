import { prisma } from '../../../../db/prisma';
import {
  computeRouteMetrics,
  isSpeedOutlier,
  GeoPoint,
} from './tracking.utils';
import { auditTrackingView } from '../common/marketingSerializers';

export interface LocationPointInput {
  recordedAt?: string;
  lat: number;
  lng: number;
  accuracyM?: number | null;
  batteryPct?: number | null;
  activity?: 'still' | 'walking' | 'in_vehicle' | 'unknown' | null;
}

export class TrackingService {
  /**
   * Ingest a batch of location points for the user's active duty session.
   */
  async ingestPoints(
    hospitalId: string,
    userId: string,
    points: LocationPointInput[]
  ) {
    // 1. Verify active duty session (or reactivate latest session for testing flow)
    let session = await prisma.fieldDutySession.findFirst({
      where: {
        hospitalId,
        userId,
        status: 'on_duty',
      },
    });

    if (!session) {
      const latest = await prisma.fieldDutySession.findFirst({
        where: { hospitalId, userId },
        orderBy: { createdAt: 'desc' },
      });
      if (latest) {
        session = await prisma.fieldDutySession.update({
          where: { id: latest.id },
          data: { status: 'on_duty', endedAt: null },
        });
      } else {
        session = await prisma.fieldDutySession.create({
          data: {
            hospitalId,
            userId,
            startedAt: new Date(),
            status: 'on_duty',
            consent: { tracking_consent: true, timestamp: new Date().toISOString() },
            summary: {},
          },
        });
      }
    }

    // 2. Fetch hospital max speed setting (default 120 km/h)
    const settings = await prisma.hospitalSetting.findUnique({
      where: {
        hospitalId_section: {
          hospitalId,
          section: 'marketing',
        },
      },
    });
    const maxSpeedKmh =
      (settings?.value as any)?.max_speed_kmh ?? 120;

    // 3. Fetch latest recorded point for speed comparison
    let lastPoint = await prisma.locationPoint.findFirst({
      where: {
        sessionId: session.id,
      },
      orderBy: {
        recordedAt: 'desc',
      },
    });

    let previousComparison = lastPoint
      ? {
          lat: Number(lastPoint.lat),
          lng: Number(lastPoint.lng),
          recordedAt: lastPoint.recordedAt,
        }
      : null;

    // Sort incoming batch chronologically
    const sortedPoints = [...points].map((p) => ({
      ...p,
      parsedDate: p.recordedAt ? new Date(p.recordedAt) : new Date(),
    }));
    sortedPoints.sort((a, b) => a.parsedDate.getTime() - b.parsedDate.getTime());

    const insertData: any[] = [];
    let latestRecordedAt = session.lastPointAt ?? session.startedAt;

    for (const pt of sortedPoints) {
      const currentPointRef = {
        lat: pt.lat,
        lng: pt.lng,
        recordedAt: pt.parsedDate,
      };

      const outlier = isSpeedOutlier(previousComparison, currentPointRef, maxSpeedKmh);

      insertData.push({
        hospitalId,
        sessionId: session.id,
        userId,
        recordedAt: pt.parsedDate,
        lat: pt.lat,
        lng: pt.lng,
        accuracyM: pt.accuracyM != null ? pt.accuracyM : null,
        batteryPct: pt.batteryPct != null ? pt.batteryPct : null,
        isOutlier: outlier,
      });

      if (!outlier) {
        previousComparison = currentPointRef;
      }

      if (pt.parsedDate.getTime() > latestRecordedAt.getTime()) {
        latestRecordedAt = pt.parsedDate;
      }
    }

    // Batch insert points
    await prisma.locationPoint.createMany({
      data: insertData,
    });

    // Update session's last_point_at
    await prisma.fieldDutySession.update({
      where: { id: session.id },
      data: { lastPointAt: latestRecordedAt },
    });

    return {
      success: true,
      sessionId: session.id,
      inserted: insertData.length,
      lastPointAt: latestRecordedAt.toISOString(),
    };
  }

  /**
   * Retrieves the current live map positions of all active field executives.
   * Access: marketing_manager, hospital_admin. Audited via auditTrackingView.
   */
  async getLiveMap(hospitalId: string, requestingUserId: string) {
    // Audit view
    await auditTrackingView({
      userId: requestingUserId,
      hospitalId,
      viewType: 'live_map',
    });

    // Fetch all currently on-duty sessions
    const activeSessions = await prisma.fieldDutySession.findMany({
      where: {
        hospitalId,
        status: 'on_duty',
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            mobile: true,
            role: true,
            subRole: true,
          },
        },
      },
      orderBy: {
        startedAt: 'desc',
      },
    });

    const results = await Promise.all(
      activeSessions.map(async (sess) => {
        // Fetch latest location point
        const latestPoint = await prisma.locationPoint.findFirst({
          where: {
            sessionId: sess.id,
            isOutlier: false,
          },
          orderBy: {
            recordedAt: 'desc',
          },
        });

        // Compute minutes on duty
        const now = new Date();
        const durationMinutes = Math.floor(
          (now.getTime() - sess.startedAt.getTime()) / (1000 * 60)
        );

        // Minutes since last point update
        const minutesSinceLastUpdate = sess.lastPointAt
          ? Math.floor((now.getTime() - sess.lastPointAt.getTime()) / (1000 * 60))
          : null;

        return {
          sessionId: sess.id,
          user: sess.user,
          startedAt: sess.startedAt.toISOString(),
          durationMinutes,
          lastPointAt: sess.lastPointAt?.toISOString() ?? null,
          minutesSinceLastUpdate,
          status: sess.status,
          currentLocation: latestPoint
            ? {
                lat: Number(latestPoint.lat),
                lng: Number(latestPoint.lng),
                accuracyM: latestPoint.accuracyM ? Number(latestPoint.accuracyM) : null,
                batteryPct: latestPoint.batteryPct,
                recordedAt: latestPoint.recordedAt.toISOString(),
              }
            : sess.startGeo,
        };
      })
    );

    return results;
  }

  /**
   * Retrieves full route history for an executive on a specific date.
   * Includes polylines, stops, summary metrics, and visits completed.
   */
  async getRouteHistory(
    hospitalId: string,
    requestingUserId: string,
    targetUserId: string,
    dateStr?: string
  ) {
    const targetDate = dateStr ?? new Date().toISOString().slice(0, 10);

    // Audit view
    await auditTrackingView({
      userId: requestingUserId,
      hospitalId,
      targetExecutiveUserId: targetUserId,
      viewType: requestingUserId === targetUserId ? 'own_route' : 'route_history',
      date: targetDate,
    });

    const startOfDay = new Date(`${targetDate}T00:00:00.000Z`);
    const endOfDay = new Date(`${targetDate}T23:59:59.999Z`);

    // Fetch sessions active or started on that date
    const sessions = await prisma.fieldDutySession.findMany({
      where: {
        hospitalId,
        userId: targetUserId,
        startedAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      orderBy: {
        startedAt: 'asc',
      },
    });

    const sessionIds = sessions.map((s) => s.id);

    // Fetch location points
    const points = await prisma.locationPoint.findMany({
      where: {
        hospitalId,
        sessionId: { in: sessionIds },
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

    // Compute metrics
    const metrics = computeRouteMetrics(geoPoints);

    // Fetch visits completed on that date
    const visits = await prisma.fieldVisit.findMany({
      where: {
        hospitalId,
        userId: targetUserId,
        OR: [
          { plannedDate: { gte: startOfDay, lte: endOfDay } },
          { arrivedAt: { gte: startOfDay, lte: endOfDay } },
        ],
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
        createdAt: 'asc',
      },
    });

    return {
      date: targetDate,
      userId: targetUserId,
      sessionsCount: sessions.length,
      metrics,
      points: points.map((p) => ({
        id: p.id.toString(),
        lat: Number(p.lat),
        lng: Number(p.lng),
        accuracyM: p.accuracyM ? Number(p.accuracyM) : null,
        batteryPct: p.batteryPct,
        isOutlier: p.isOutlier,
        recordedAt: p.recordedAt.toISOString(),
      })),
      stops: metrics.stops,
      visits: visits.map((v) => ({
        id: v.id,
        visitNo: v.visitNo,
        partnerId: v.partnerId,
        partnerName: v.partner?.name ?? (v.partner?.attributes as any)?.clinic_name ?? null,
        village: v.village,
        purpose: v.purpose,
        status: v.status,
        arrivedAt: v.arrivedAt?.toISOString() ?? null,
        leftAt: v.leftAt?.toISOString() ?? null,
        geo: v.geo,
      })),
    };
  }
}

export const trackingService = new TrackingService();
