import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import { MarketingSubRole } from '../common/marketingAuthorize';

export interface PlanVisitInput {
  partnerId?: string | null;
  village?: string | null;
  plannedDate?: string;
  purpose: string;
  notes?: string | null;
  clientRef?: string | null;
}

export interface ArriveVisitInput {
  arrivedAt?: string;
  geo?: {
    lat: number;
    lng: number;
    accuracy_m?: number | null;
  } | null;
}

export interface CompleteVisitInput {
  leftAt?: string;
  geo?: {
    lat: number;
    lng: number;
    accuracy_m?: number | null;
  } | null;
  peopleMet?: string | null;
  notes?: string | null;
  outcome?: string | null;
  nextVisitDate?: string | null;
  photos?: string[];
}

export interface OfflineSyncVisitItem {
  clientRef: string;
  partnerId?: string | null;
  village?: string | null;
  plannedDate?: string | null;
  purpose: string;
  status?: string;
  arrivedAt?: string | null;
  leftAt?: string | null;
  geo?: any;
  peopleMet?: string | null;
  notes?: string | null;
  outcome?: string | null;
  nextVisitDate?: string | null;
  photos?: string[];
}

export class VisitsService {
  /**
   * Plan a new field visit.
   */
  async planVisit(hospitalId: string, userId: string, data: PlanVisitInput) {
    let village = data.village ?? null;

    if (data.partnerId) {
      const partner = await prisma.party.findFirst({
        where: {
          id: data.partnerId,
          hospitalId,
          partyType: { in: ['referral_partner', 'corporate'] },
        },
      });

      if (!partner) {
        const err = new Error('Partner not found');
        (err as any).statusCode = 404;
        (err as any).code = 'PARTNER_NOT_FOUND';
        throw err;
      }

      if (!village && partner.attributes) {
        village = (partner.attributes as any).village ?? null;
      }
    }

    // Check active duty session
    const activeSession = await prisma.fieldDutySession.findFirst({
      where: {
        hospitalId,
        userId,
        status: 'on_duty',
      },
    });

    const visitNo = await getNextSequenceNumber(hospitalId, 'field_visit');
    const plannedDate = data.plannedDate ? new Date(data.plannedDate) : new Date();

    const visit = await prisma.fieldVisit.create({
      data: {
        hospitalId,
        userId,
        visitNo,
        sessionId: activeSession?.id ?? null,
        partnerId: data.partnerId ?? null,
        village,
        plannedDate,
        planned: true,
        purpose: data.purpose,
        notes: data.notes ?? null,
        clientRef: data.clientRef ?? null,
        status: 'planned',
        photos: [],
      },
      include: {
        partner: {
          select: {
            id: true,
            name: true,
            partyType: true,
            attributes: true,
          },
        },
      },
    });

    return visit;
  }

