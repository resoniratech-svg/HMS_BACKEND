import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  serializeReferralOutcome,
  getPatientInitials,
  maskPatientNo,
} from '../common/marketingSerializers';
import {
  ListReferralsQuery,
  ReferralFunnelQuery,
  UnmatchedReferralsQuery,
  LinkReferralRequestInput,
} from './referrals.schemas';

export class ReferralsService {
  /**
   * Lists referred encounters, shielded through the clinical privacy whitelist serializer.
   */
  static async listReferrals(hospitalId: string, query: ListReferralsQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    // Load settings for procedure name and bill total visibility (default false)
    const setting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'marketing' } },
    });
    const settingsData = (setting?.value as Record<string, any>) || {};
    const showProcedureName = Boolean(settingsData.show_procedure_name);
    const showBillTotal = Boolean(settingsData.show_bill_total);

    // Build encounter filter
    const where: any = {
      hospitalId,
      referral: {
        path: ['type'],
        not: 'self',
      },
    };

    if (query.visitType) {
      where.encounterType = query.visitType;
    }

    if (query.startDate || query.endDate) {
      where.arrivedAt = {};
      if (query.startDate) where.arrivedAt.gte = new Date(query.startDate);
      if (query.endDate) where.arrivedAt.lte = new Date(query.endDate);
    }

    // Query encounters with only necessary relation fields for serialization
    const encounters = await prisma.encounter.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
          },
        },
        department: {
          select: {
            id: true,
            name: true,
          },
        },
        surgeries: {
          select: {
            id: true,
            status: true,
            procedureName: true,
          },
        },
        bills: {
          select: {
            id: true,
            status: true,
            totals: true,
          },
        },
      },
      orderBy: { arrivedAt: 'desc' },
    });

    // In-memory filter on referral JSON structure
    let filtered = encounters;

    if (query.referralType && query.referralType !== 'all') {
      filtered = filtered.filter((e) => (e.referral as any)?.type === query.referralType);
    }

    if (query.refId) {
      filtered = filtered.filter((e) => (e.referral as any)?.ref_id === query.refId);
    }

    if (query.partnerCode) {
      const qCode = query.partnerCode.toUpperCase();
      filtered = filtered.filter((e) =>
        String((e.referral as any)?.code || '').toUpperCase().includes(qCode)
      );
    }

    if (query.campId) {
      filtered = filtered.filter((e) => (e.referral as any)?.camp_id === query.campId);
    }

    if (query.leadId) {
      filtered = filtered.filter((e) => (e.referral as any)?.lead_id === query.leadId);
    }

    if (query.admitted !== undefined) {
      filtered = filtered.filter((e) => {
        const isAdm = e.encounterType === 'ipd' || Boolean(e.admittedAt) || Boolean(e.parentEncounterId);
        return isAdm === query.admitted;
      });
    }

    if (query.surgeryDone !== undefined) {
      filtered = filtered.filter((e) => {
        const hasSurg = e.surgeries.some((s) => s.status === 'completed' || s.status === 'done');
        return hasSurg === query.surgeryDone;
      });
    }

    const total = filtered.length;
    const paginated = filtered.slice(skip, skip + limit);

    // Apply strict privacy whitelist serializer
    const serialized = paginated.map((enc) =>
      serializeReferralOutcome(enc as any, {
        showProcedureName,
        showBillTotal,
      })
    );

    return {
      data: serialized,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Computes the referral conversion funnel metrics.
   */
  static async getReferralFunnel(hospitalId: string, query: ReferralFunnelQuery) {
    const where: any = {
      hospitalId,
      referral: {
        path: ['type'],
        not: 'self',
      },
    };

    if (query.partnerId) {
      where.referral = {
        path: ['ref_id'],
        equals: query.partnerId,
      };
    }

    const encounters = await prisma.encounter.findMany({
      where,
      select: {
        id: true,
        encounterType: true,
        admittedAt: true,
        parentEncounterId: true,
        referral: true,
        surgeries: {
          select: { status: true },
        },
      },
    });

    const totalReferred = encounters.length;
    let opdCount = 0;
    let admittedCount = 0;
    let surgeryCount = 0;

    const partnerAttributionMap: Record<string, { code: string; name: string; count: number }> = {};

    for (const enc of encounters) {
      if (enc.encounterType === 'opd') opdCount++;
      const isAdm = enc.encounterType === 'ipd' || Boolean(enc.admittedAt) || Boolean(enc.parentEncounterId);
      if (isAdm) admittedCount++;

      const hasSurgery = enc.surgeries.some((s) => s.status === 'completed' || s.status === 'done');
      if (hasSurgery) surgeryCount++;

      const ref = (enc.referral as Record<string, any>) || {};
      if (ref.type === 'partner' && ref.code) {
        if (!partnerAttributionMap[ref.code]) {
          partnerAttributionMap[ref.code] = {
            code: ref.code,
            name: ref.name || 'Unknown Partner',
            count: 0,
          };
        }
        partnerAttributionMap[ref.code].count++;
      }
    }

    const topPartners = Object.values(partnerAttributionMap)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      funnel: {
        totalReferred,
        opdVisits: opdCount,
        admissions: admittedCount,
        surgeriesCompleted: surgeryCount,
        conversionRates: {
          opdToAdmissionPct: totalReferred > 0 ? Number(((admittedCount / totalReferred) * 100).toFixed(1)) : 0,
          admissionToSurgeryPct: admittedCount > 0 ? Number(((surgeryCount / admittedCount) * 100).toFixed(1)) : 0,
          overallSurgeryConversionPct: totalReferred > 0 ? Number(((surgeryCount / totalReferred) * 100).toFixed(1)) : 0,
        },
      },
      topPartners,
    };
  }

  /**
   * Lists encounters registered within match window without referral attribution.
   */
  static async getUnmatchedReferrals(hospitalId: string, query: UnmatchedReferralsQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const days = query.days ?? 30;
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const encounters = await prisma.encounter.findMany({
      where: {
        hospitalId,
        createdAt: { gte: cutoff },
        OR: [
          { referral: { equals: {} } },
          { referral: { path: ['type'], equals: 'self' } },
        ],
      },
      include: {
        patient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
          },
        },
        department: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    });

    const total = await prisma.encounter.count({
      where: {
        hospitalId,
        createdAt: { gte: cutoff },
        OR: [
          { referral: { equals: {} } },
          { referral: { path: ['type'], equals: 'self' } },
        ],
      },
    });

    const shielded = encounters.map((e) => ({
      encounterId: e.id,
      encounterNo: e.encounterNo,
      patientInitials: getPatientInitials(e.patient?.fullName),
      patientNoMasked: maskPatientNo(e.patient?.patientNo),
      visitDate: e.arrivedAt ?? e.scheduledAt ?? e.createdAt,
      visitType: e.encounterType,
      department: e.department?.name ?? null,
      status: e.status,
    }));

    return {
      data: shielded,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Dispatches a referral_correction task to Reception instead of marketing editing encounter directly.
   */
  static async createLinkRequest(
    hospitalId: string,
    encounterId: string,
    input: LinkReferralRequestInput,
    actorId?: string
  ) {
    const encounter = await prisma.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    const task = await prisma.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'referral_correction',
        title: `Referral Correction Request: Encounter ${encounter.encounterNo}`,
        encounterId: encounter.id,
        priority: 'normal',
        status: 'pending',
        assignedRoleCode: 'receptionist',
        details: {
          encounterId: encounter.id,
          encounterNo: encounter.encounterNo,
          proposedType: input.proposedType,
          proposedRefId: input.proposedRefId,
          proposedCode: input.proposedCode ?? null,
          proposedName: input.proposedName ?? null,
          requestedByUserId: actorId ?? null,
          reason: input.reason,
          requestedAt: new Date().toISOString(),
        },
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.referral.correction_requested',
      module: 'marketing',
      entityId: encounter.id,
      newValues: {
        taskId: task.id,
        taskNo: task.taskNo,
        proposedType: input.proposedType,
        proposedRefId: input.proposedRefId,
      },
    });

    return {
      success: true,
      taskId: task.id,
      taskNo: task.taskNo,
      message: 'Referral correction task dispatched to Reception',
    };
  }

  /**
   * Tracks internal employee referrals.
   */
  static async getEmployeeReferrals(hospitalId: string, query: { page?: number; limit?: number }) {
    return this.listReferrals(hospitalId, {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      referralType: 'employee',
    });
  }

  /**
   * Directly matches an encounter to a referral partner.
   */
  static async matchReferral(
    hospitalId: string,
    data: { patientId?: string; encounterId?: string; partnerId?: string; referralCode?: string },
    actorId?: string
  ) {
    const { encounterId, partnerId, referralCode } = data;

    let partner: any = null;
    if (partnerId) {
      partner = await prisma.party.findFirst({
        where: { id: partnerId, hospitalId, partyType: 'referral_partner' },
      });
    } else if (referralCode) {
      partner = await prisma.party.findFirst({
        where: {
          hospitalId,
          partyType: 'referral_partner',
          OR: [
            { code: referralCode },
            { attributes: { path: ['referral_code'], equals: referralCode } },
          ],
        },
      });
    }

    if (!partner) {
      const err: any = new Error('Referral partner not found');
      err.status = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }

    const partnerAttrs = (partner.attributes as any) || {};
    const refCode = partnerAttrs.referral_code || partner.code;

    let encounter: any = null;
    if (encounterId) {
      encounter = await prisma.encounter.findFirst({
        where: { id: encounterId, hospitalId },
      });
    }

    const now = new Date();

    if (encounter) {
      await prisma.encounter.update({
        where: { id: encounter.id },
        data: {
          referral: {
            type: 'partner',
            ref_id: partner.id,
            partner_id: partner.id,
            partner_name: partner.name,
            code: refCode,
            matched_at: now.toISOString(),
            matched_by: actorId ?? 'system',
          },
        },
      });
    }

    await prisma.party.update({
      where: { id: partner.id },
      data: {
        attributes: {
          ...partnerAttrs,
          last_referral_at: now.toISOString(),
        },
      },
    });

    return {
      success: true,
      message: 'Referral matched successfully',
      data: {
        encounterId: encounter?.id ?? encounterId,
        partnerId: partner.id,
        partnerName: partner.name,
        referralCode: refCode,
        matchedAt: now.toISOString(),
      },
    };
  }

  /**
   * Raises a referral correction task to Reception.
   */
  static async raiseCorrection(
    hospitalId: string,
    data: { encounterId: string; correctPartnerId: string; reason?: string },
    actorId?: string
  ) {
    const { encounterId, correctPartnerId, reason } = data;
    const partner = await prisma.party.findFirst({
      where: { id: correctPartnerId, hospitalId, partyType: 'referral_partner' },
    });

    return this.createLinkRequest(
      hospitalId,
      encounterId,
      {
        proposedType: 'partner',
        proposedRefId: correctPartnerId,
        proposedCode: (partner?.attributes as any)?.referral_code || partner?.code,
        proposedName: partner?.name,
        reason: reason || 'Referral correction requested by marketing',
      },
      actorId
    );
  }
}
