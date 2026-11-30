import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import { MarketingSubRole } from '../common/marketingAuthorize';

export class LeadsService {
  /**
   * Create a new lead across any of the 9 sources.
   */
  async createLead(hospitalId: string, creatorUserId: string, data: any) {
    const leadNo = await getNextSequenceNumber(hospitalId, 'lead');
    const now = new Date();

    const initialFollowups: any[] = [];
    if (data.notes) {
      initialFollowups.push({
        recordedAt: now.toISOString(),
        userId: creatorUserId,
        contactMode: 'phone',
        notes: data.notes,
        newStatus: 'new',
      });
    }

    const lead = await prisma.lead.create({
      data: {
        hospitalId,
        leadNo,
        name: data.name,
        mobile: data.mobile,
        villageCity: data.villageCity ?? null,
        interest: data.interest ?? null,
        source: data.source,
        sourceRef: data.sourceRef ?? null,
        consentMessages: data.consentMessages ?? false,
        assignedTo: data.assignedTo ?? creatorUserId,
        status: 'new',
        followups: initialFollowups,
        nextFollowupAt: data.nextFollowupAt ? new Date(data.nextFollowupAt) : null,
        createdBy: creatorUserId,
      },
      include: {
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return lead;
  }

  /**
   * Update lead info.
   */
  async updateLead(hospitalId: string, leadId: string, data: any) {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, hospitalId },
    });

    if (!lead) {
      const err = new Error('Lead not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const updateData: any = {};
    if (data.name) updateData.name = data.name;
    if (data.mobile) updateData.mobile = data.mobile;
    if (data.villageCity !== undefined) updateData.villageCity = data.villageCity;
    if (data.interest !== undefined) updateData.interest = data.interest;
    if (data.consentMessages !== undefined) updateData.consentMessages = data.consentMessages;
    if (data.assignedTo !== undefined) updateData.assignedTo = data.assignedTo;
    if (data.nextFollowupAt !== undefined) {
      updateData.nextFollowupAt = data.nextFollowupAt ? new Date(data.nextFollowupAt) : null;
    }

    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: updateData,
      include: {
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return updated;
  }

  /**
   * Record a followup touchpoint with notes and stage transition.
   */
  async recordFollowup(hospitalId: string, actorId: string, leadId: string, data: any) {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, hospitalId },
    });

    if (!lead) {
      const err = new Error('Lead not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const now = new Date();
    const existingFollowups = Array.isArray(lead.followups) ? (lead.followups as any[]) : [];

    const newStatus = data.newStatus ?? (lead.status === 'new' ? 'contacted' : lead.status);

    const followupEntry = {
      recordedAt: now.toISOString(),
      userId: actorId,
      contactMode: data.contactMode,
      notes: data.notes,
      newStatus,
      nextFollowupAt: data.nextFollowupAt ?? null,
    };

    const nextFollowupDate = data.nextFollowupAt
      ? new Date(data.nextFollowupAt)
      : lead.nextFollowupAt;

    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        status: newStatus,
        followups: [...existingFollowups, followupEntry],
        nextFollowupAt: nextFollowupDate,
      },
      include: {
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return updated;
  }

  /**
   * Request an appointment for this lead:
   * Transitions status to 'appointment_requested' and creates an 'appointment_request' task for Reception!
   */
  async requestAppointment(hospitalId: string, actorId: string, leadId: string, data: any) {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, hospitalId },
    });

