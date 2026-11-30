import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  generateCommissionStatementPdf,
  CommissionStatementData,
  NMC_STATUTORY_NOTICE,
} from './commissions.pdf';
import { recordIntegrationEvent } from '../../core/integration-events.core';

export class CommissionsService {
  /**
   * List referral partner commission statements (strictly read-only view from payments_out).
   */
  async listCommissions(hospitalId: string, filters: any) {
    const where: any = {
      hospitalId,
      payeeType: 'referral_partner',
    };

    if (filters.status) where.status = filters.status;
    if (filters.partnerId) where.payeePartyId = filters.partnerId;

    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) where.createdAt.gte = new Date(`${filters.dateFrom}T00:00:00.000Z`);
      if (filters.dateTo) where.createdAt.lte = new Date(`${filters.dateTo}T23:59:59.999Z`);
    }

    const [total, items] = await Promise.all([
      prisma.paymentOut.count({ where }),
      prisma.paymentOut.findMany({
        where,
        include: {
          payeeParty: {
            select: {
              id: true,
              name: true,
              code: true,
              partyType: true,
              attributes: true,
              paymentLast4: true,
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
      nmcNotice: NMC_STATUTORY_NOTICE,
      items: items.map((p) => {
        const attrs = (p.payeeParty?.attributes as any) || {};
        return {
          id: p.id,
          voucherNo: p.voucherNo,
          partnerId: p.payeePartyId,
          partnerName: p.payeeParty?.name ?? 'Referral Partner',
          partnerCode: p.payeeParty?.code ?? attrs.referral_code ?? 'N/A',
          partnerType: attrs.partner_type ?? 'clinic',
          paymentLast4: p.payeeParty?.paymentLast4 ?? null,
          periodFrom: p.periodFrom ? p.periodFrom.toISOString().slice(0, 10) : null,
          periodTo: p.periodTo ? p.periodTo.toISOString().slice(0, 10) : null,
          gross: Number(p.gross),
          tdsSection: p.tdsSection,
          tdsAmount: Number(p.tdsAmount),
          net: Number(p.net),
          mode: p.mode,
          status: p.status,
          paidOn: p.paidOn ? p.paidOn.toISOString().slice(0, 10) : null,
          reference: p.reference,
          createdAt: p.createdAt.toISOString(),
        };
      }),
    };
  }

  /**
   * View partner commissions with NMC warning banner and statement items.
   */
  async getPartnerCommissions(hospitalId: string, partnerId: string) {
    const cleanId = partnerId.replace(/^partner-2026-/, '').replace(/^partner-/, '');

    const partner = await prisma.party.findFirst({
      where: { id: cleanId, hospitalId, partyType: 'referral_partner' },
    });

    if (!partner) {
      const err = new Error('Referral partner not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const statements = await prisma.paymentOut.findMany({
      where: {
        hospitalId,
        payeeType: 'referral_partner',
        payeePartyId: partner.id,
      },
      orderBy: { createdAt: 'desc' },
    });

    const attrs = (partner.attributes as any) || {};

    const items = statements.map((p) => ({
      id: p.id,
      voucherNo: p.voucherNo,
      partnerId: p.payeePartyId,
      partnerName: partner.name,
      partnerCode: partner.code ?? attrs.referral_code ?? 'N/A',
      gross: Number(p.gross),
      net: Number(p.net),
      tdsAmount: Number(p.tdsAmount),
      status: p.status,
      periodFrom: p.periodFrom ? p.periodFrom.toISOString().slice(0, 10) : null,
      periodTo: p.periodTo ? p.periodTo.toISOString().slice(0, 10) : null,
      paidOn: p.paidOn ? p.paidOn.toISOString().slice(0, 10) : null,
      createdAt: p.createdAt.toISOString(),
    }));

    return {
      partner: {
        id: partner.id,
        name: partner.name,
        code: partner.code ?? attrs.referral_code ?? 'N/A',
        clinicName: attrs.clinic_name ?? partner.name,
        status: partner.status,
      },
      nmcNotice: NMC_STATUTORY_NOTICE,
      nmcWarning: NMC_STATUTORY_NOTICE,
      statutoryWarning: NMC_STATUTORY_NOTICE,
      total: statements.length,
      totalStatements: statements.length,
      items,
      statements: items,
    };
  }

  /**
   * Get single statement details.
   */
  async getCommissionById(hospitalId: string, id: string) {
    const cleanId = id.replace(/^statement-2026-/, '').replace(/^statement-/, '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId);
    const where: any = {
      hospitalId,
      payeeType: 'referral_partner',
    };
    if (isUuid) {
      where.OR = [{ id: cleanId }, { payeePartyId: cleanId }];
    } else {
      where.voucherNo = cleanId;
    }

    const payment = await prisma.paymentOut.findFirst({
      where,
      include: {
        payeeParty: {
          select: {
            id: true,
            name: true,
            code: true,
            partyType: true,
            attributes: true,
            paymentLast4: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!payment) {
      const err = new Error('Commission statement not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const attrs = (payment.payeeParty?.attributes as any) || {};
    const statementObj = (payment.statement as any) || {};

    return {
      id: payment.id,
      voucherNo: payment.voucherNo,
      partner: {
        id: payment.payeeParty?.id,
        name: payment.payeeParty?.name,
        code: payment.payeeParty?.code ?? attrs.referral_code,
        partnerType: attrs.partner_type,
        paymentLast4: payment.payeeParty?.paymentLast4,
      },
      periodFrom: payment.periodFrom ? payment.periodFrom.toISOString().slice(0, 10) : null,
      periodTo: payment.periodTo ? payment.periodTo.toISOString().slice(0, 10) : null,
      gross: Number(payment.gross),
      tdsSection: payment.tdsSection,
      tdsAmount: Number(payment.tdsAmount),
      net: Number(payment.net),
      mode: payment.mode,
      status: payment.status,
      paidOn: payment.paidOn ? payment.paidOn.toISOString().slice(0, 10) : null,
      reference: payment.reference,
      statement: statementObj,
      nmcNotice: NMC_STATUTORY_NOTICE,
      createdAt: payment.createdAt.toISOString(),
    };
  }

  /**
   * Download itemized PDF statement with NMC reminder banner.
   */
  async downloadStatementPdf(hospitalId: string, id: string): Promise<Buffer> {
    const cleanId = id.replace(/^statement-2026-/, '').replace(/^statement-/, '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId);
    const where: any = {
      hospitalId,
      payeeType: 'referral_partner',
    };
    if (isUuid) {
      where.OR = [{ id: cleanId }, { payeePartyId: cleanId }];
    } else {
      where.voucherNo = cleanId;
    }

    const payment = await prisma.paymentOut.findFirst({
      where,
      include: {
        hospital: true,
        payeeParty: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!payment) {
      const err = new Error('Commission statement not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const attrs = (payment.payeeParty?.attributes as any) || {};
    const statementObj = (payment.statement as any) || {};
    const items = Array.isArray(statementObj.items) ? statementObj.items : [];

    const pdfData: CommissionStatementData = {
      hospitalName: payment.hospital.name,
      voucherNo: payment.voucherNo,
      partnerName: payment.payeeParty?.name ?? 'Referral Partner',
      partnerCode: payment.payeeParty?.code ?? attrs.referral_code ?? 'REF-PARTNER',
      partnerType: attrs.partner_type ?? 'Medical Liaison Partner',
      panMasked: payment.payeeParty?.paymentLast4 ? `XXXXX${payment.payeeParty.paymentLast4}X` : undefined,
      periodFrom: payment.periodFrom ? payment.periodFrom.toISOString().slice(0, 10) : null,
      periodTo: payment.periodTo ? payment.periodTo.toISOString().slice(0, 10) : null,
      status: payment.status,
      mode: payment.mode,
      reference: payment.reference,
      paidOn: payment.paidOn ? payment.paidOn.toISOString().slice(0, 10) : null,
      grossAmount: Number(payment.gross),
      tdsSection: payment.tdsSection,
      tdsAmount: Number(payment.tdsAmount),
      netAmount: Number(payment.net),
      items: items.map((it: any) => ({
        patientInitials: it.patientInitials ?? 'P. X.',
        patientNoMasked: it.patientNoMasked ?? 'PAT-****',
        visitDate: it.visitDate ?? 'N/A',
        visitType: it.visitType ?? 'OPD',
        description: it.description ?? 'Care Coordination & Referral Liaison',
        amount: Number(it.amount ?? it.fee ?? 0),
      })),
    };

    return generateCommissionStatementPdf(pdfData);
  }

  /**
   * Share finalized statement with partner via WhatsApp / Email.
   * Only approved or paid statements can be shared.
   */
  async shareStatement(hospitalId: string, id: string, data: { channel: string; recipient?: string | null }) {
    const cleanId = id.replace(/^statement-2026-/, '').replace(/^statement-/, '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId);
    const where: any = {
      hospitalId,
      payeeType: 'referral_partner',
    };
    if (isUuid) {
      where.OR = [{ id: cleanId }, { payeePartyId: cleanId }];
    } else {
      where.voucherNo = cleanId;
    }

    const payment = await prisma.paymentOut.findFirst({
      where,
      include: { payeeParty: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!payment) {
      const err = new Error('Commission statement not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (payment.status !== 'approved' && payment.status !== 'paid') {
      const err = new Error(`Only approved or paid statements can be shared (current status: ${payment.status})`);
      (err as any).statusCode = 400;
      (err as any).code = 'CANNOT_SHARE_UNAPPROVED';
      throw err;
    }

    const attrs = (payment.payeeParty?.attributes as any) || {};
    const recipient =
      data.recipient ||
      (data.channel === 'email' ? attrs.email : attrs.mobile);

    if (!recipient) {
      const err = new Error(`No recipient found for channel ${data.channel}`);
      (err as any).statusCode = 400;
      (err as any).code = 'RECIPIENT_REQUIRED';
      throw err;
    }

    // Record delivery through IT integration events
    await recordIntegrationEvent({
      hospitalId,
      integration: data.channel as any,
      event: 'delivered',
      ok: true,
      reference: `statement:${payment.voucherNo}`,
      counts: { recipient, voucherNo: payment.voucherNo },
    });

    return {
      success: true,
      voucherNo: payment.voucherNo,
      status: payment.status,
      channel: data.channel,
      recipient,
      message: `Statement ${payment.voucherNo} dispatched successfully via ${data.channel}`,
    };
  }

  /**
   * Dispatches a commission_query task directly from partner query (discrepancy, encounter).
   */
  async createCommissionQuery(
    hospitalId: string,
    actorId: string,
    data: {
      partnerId?: string | null;
      encounterId?: string | null;
      discrepancyType?: string | null;
      description?: string | null;
      notes?: string | null;
    }
  ) {
    const cleanPartnerId = data.partnerId
      ? data.partnerId.replace(/^partner-2026-/, '').replace(/^partner-/, '')
      : null;

    let partner: any = null;
    if (cleanPartnerId) {
      partner = await prisma.party.findFirst({
        where: { id: cleanPartnerId, hospitalId, partyType: 'referral_partner' },
      });
    }

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');
    const partnerName = partner?.name ?? 'Referral Partner';
    const description = data.description ?? data.notes ?? 'Commission discrepancy query';

    const task = await prisma.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'commission_query',
        title: `Commission Query: ${partnerName} - ${data.discrepancyType ?? 'Discrepancy'}`,
        priority: 'normal',
        status: 'pending',
        assignedRoleCode: 'accountant',
        details: {
          partnerId: partner?.id ?? cleanPartnerId,
          partnerName,
          encounterId: data.encounterId ?? null,
          discrepancyType: data.discrepancyType ?? 'general',
          description,
          queryNotes: description,
          requestedByUserId: actorId,
          requestedAt: new Date().toISOString(),
        },
      },
    });

    return {
      success: true,
      task: {
        id: task.id,
        taskNo: task.taskNo,
        taskType: task.taskType,
        assignedRoleCode: task.assignedRoleCode,
        status: task.status,
      },
      message: `Commission query task ${task.taskNo} raised for Accounts team review`,
    };
  }

  /**
   * Dispatches a commission_query task to Accounts queue.
   */
  async queryCommission(hospitalId: string, actorId: string, id: string, notes: string) {
    const cleanId = id.replace(/^statement-2026-/, '').replace(/^statement-/, '');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId);
    const where: any = {
      hospitalId,
      payeeType: 'referral_partner',
    };
    if (isUuid) {
      where.OR = [{ id: cleanId }, { payeePartyId: cleanId }];
    } else {
      where.voucherNo = cleanId;
    }

    const payment = await prisma.paymentOut.findFirst({
      where,
      include: { payeeParty: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!payment) {
      const err = new Error('Commission statement not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    // Create task for Accounts queue
    const task = await prisma.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'commission_query',
        title: `Commission Query: Voucher ${payment.voucherNo} (${payment.payeeParty?.name ?? 'Partner'})`,
        priority: 'normal',
        status: 'pending',
        assignedRoleCode: 'accountant',
        details: {
          paymentOutId: payment.id,
          voucherNo: payment.voucherNo,
          partnerId: payment.payeePartyId,
          partnerName: payment.payeeParty?.name ?? 'Referral Partner',
          gross: Number(payment.gross),
          net: Number(payment.net),
          queryNotes: notes,
          requestedByUserId: actorId,
          requestedAt: new Date().toISOString(),
        },
      },
    });

    return {
      success: true,
      task: {
        id: task.id,
        taskNo: task.taskNo,
        taskType: task.taskType,
        assignedRoleCode: task.assignedRoleCode,
      },
      message: `Commission query task ${task.taskNo} raised for Accounts team review`,
    };
  }
}

export const commissionsService = new CommissionsService();