  /**
   * Check in / arrive at visit location.
   */
  async arriveVisit(
    hospitalId: string,
    userId: string,
    subRole: MarketingSubRole | 'hospital_admin',
    visitId: string,
    data: ArriveVisitInput
  ) {
    const visit = await prisma.fieldVisit.findFirst({
      where: {
        id: visitId,
        hospitalId,
      },
    });

    if (!visit) {
      const err = new Error('Field visit not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (subRole === 'pro' && visit.userId !== userId) {
      const err = new Error('You can only check into your own visits');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }

    const arrivedAt = data.arrivedAt ? new Date(data.arrivedAt) : new Date();
    const existingGeo = (visit.geo as any) || {};
    const updatedGeo = {
      ...existingGeo,
      arrival: data.geo ?? null,
    };

    // If no sessionId is linked, check if user currently has an active session
    let sessionId = visit.sessionId;
    if (!sessionId) {
      const activeSession = await prisma.fieldDutySession.findFirst({
        where: { hospitalId, userId, status: 'on_duty' },
      });
      if (activeSession) {
        sessionId = activeSession.id;
      }
    }

    const updated = await prisma.fieldVisit.update({
      where: { id: visit.id },
      data: {
        status: 'in_progress',
        arrivedAt,
        geo: updatedGeo,
        sessionId,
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
    });

    return updated;
  }

  /**
   * Check out / complete field visit.
   * Updates partner last_visit_at attribute.
   */
  async completeVisit(
    hospitalId: string,
    userId: string,
    subRole: MarketingSubRole | 'hospital_admin',
    visitId: string,
    data: CompleteVisitInput
  ) {
    const visit = await prisma.fieldVisit.findFirst({
      where: {
        id: visitId,
        hospitalId,
      },
    });

    if (!visit) {
      const err = new Error('Field visit not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (subRole === 'pro' && visit.userId !== userId) {
      const err = new Error('You can only complete your own visits');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }

    const leftAt = data.leftAt ? new Date(data.leftAt) : new Date();
    const existingGeo = (visit.geo as any) || {};
    const updatedGeo = {
      ...existingGeo,
      departure: data.geo ?? null,
    };

    const nextVisitDate = data.nextVisitDate ? new Date(data.nextVisitDate) : null;

    const updated = await prisma.fieldVisit.update({
      where: { id: visit.id },
      data: {
        status: 'done',
        leftAt,
        geo: updatedGeo,
        peopleMet: data.peopleMet ?? visit.peopleMet,
        notes: data.notes ?? visit.notes,
        outcome: data.outcome ?? visit.outcome,
        nextVisitDate,
        photos: (data.photos ?? visit.photos) as any,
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
    });

    // Update partner last_visit_at attribute if partnerId exists
    if (visit.partnerId) {
      const partner = await prisma.party.findUnique({
        where: { id: visit.partnerId },
      });
      if (partner) {
        const currentAttrs = (partner.attributes as any) || {};
        await prisma.party.update({
          where: { id: partner.id },
          data: {
            attributes: {
              ...currentAttrs,
              last_visit_at: leftAt.toISOString(),
            },
          },
        });
      }
    }

    return updated;
  }

  /**
   * Cancel a planned field visit.
   */
  async cancelVisit(
    hospitalId: string,
    userId: string,
    subRole: MarketingSubRole | 'hospital_admin',
    visitId: string,
    reason: string
  ) {
    const visit = await prisma.fieldVisit.findFirst({
      where: {
        id: visitId,
        hospitalId,
      },
    });

    if (!visit) {
      const err = new Error('Field visit not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (subRole === 'pro' && visit.userId !== userId) {
      const err = new Error('You can only cancel your own visits');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN';
      throw err;
    }

    const cancellationNote = visit.notes
      ? `${visit.notes}\nCancellation Reason: ${reason}`
      : `Cancellation Reason: ${reason}`;

    const updated = await prisma.fieldVisit.update({
      where: { id: visit.id },
      data: {
        status: 'cancelled',
        notes: cancellationNote,
      },
    });

    return updated;
  }

  /**
   * Offline synchronization endpoint with clientRef idempotency.
   */
  async syncVisits(hospitalId: string, userId: string, visits: OfflineSyncVisitItem[]) {
    let createdCount = 0;
    let updatedCount = 0;
    const results: any[] = [];

    // Find active duty session if any
    const activeSession = await prisma.fieldDutySession.findFirst({
      where: { hospitalId, userId, status: 'on_duty' },
    });

    for (const item of visits) {
      const existing = await prisma.fieldVisit.findUnique({
        where: {
          uq_field_visits_user_client_ref: {
            hospitalId,
            userId,
            clientRef: item.clientRef,
          },
        },
      });

      if (existing) {
        // Update existing visit
        const updated = await prisma.fieldVisit.update({
          where: { id: existing.id },
          data: {
            status: item.status ?? existing.status,
            arrivedAt: item.arrivedAt ? new Date(item.arrivedAt) : existing.arrivedAt,
            leftAt: item.leftAt ? new Date(item.leftAt) : existing.leftAt,
            geo: item.geo ?? existing.geo,
            peopleMet: item.peopleMet ?? existing.peopleMet,
            notes: item.notes ?? existing.notes,
            outcome: item.outcome ?? existing.outcome,
            nextVisitDate: item.nextVisitDate ? new Date(item.nextVisitDate) : existing.nextVisitDate,
            photos: (item.photos ?? existing.photos) as any,
          },
        });

        // Update partner last_visit_at if completed
        if (updated.status === 'done' && updated.partnerId) {
          const partner = await prisma.party.findUnique({ where: { id: updated.partnerId } });
          if (partner) {
            const currentAttrs = (partner.attributes as any) || {};
            await prisma.party.update({
              where: { id: partner.id },
              data: {
                attributes: {
                  ...currentAttrs,
                  last_visit_at: (updated.leftAt ?? new Date()).toISOString(),
                },
              },
            });
          }
        }

        updatedCount++;
        results.push(updated);
      } else {
        // Create new visit with clientRef
        const visitNo = await getNextSequenceNumber(hospitalId, 'field_visit');
        const plannedDate = item.plannedDate ? new Date(item.plannedDate) : new Date();

        const created = await prisma.fieldVisit.create({
          data: {
            hospitalId,
            userId,
            visitNo,
            sessionId: activeSession?.id ?? null,
            partnerId: item.partnerId ?? null,
            village: item.village ?? null,
            plannedDate,
            planned: true,
            purpose: item.purpose,
            status: item.status ?? 'done',
            arrivedAt: item.arrivedAt ? new Date(item.arrivedAt) : null,
            leftAt: item.leftAt ? new Date(item.leftAt) : null,
            geo: item.geo ?? null,
            peopleMet: item.peopleMet ?? null,
            notes: item.notes ?? null,
            outcome: item.outcome ?? null,
            nextVisitDate: item.nextVisitDate ? new Date(item.nextVisitDate) : null,
            photos: item.photos ?? [],
            clientRef: item.clientRef,
          },
        });

        // Update partner last_visit_at if completed
        if (created.status === 'done' && created.partnerId) {
          const partner = await prisma.party.findUnique({ where: { id: created.partnerId } });
          if (partner) {
            const currentAttrs = (partner.attributes as any) || {};
            await prisma.party.update({
              where: { id: partner.id },
              data: {
                attributes: {
                  ...currentAttrs,
                  last_visit_at: (created.leftAt ?? new Date()).toISOString(),
                },
              },
            });
          }
        }

        createdCount++;
        results.push(created);
      }
    }

    return {
      synced: visits.length,
      created: createdCount,
      updated: updatedCount,
      visits: results,
    };
  }

  /**
   * List visits with filters and role-based scoping.
   */
  async listVisits(
    hospitalId: string,
    requestingUserId: string,
    requestingSubRole: MarketingSubRole | 'hospital_admin',
    filters: {
      partnerId?: string;
      userId?: string;
      status?: string;
      plannedDate?: string;
      fromDate?: string;
      toDate?: string;
      limit?: number;
      offset?: number;
    }
  ) {
    const where: any = {
      hospitalId,
    };

    // PRO can only view their own visits
    if (requestingSubRole === 'pro') {
      where.userId = requestingUserId;
    } else if (filters.userId) {
      where.userId = filters.userId;
    }

    if (filters.partnerId) {
      where.partnerId = filters.partnerId;
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.plannedDate) {
      const d = new Date(filters.plannedDate);
      const start = new Date(`${filters.plannedDate}T00:00:00.000Z`);
      const end = new Date(`${filters.plannedDate}T23:59:59.999Z`);
      where.plannedDate = { gte: start, lte: end };
    } else if (filters.fromDate || filters.toDate) {
      where.plannedDate = {};
      if (filters.fromDate) {
        where.plannedDate.gte = new Date(`${filters.fromDate}T00:00:00.000Z`);
      }
      if (filters.toDate) {
        where.plannedDate.lte = new Date(`${filters.toDate}T23:59:59.999Z`);
      }
    }

    const [total, items] = await Promise.all([
      prisma.fieldVisit.count({ where }),
      prisma.fieldVisit.findMany({
        where,
        include: {
          partner: {
            select: {
              id: true,
              name: true,
              partyType: true,
              attributes: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: filters.limit ?? 50,
        skip: filters.offset ?? 0,
      }),
    ]);

    return {
      total,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
      items: items.map((v) => ({
        id: v.id,
        visitNo: v.visitNo,
        partnerId: v.partnerId,
        partnerName: v.partner?.name ?? (v.partner?.attributes as any)?.clinic_name ?? null,
        executive: v.user,
        village: v.village,
        purpose: v.purpose,
        plannedDate: v.plannedDate?.toISOString().slice(0, 10) ?? null,
        status: v.status,
        arrivedAt: v.arrivedAt?.toISOString() ?? null,
        leftAt: v.leftAt?.toISOString() ?? null,
        peopleMet: v.peopleMet,
        notes: v.notes,
        outcome: v.outcome,
        nextVisitDate: v.nextVisitDate?.toISOString().slice(0, 10) ?? null,
        photos: v.photos,
        geo: v.geo,
        clientRef: v.clientRef,
      })),
    };
  }

  /**
   * Append photos to visit.
   */
  async addPhotos(hospitalId: string, userId: string, visitId: string, photoUrls: string[]) {
    const visit = await prisma.fieldVisit.findFirst({
      where: { id: visitId, hospitalId },
    });

    if (!visit) {
      const err = new Error('Visit not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const existingPhotos = Array.isArray(visit.photos) ? (visit.photos as string[]) : [];
    const mergedPhotos = [...existingPhotos, ...photoUrls];

    const updated = await prisma.fieldVisit.update({
      where: { id: visit.id },
      data: {
        photos: mergedPhotos,
      },
    });

    return updated;
  }
}

export const visitsService = new VisitsService();