    if (!lead) {
      const err = new Error('Lead not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    // Create appointment_request task for Receptionist queue
    const task = await prisma.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'appointment_request',
        title: `Appointment Request: Lead ${lead.leadNo} (${lead.name})`,
        priority: 'normal',
        status: 'pending',
        assignedRoleCode: 'receptionist',
        details: {
          leadId: lead.id,
          leadNo: lead.leadNo,
          name: lead.name,
          mobile: lead.mobile,
          interest: lead.interest ?? null,
          preferredDate: data.preferredDate ?? null,
          notes: data.notes ?? null,
          requestedByUserId: actorId,
          requestedAt: new Date().toISOString(),
        },
      },
    });

    const now = new Date();
    const existingFollowups = Array.isArray(lead.followups) ? (lead.followups as any[]) : [];
    const followupEntry = {
      recordedAt: now.toISOString(),
      userId: actorId,
      contactMode: 'phone',
      notes: `Appointment requested for ${data.preferredDate ?? 'earliest available slot'}. Reception task ${taskNo} generated. Notes: ${data.notes ?? 'None'}`,
      newStatus: 'appointment_requested',
    };

    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        status: 'appointment_requested',
        appointmentTaskId: task.id,
        followups: [...existingFollowups, followupEntry],
      },
      include: {
        appointmentTask: {
          select: {
            id: true,
            taskNo: true,
            status: true,
            assignedRoleCode: true,
          },
        },
      },
    });

    return {
      lead: updated,
      receptionTask: task,
    };
  }

  /**
   * Close a lead (not_interested, visited, or closed).
   */
  async closeLead(hospitalId: string, actorId: string, leadId: string, data: any) {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, hospitalId },
    });

    if (!lead) {
      const err = new Error('Lead not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const now = new Date();
    const existingFollowups = Array.isArray(lead.followups) ? (lead.followups as any[]) : [];
    const followupEntry = {
      recordedAt: now.toISOString(),
      userId: actorId,
      contactMode: 'phone',
      notes: `Lead closed with status '${data.status}'. Reason: ${data.reason}`,
      newStatus: data.status,
    };

    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        status: data.status,
        closeReason: data.reason,
        followups: [...existingFollowups, followupEntry],
      },
    });

    return updated;
  }

  /**
   * List leads with filters, search, and role scoping.
   */
  async listLeads(
    hospitalId: string,
    requestingUserId: string,
    requestingSubRole: MarketingSubRole | 'hospital_admin',
    filters: any
  ) {
    const where: any = { hospitalId };

    // PRO can see leads assigned to them or created by them
    if (requestingSubRole === 'pro') {
      where.OR = [
        { assignedTo: requestingUserId },
        { createdBy: requestingUserId },
      ];
    } else if (filters.assignedTo) {
      where.assignedTo = filters.assignedTo;
    }

    if (filters.status) {
      if (filters.status === 'open' || filters.status === 'active') {
        where.status = { notIn: ['not_interested', 'closed', 'visited'] };
      } else if (filters.status !== 'all') {
        where.status = filters.status;
      }
    }
    if (filters.source) where.source = filters.source;

    if (filters.fromDate || filters.toDate) {
      where.createdAt = {};
      if (filters.fromDate) where.createdAt.gte = new Date(`${filters.fromDate}T00:00:00.000Z`);
      if (filters.toDate) where.createdAt.lte = new Date(`${filters.toDate}T23:59:59.999Z`);
    }

    if (filters.search) {
      const searchCondition = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { mobile: { contains: filters.search } },
        { leadNo: { contains: filters.search, mode: 'insensitive' } },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchCondition }];
        delete where.OR;
      } else {
        where.OR = searchCondition;
      }
    }

    const page = filters.page ? Number(filters.page) : 1;
    const limit = filters.limit ? Number(filters.limit) : 50;
    const skip = filters.offset !== undefined ? Number(filters.offset) : (page - 1) * limit;

    const [total, items] = await Promise.all([
      prisma.lead.count({ where }),
      prisma.lead.findMany({
        where,
        include: {
          assignee: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          appointmentTask: {
            select: {
              id: true,
              taskNo: true,
              status: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip,
      }),
    ]);

    return {
      total,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
      items: items.map((l) => ({
        id: l.id,
        leadNo: l.leadNo,
        name: l.name,
        mobile: l.mobile,
        villageCity: l.villageCity,
        interest: l.interest,
        source: l.source,
        sourceRef: l.sourceRef,
        consentMessages: l.consentMessages,
        status: l.status,
        assignee: l.assignee,
        appointmentTask: l.appointmentTask,
        nextFollowupAt: l.nextFollowupAt?.toISOString() ?? null,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Get single lead details.
   */
  async getLeadById(hospitalId: string, leadId: string) {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, hospitalId },
      include: {
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        appointmentTask: {
          select: {
            id: true,
            taskNo: true,
            status: true,
            assignedRoleCode: true,
          },
        },
        matchedPatient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
          },
        },
        matchedEncounter: {
          select: {
            id: true,
            encounterNo: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    if (!lead) {
      const err = new Error('Lead not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    return lead;
  }

  /**
   * Aggregate funnel metrics across pipeline stages and sources.
   */
  async getFunnel(hospitalId: string) {
    const leads = await prisma.lead.findMany({
      where: { hospitalId },
      select: {
        id: true,
        status: true,
        source: true,
      },
    });

    const statusCounts: Record<string, number> = {
      new: 0,
      contacted: 0,
      interested: 0,
      appointment_requested: 0,
      appointment_booked: 0,
      visited: 0,
      not_interested: 0,
      closed: 0,
    };

    const sourceCounts: Record<string, { total: number; converted: number }> = {};

    for (const l of leads) {
      statusCounts[l.status] = (statusCounts[l.status] || 0) + 1;

      if (!sourceCounts[l.source]) {
        sourceCounts[l.source] = { total: 0, converted: 0 };
      }
      sourceCounts[l.source].total++;
      if (['appointment_booked', 'visited', 'closed'].includes(l.status)) {
        sourceCounts[l.source].converted++;
      }
    }

    const totalLeads = leads.length;
    const convertedLeads =
      statusCounts.appointment_booked + statusCounts.visited + statusCounts.closed;
    const overallConversionRate =
      totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 1000) / 10 : 0;

    return {
      totalLeads,
      convertedLeads,
      overallConversionRatePct: overallConversionRate,
      stages: statusCounts,
      bySource: Object.entries(sourceCounts).map(([source, stats]) => ({
        source,
        total: stats.total,
        converted: stats.converted,
        conversionRatePct:
          stats.total > 0 ? Math.round((stats.converted / stats.total) * 1000) / 10 : 0,
      })),
    };
  }
}

export const leadsService = new LeadsService();
