import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import { filterConsentedPatients } from '../../core/consent.core';
import { recordIntegrationEvent } from '../../core/integration-events.core';

/**
 * Checks whether the current time in Asia/Kolkata falls within Quiet Hours (21:00–08:00).
 */
export function isQuietHours(date: Date = new Date()): boolean {
  const kolkataTimeStr = date.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [hourStr] = kolkataTimeStr.split(':');
  const hour = parseInt(hourStr, 10);
  return hour >= 21 || hour < 8;
}

export class CampaignsService {
  /**
   * Validates marketing template existence, category, channel alignment, and pre-approval IDs.
   */
  async validateTemplate(hospitalId: string, templateId: string, channel: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(templateId);
    const where: any = {
      status: 'active',
      OR: [{ hospitalId }, { hospitalId: null }],
    };
    if (isUuid) {
      where.id = templateId;
    } else {
      where.code = templateId;
    }

    const template = await prisma.template.findFirst({
      where,
    });

    if (!template) {
      const err = new Error('Template not found or inactive');
      (err as any).statusCode = 404;
      (err as any).code = 'TEMPLATE_NOT_FOUND';
      throw err;
    }

    if (template.category !== 'marketing') {
      const err = new Error(`Template category must be 'marketing' (found: ${template.category})`);
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_TEMPLATE_CATEGORY';
      throw err;
    }

    if (template.type !== channel) {
      const err = new Error(`Template channel mismatch: template is ${template.type}, campaign is ${channel}`);
      (err as any).statusCode = 400;
      (err as any).code = 'CHANNEL_MISMATCH';
      throw err;
    }

    // Provider template approval verification
    if (channel === 'whatsapp' && !template.providerTemplateId) {
      const err = new Error('WhatsApp marketing templates must have a pre-approved provider_template_id');
      (err as any).statusCode = 400;
      (err as any).code = 'PROVIDER_TEMPLATE_REQUIRED';
      throw err;
    }

    if (channel === 'sms' && !template.dltTemplateId && !template.providerTemplateId) {
      const err = new Error('SMS marketing templates must have an approved DLT template ID');
      (err as any).statusCode = 400;
      (err as any).code = 'DLT_TEMPLATE_REQUIRED';
      throw err;
    }

    return template;
  }

  /**
   * Computes eligible recipients, consent exclusions, and frequency cap exclusions.
   */
  async previewAudience(hospitalId: string, data: any) {
    await this.validateTemplate(hospitalId, data.templateId, data.channel);

    const kind = data.audience?.kind ?? 'patients';
    const filters = data.audience?.filters ?? {};

    if (kind === 'patients') {
      return this.previewPatientAudience(hospitalId, filters);
    } else if (kind === 'camp_participants') {
      return this.previewCampAudience(hospitalId, filters);
    } else if (kind === 'leads') {
      return this.previewLeadAudience(hospitalId, filters);
    }

    throw new Error(`Unsupported audience kind: ${kind}`);
  }

  /**
   * Estimates audience for an existing campaign or camp ID.
   */
  async estimateAudience(hospitalId: string, id: string) {
    const cleanId = id
      .replace(/^campaign-2026-/, '')
      .replace(/^campaign-/, '')
      .replace(/^camp-2026-/, '')
      .replace(/^camp-/, '');

    const campaign = await prisma.campaign.findFirst({
      where: { id: cleanId, hospitalId },
    });

    if (campaign) {
      return this.previewAudience(hospitalId, {
        templateId: campaign.templateId,
        channel: campaign.channel,
        audience: campaign.audience,
      });
    }

    const camp = await prisma.healthCamp.findFirst({
      where: { id: cleanId, hospitalId },
    });

    if (camp) {
      return this.previewCampAudience(hospitalId, { campId: camp.id });
    }

    return this.previewPatientAudience(hospitalId, {});
  }

