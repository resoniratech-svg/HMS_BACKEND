import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';

export class CorporateService {
  /**
   * Create a new corporate prospect in the pipeline.
   */
  async createCorporate(hospitalId: string, creatorUserId: string, data: any) {
    const code = `CORP-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date();

    const initialNotes: any[] = [];
    if (data.notes) {
      initialNotes.push({
        date: now.toISOString(),
        userId: creatorUserId,
        text: data.notes,
      });
    }

    const pipeline = {
      stage: 'lead',
      contact_person: data.contactPerson,
      employees_count: data.employeesCount ?? null,
      interest: data.interest ?? [],
      owner_user_id: data.ownerUserId ?? creatorUserId,
      notes: initialNotes,
      documents: [],
      next_action_at: null,
      renewal_date: null,
    };

    const party = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'corporate',
        code,
        name: data.name,
        status: 'prospect',
        attributes: {
          pipeline,
          mobile: data.mobile ?? null,
          email: data.email ?? null,
          address: data.address ?? null,
        },
      },
    });

    return party;
  }

  /**
   * Update corporate details or pipeline attributes.
   */
  async updateCorporate(hospitalId: string, id: string, data: any) {
    const party = await prisma.party.findFirst({
      where: { id, hospitalId, partyType: 'corporate' },
    });

    if (!party) {
      const err = new Error('Corporate account not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const currentAttrs = (party.attributes as any) || {};
    const pipeline = currentAttrs.pipeline || {};

    if (data.contactPerson) pipeline.contact_person = data.contactPerson;
    if (data.employeesCount !== undefined) pipeline.employees_count = data.employeesCount;
    if (data.interest) pipeline.interest = data.interest;
    if (data.ownerUserId) pipeline.owner_user_id = data.ownerUserId;
    if (data.stage) pipeline.stage = data.stage;
    if (data.renewalDate !== undefined) pipeline.renewal_date = data.renewalDate;

    const updatedAttrs = {
      ...currentAttrs,
      pipeline,
      mobile: data.mobile !== undefined ? data.mobile : currentAttrs.mobile,
      email: data.email !== undefined ? data.email : currentAttrs.email,
      address: data.address !== undefined ? data.address : currentAttrs.address,
    };

    const updated = await prisma.party.update({
      where: { id: party.id },
      data: {
        name: data.name ?? party.name,
        attributes: updatedAttrs,
      },
    });

    return updated;
  }

  /**
   * Record a meeting or pitch interaction with corporate stakeholders.
   */
  async recordMeeting(hospitalId: string, actorId: string, id: string, data: any) {
    const party = await prisma.party.findFirst({
      where: { id, hospitalId, partyType: 'corporate' },
    });

    if (!party) {
      const err = new Error('Corporate account not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const now = new Date();
    const currentAttrs = (party.attributes as any) || {};
    const pipeline = currentAttrs.pipeline || {};
    const existingNotes = Array.isArray(pipeline.notes) ? pipeline.notes : [];

    const meetingEntry = {
      date: data.meetingDate ?? now.toISOString(),
      userId: actorId,
      attendees: data.attendees ?? null,
      text: data.discussionNotes,
      next_action: data.nextAction ?? null,
      next_action_at: data.nextActionAt ?? null,
      stage: data.newStage ?? pipeline.stage,
    };

    pipeline.notes = [...existingNotes, meetingEntry];
    if (data.newStage) pipeline.stage = data.newStage;
    if (data.nextActionAt) pipeline.next_action_at = data.nextActionAt;

    const updated = await prisma.party.update({
      where: { id: party.id },
      data: {
        attributes: {
          ...currentAttrs,
          pipeline,
        },
      },
    });

    return updated;
  }

  /**
   * Agreement signed: transitions corporate to 'active' status and 'agreement_signed' stage,
   * and creates a corporate_setup task for Hospital Admin.
   */
  async signAgreement(hospitalId: string, actorId: string, id: string, data: any) {
    const party = await prisma.party.findFirst({
      where: { id, hospitalId, partyType: 'corporate' },
    });

    if (!party) {
      const err = new Error('Corporate account not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const now = new Date();
    const currentAttrs = (party.attributes as any) || {};
    const pipeline = currentAttrs.pipeline || {};
    const existingNotes = Array.isArray(pipeline.notes) ? pipeline.notes : [];

    pipeline.stage = 'agreement_signed';
    pipeline.renewal_date = data.renewalDate;
    pipeline.agreement_date = data.agreementDate;
    if (data.agreementDocUrl) pipeline.agreement_doc_url = data.agreementDocUrl;
    if (data.effectiveFrom) pipeline.effective_from = data.effectiveFrom;

    pipeline.notes = [
      ...existingNotes,
      {
        date: now.toISOString(),
        userId: actorId,
        text: `Corporate tie-up agreement finalized. Validity: ${data.agreementDate} to ${data.renewalDate}. Credit period: ${data.creditPeriodDays} days. Notes: ${data.notes ?? 'None'}`,
        stage: 'agreement_signed',
      },
    ];

    // Transition party status from prospect to active
    const updatedParty = await prisma.party.update({
      where: { id: party.id },
      data: {
        status: 'active',
        attributes: {
          ...currentAttrs,
          pipeline,
        },
      },
    });

    // Create corporate_setup task for Hospital Admin queue
    const taskNo = await getNextSequenceNumber(hospitalId, 'task');
    const task = await prisma.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'corporate_setup',
        title: `Corporate Payer Setup: ${party.name}`,
        priority: 'high',
        status: 'pending',
        assignedRoleCode: 'hospital_admin',
        details: {
          partyId: party.id,
          partyName: party.name,
          agreementDate: data.agreementDate,
          renewalDate: data.renewalDate,
          creditPeriodDays: data.creditPeriodDays ?? 30,
          creditLimit: data.creditLimit ?? null,
          discountTiers: data.discountTiers ?? null,
          notes: data.notes ?? null,
          signedByUserId: actorId,
          requestedAt: now.toISOString(),
        },
      },
    });

    return {
      party: updatedParty,
      setupTask: task,
      message: `Agreement signed successfully. Admin setup task ${task.taskNo} dispatched.`,
    };
  }

  /**
   * Retrieves shielded utilization metrics for a corporate client.
   * Strictly NO clinical diagnoses, lab results, prescriptions, or clinical notes!
   */
  async getUtilization(hospitalId: string, id: string) {
    const party = await prisma.party.findFirst({
      where: { id, hospitalId, partyType: 'corporate' },
    });

    if (!party) {
      const err = new Error('Corporate account not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    // Find encounters referred by or billed to this corporate
    const encounters = await prisma.encounter.findMany({
      where: {
        hospitalId,
        OR: [
          {
            AND: [
              { referral: { path: ['type'], equals: 'corporate' } },
              { referral: { path: ['ref_id'], equals: party.id } },
            ],
          },
          {
            AND: [
              { referral: { path: ['type'], equals: 'corporate' } },
              { referral: { path: ['code'], equals: party.code } },
            ],
          },
        ],
      },
      include: {
        bills: {
          select: {
            id: true,
            status: true,
            totals: true,
          },
        },
        surgeries: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    const totalEncounters = encounters.length;
    const opdVisits = encounters.filter((e) => e.encounterType === 'opd').length;
    const ipdAdmissions = encounters.filter((e) => e.encounterType === 'ipd' || Boolean(e.admittedAt)).length;
    const surgeriesDone = encounters.filter((e) =>
      e.surgeries.some((s) => s.status === 'completed' || s.status === 'done')
    ).length;

    let totalBilled = 0;
    for (const e of encounters) {
      for (const b of e.bills) {
        if (b.status !== 'cancelled') {
          const net = b.totals ? (b.totals as any).net : (b as any).net;
          totalBilled += Number(net ?? 0);
        }
      }
    }

    const currentAttrs = (party.attributes as any) || {};
    const pipeline = currentAttrs.pipeline || {};

    return {
      corporateId: party.id,
      corporateName: party.name,
      corporateCode: party.code,
      status: party.status,
      stage: pipeline.stage,
      employeesCount: pipeline.employees_count ?? null,
      renewalDate: pipeline.renewal_date ?? null,
      metrics: {
        totalEncounters,
        opdVisits,
        ipdAdmissions,
        surgeriesDone,
        totalBilled: Math.round(totalBilled * 100) / 100,
      },
    };
  }

  /**
   * List corporate tie-up accounts with pipeline stage and status.
   */
  async listCorporates(hospitalId: string, filters: any) {
    const where: any = {
      hospitalId,
      partyType: 'corporate',
    };

    if (filters.status) where.status = filters.status;

    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { code: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const parties = await prisma.party.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 50,
      skip: filters.offset ?? 0,
    });

    const total = await prisma.party.count({ where });

    // Optional filter by pipeline stage in memory if requested
    let filtered = parties;
    if (filters.stage) {
      filtered = filtered.filter(
        (p) => ((p.attributes as any)?.pipeline?.stage) === filters.stage
      );
    }
    if (filters.ownerUserId) {
      filtered = filtered.filter(
        (p) => ((p.attributes as any)?.pipeline?.owner_user_id) === filters.ownerUserId
      );
    }

    return {
      total,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
      items: filtered.map((p) => {
        const attrs = (p.attributes as any) || {};
        const pipeline = attrs.pipeline || {};
        return {
          id: p.id,
          name: p.name,
          code: p.code,
          status: p.status,
          stage: pipeline.stage ?? 'lead',
          contactPerson: pipeline.contact_person ?? null,
          employeesCount: pipeline.employees_count ?? null,
          ownerUserId: pipeline.owner_user_id ?? null,
          nextActionAt: pipeline.next_action_at ?? null,
          renewalDate: pipeline.renewal_date ?? null,
          createdAt: p.createdAt.toISOString(),
        };
      }),
    };
  }

  /**
   * Get single corporate details.
   */
  async getCorporateById(hospitalId: string, id: string) {
    const party = await prisma.party.findFirst({
      where: { id, hospitalId, partyType: 'corporate' },
    });

    if (!party) {
      const err = new Error('Corporate account not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const attrs = (party.attributes as any) || {};
    return {
      id: party.id,
      name: party.name,
      code: party.code,
      status: party.status,
      attributes: attrs,
      createdAt: party.createdAt.toISOString(),
      updatedAt: party.updatedAt.toISOString(),
    };
  }
}

export const corporateService = new CorporateService();