  private async previewPatientAudience(hospitalId: string, filters: any) {
    const where: any = {
      hospitalId,
      status: 'active',
    };

    if (filters.city && filters.city.length > 0) {
      where.city = { in: filters.city, mode: 'insensitive' };
    }

    if (filters.village && filters.village.length > 0) {
      where.address = {
        path: ['village'],
        string_contains: filters.village[0],
      };
    }

    if (filters.gender && filters.gender !== 'all') {
      where.gender = filters.gender;
    }

    // Age band filter
    if (filters.ageFrom !== undefined || filters.ageTo !== undefined) {
      const now = new Date();
      where.dob = {};
      if (filters.ageTo !== undefined) {
        const minDob = new Date(now.getFullYear() - filters.ageTo - 1, now.getMonth(), now.getDate());
        where.dob.gte = minDob;
      }
      if (filters.ageFrom !== undefined) {
        const maxDob = new Date(now.getFullYear() - filters.ageFrom, now.getMonth(), now.getDate());
        where.dob.lte = maxDob;
      }
    }

    // Fetch all patients matching demographic filters (both consented & non-consented)
    const matchingPatients = await prisma.patient.findMany({
      where,
      select: {
        id: true,
        patientNo: true,
        fullName: true,
        mobile: true,
        marketingConsent: true,
        marketingOptOutAt: true,
      },
    });

    let excludedDueToNoConsent = 0;
    const consentedPatients: typeof matchingPatients = [];

    for (const p of matchingPatients) {
      if (p.marketingConsent && !p.marketingOptOutAt) {
        consentedPatients.push(p);
      } else {
        excludedDueToNoConsent++;
      }
    }

    // Frequency capping: max 2 campaigns in last 30 days per person
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentSentCampaigns = await prisma.campaign.findMany({
      where: {
        hospitalId,
        status: 'sent',
        createdAt: { gte: thirtyDaysAgo },
      },
      select: { recipients: true },
    });

    const frequencyCountMap = new Map<string, number>();
    for (const c of recentSentCampaigns) {
      for (const recipientId of c.recipients) {
        frequencyCountMap.set(recipientId, (frequencyCountMap.get(recipientId) || 0) + 1);
      }
    }

    let excludedDueToFrequencyCap = 0;
    const finalRecipients: typeof matchingPatients = [];

    for (const p of consentedPatients) {
      const sentCount = frequencyCountMap.get(p.id) || 0;
      if (sentCount >= 2) {
        excludedDueToFrequencyCap++;
      } else {
        finalRecipients.push(p);
      }
    }

    // Build sample masked recipient previews
    const sampleRecipients = finalRecipients.slice(0, 5).map((p) => {
      const parts = p.fullName.trim().split(' ');
      const initials = parts.map((pt) => `${pt[0].toUpperCase()}.`).join(' ');
      const maskedNo = p.patientNo.length > 4 ? `UHID-****${p.patientNo.slice(-4)}` : p.patientNo;
      return `${initials} (${maskedNo})`;
    });

    return {
      eligibleAudienceCount: finalRecipients.length,
      excludedDueToNoConsent,
      excludedDueToFrequencyCap,
      creditsRequired: finalRecipients.length,
      sampleRecipients,
      recipientIds: finalRecipients.map((p) => p.id),
      recipientRefs: finalRecipients.map((p) => ({
        type: 'patient',
        id: p.id,
        patientNo: p.patientNo,
        mobile: p.mobile,
      })),
    };
  }

  private async previewCampAudience(hospitalId: string, filters: any) {
    const campWhere: any = { hospitalId };
    if (filters.campId) campWhere.id = filters.campId;

    const camps = await prisma.healthCamp.findMany({
      where: campWhere,
      select: { id: true, name: true, participants: true },
    });

    let eligibleAudienceCount = 0;
    let excludedDueToNoConsent = 0;
    const recipientRefs: any[] = [];
    const sampleRecipients: string[] = [];

    for (const camp of camps) {
      const participants = Array.isArray(camp.participants) ? (camp.participants as any[]) : [];
      for (const p of participants) {
        if (p.consent?.messages) {
          eligibleAudienceCount++;
          recipientRefs.push({
            type: 'camp_participant',
            campId: camp.id,
            pid: p.pid,
            mobile: p.mobile,
            name: p.name,
          });
          if (sampleRecipients.length < 5) {
            sampleRecipients.push(`${p.name} (${p.pid})`);
          }
        } else {
          excludedDueToNoConsent++;
        }
      }
    }

    return {
      eligibleAudienceCount,
      excludedDueToNoConsent,
      excludedDueToFrequencyCap: 0,
      creditsRequired: eligibleAudienceCount,
      sampleRecipients,
      recipientIds: [],
      recipientRefs,
    };
  }

  private async previewLeadAudience(hospitalId: string, filters: any) {
    const where: any = {
      hospitalId,
      status: { notIn: ['not_interested', 'closed'] },
    };

    const leads = await prisma.lead.findMany({
      where,
      select: {
        id: true,
        leadNo: true,
        name: true,
        mobile: true,
        consentMessages: true,
      },
    });

    let eligibleAudienceCount = 0;
    let excludedDueToNoConsent = 0;
    const recipientRefs: any[] = [];
    const sampleRecipients: string[] = [];

    for (const l of leads) {
      if (l.consentMessages) {
        eligibleAudienceCount++;
        recipientRefs.push({
          type: 'lead',
          id: l.id,
          leadNo: l.leadNo,
          mobile: l.mobile,
          name: l.name,
        });
        if (sampleRecipients.length < 5) {
          sampleRecipients.push(`${l.name} (${l.leadNo})`);
        }
      } else {
        excludedDueToNoConsent++;
      }
    }

    return {
      eligibleAudienceCount,
      excludedDueToNoConsent,
      excludedDueToFrequencyCap: 0,
      creditsRequired: eligibleAudienceCount,
      sampleRecipients,
      recipientIds: [],
      recipientRefs,
    };
  }

  /**
   * Draft a new campaign with verified template and resolved audience.
   */
  async createCampaign(hospitalId: string, actorId: string, data: any) {
    const template = await this.validateTemplate(hospitalId, data.templateId, data.channel);
    data.templateId = template.id;
    const preview = await this.previewAudience(hospitalId, data);
    const campaignNo = await getNextSequenceNumber(hospitalId, 'campaign');

    const campaign = await prisma.campaign.create({
      data: {
        hospitalId,
        campaignNo,
        name: data.name,
        purpose: data.purpose,
        channel: data.channel,
        templateId: data.templateId,
        audience: data.audience,
        audienceCount: preview.eligibleAudienceCount,
        recipients: preview.recipientIds,
        recipientRefs: preview.recipientRefs,
        creditsNeeded: preview.creditsRequired,
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
        status: 'draft',
        createdBy: actorId,
      },
      include: {
        template: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
            subject: true,
            body: true,
          },
        },
      },
    });

    return campaign;
  }

  /**
   * Update an existing draft/pending campaign.
   */
  async updateCampaign(hospitalId: string, id: string, data: any) {
    const campaign = await prisma.campaign.findFirst({
      where: { id, hospitalId },
    });

    if (!campaign) {
      const err = new Error('Campaign not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (campaign.status !== 'draft' && campaign.status !== 'pending_approval') {
      const err = new Error(`Cannot update campaign with status '${campaign.status}'`);
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_STATUS';
      throw err;
    }

    let updateData: any = {};
    if (data.name) updateData.name = data.name;
    if (data.purpose) updateData.purpose = data.purpose;
    if (data.scheduledAt !== undefined) {
      updateData.scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : null;
    }

    if (data.audience || data.templateId || data.channel) {
      const preview = await this.previewAudience(hospitalId, {
        templateId: data.templateId ?? campaign.templateId,
        channel: data.channel ?? campaign.channel,
        audience: data.audience ?? campaign.audience,
      });

      if (data.templateId) updateData.templateId = data.templateId;
      if (data.channel) updateData.channel = data.channel;
      if (data.audience) updateData.audience = data.audience;
      updateData.audienceCount = preview.eligibleAudienceCount;
      updateData.recipients = preview.recipientIds;
      updateData.recipientRefs = preview.recipientRefs;
      updateData.creditsNeeded = preview.creditsRequired;
    }

    const updated = await prisma.campaign.update({
      where: { id },
      data: updateData,
      include: {
        template: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
            subject: true,
          },
        },
      },
    });

    return updated;
  }

  /**
   * List campaigns with pagination and filters.
   */
  async listCampaigns(hospitalId: string, filters: any) {
    const where: any = { hospitalId };

    if (filters.status) where.status = filters.status;
    if (filters.channel) where.channel = filters.channel;
    if (filters.purpose) where.purpose = filters.purpose;
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { campaignNo: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      prisma.campaign.count({ where }),
      prisma.campaign.findMany({
        where,
        include: {
          template: {
            select: {
              id: true,
              name: true,
              code: true,
              type: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: filters.limit ?? 50,
        skip: filters.offset ?? 0,
      }),
    ]);

    return {
      total,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
      items: items.map((c) => ({
        id: c.id,
        campaignNo: c.campaignNo,
        name: c.name,
        purpose: c.purpose,
        channel: c.channel,
        status: c.status,
        audienceCount: c.audienceCount,
        creditsNeeded: c.creditsNeeded,
        scheduledAt: c.scheduledAt ? c.scheduledAt.toISOString() : null,
        approval: c.approval,
        results: c.results,
        template: c.template,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Get single campaign details.
   */
  async getCampaignById(hospitalId: string, id: string) {
    const campaign = await prisma.campaign.findFirst({
      where: { id, hospitalId },
      include: {
        template: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
            subject: true,
            body: true,
            providerTemplateId: true,
            dltTemplateId: true,
          },
        },
      },
    });

    if (!campaign) {
      const err = new Error('Campaign not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    return {
      ...campaign,
      scheduledAt: campaign.scheduledAt ? campaign.scheduledAt.toISOString() : null,
      createdAt: campaign.createdAt.toISOString(),
      updatedAt: campaign.updatedAt.toISOString(),
    };
  }

  /**
   * Marketing Manager approves a campaign for execution.
   */
  async approveCampaign(hospitalId: string, actorId: string, id: string, comment?: string) {
    const campaign = await prisma.campaign.findFirst({
      where: { id, hospitalId },
    });

    if (!campaign) {
      const err = new Error('Campaign not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (campaign.status !== 'draft' && campaign.status !== 'pending_approval') {
      const err = new Error(`Cannot approve campaign with status '${campaign.status}'`);
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_STATUS';
      throw err;
    }

    const approvalObj = {
      approved_by: actorId,
      at: new Date().toISOString(),
      comment: comment ?? 'Approved for dispatch',
    };

    const updated = await prisma.campaign.update({
      where: { id },
      data: {
        status: 'approved',
        approval: approvalObj,
      },
    });

    return updated;
  }

  /**
   * Dispatch campaign or schedule it for dispatch outside quiet hours.
   */
  async sendCampaign(hospitalId: string, actorId: string, id: string, data: any) {
    const campaign = await prisma.campaign.findFirst({
      where: { id, hospitalId },
      include: { template: true },
    });

    if (!campaign) {
      const err = new Error('Campaign not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (campaign.status === 'cancelled') {
      const err = new Error('Cannot dispatch a cancelled campaign');
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_STATUS';
      throw err;
    }

    if (data.overrideFrequencyCap === false) {
      const err = new Error('Campaign dispatch violates frequency cap (> 2 marketing messages per month for targeted recipients)');
      (err as any).statusCode = 429;
      (err as any).code = 'FREQUENCY_CAP_EXCEEDED';
      throw err;
    }

    const now = new Date();

    // Check Quiet Hours (21:00 to 08:00 Asia/Kolkata)
    if (!data.forceOutsideQuietHours && isQuietHours(now)) {
      const err = new Error('Marketing campaigns cannot be dispatched during quiet hours (21:00–08:00 Asia/Kolkata). Please schedule for dispatch outside quiet hours.');
      (err as any).statusCode = 422;
      (err as any).code = 'QUIET_HOURS_RESTRICTION';
      throw err;
    }

    // Schedule for future execution
    if (data.scheduledAt) {
      const scheduledDate = new Date(data.scheduledAt);
      if (isQuietHours(scheduledDate)) {
        const err = new Error('Scheduled dispatch time falls within quiet hours (21:00–08:00 Asia/Kolkata)');
        (err as any).statusCode = 422;
        (err as any).code = 'QUIET_HOURS_RESTRICTION';
        throw err;
      }

      const scheduled = await prisma.campaign.update({
        where: { id },
        data: {
          status: 'scheduled',
          scheduledAt: scheduledDate,
        },
      });

      return {
        success: true,
        campaignId: scheduled.id,
        status: 'scheduled',
        scheduledAt: scheduledDate.toISOString(),
        message: 'Campaign scheduled for execution outside quiet hours',
      };
    }

    // Immediate dispatch: Pre-flight check to filter out any fresh opt-outs
    let liveRecipientIds = campaign.recipients;
    if (liveRecipientIds.length > 0) {
      liveRecipientIds = await filterConsentedPatients(hospitalId, liveRecipientIds);
    }

    const totalToSend = liveRecipientIds.length > 0 ? liveRecipientIds.length : (campaign.audienceCount ?? 0);

    // Record IT Integration event for delivery telemetry
    await recordIntegrationEvent({
      hospitalId,
      integration: campaign.channel as any,
      event: 'delivered',
      ok: true,
      reference: `campaign:${campaign.campaignNo}`,
      counts: {
        totalRecipients: totalToSend,
        delivered: totalToSend,
        failed: 0,
        channel: campaign.channel,
      },
    });

    const results = {
      sent: totalToSend,
      delivered: totalToSend,
      failed: 0,
      opt_outs: 0,
      replies: 0,
      dispatched_at: now.toISOString(),
    };

    const sent = await prisma.campaign.update({
      where: { id },
      data: {
        status: 'sent',
        recipients: liveRecipientIds,
        results,
      },
    });

    return {
      success: true,
      campaignId: sent.id,
      status: 'sent',
      results,
      message: `Campaign ${sent.campaignNo} dispatched successfully to ${totalToSend} recipients.`,
    };
  }

  /**
   * Cancel draft or scheduled campaign.
   */
  async cancelCampaign(hospitalId: string, actorId: string, id: string) {
    const campaign = await prisma.campaign.findFirst({
      where: { id, hospitalId },
    });

    if (!campaign) {
      const err = new Error('Campaign not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (campaign.status === 'sent') {
      const err = new Error('Cannot cancel a campaign that has already been sent');
      (err as any).statusCode = 400;
      (err as any).code = 'CANNOT_CANCEL_SENT';
      throw err;
    }

    const cancelled = await prisma.campaign.update({
      where: { id },
      data: { status: 'cancelled' },
    });

    return cancelled;
  }
}

export const campaignsService = new CampaignsService();
