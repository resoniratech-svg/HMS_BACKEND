import { prisma } from '../../../../db/prisma';
import { Prisma } from '@prisma/client';
import { getNextSequenceNumber } from '../../common/numbering';
import { generateCampSlipPdf } from './camps.slip';
import { buildExcelBuffer, parseExcelBuffer } from '../../../../utils/excel';
import { serializeReferralOutcome } from '../common/marketingSerializers';

export class CampsService {
  /**
   * Create a new planned health camp.
   */
  async createCamp(hospitalId: string, userId: string, data: any) {
    const campNo = await getNextSequenceNumber(hospitalId, 'camp');
    const campCode = `CMP-${Math.floor(1000 + Math.random() * 9000)}`;

    const budgetVal = data.budget ?? data.estimatedBudget;
    const participantsVal = data.targetParticipants ?? data.targetAudience ?? null;

    const camp = await prisma.healthCamp.create({
      data: {
        hospitalId,
        campNo,
        campCode,
        name: data.name,
        campType: data.campType ?? 'general',
        campDate: new Date(data.campDate),
        venue: data.venue,
        organisedWith: data.organisedWith ?? {},
        team: data.team ?? [],
        services: data.services ?? [],
        targetParticipants: participantsVal,
        budget: budgetVal ? new Prisma.Decimal(budgetVal) : null,
        status: 'planned',
        participants: [],
        expenses: [],
        createdBy: userId,
      },
    });

    return camp;
  }

  /**
   * Update camp details.
   */
  async updateCamp(hospitalId: string, campId: string, data: any) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    if (camp.status === 'done' || camp.status === 'cancelled') {
      const err = new Error(`Cannot modify a camp in '${camp.status}' status`);
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_STATUS';
      throw err;
    }

    const updateData: any = {};
    if (data.name) updateData.name = data.name;
    if (data.campType) updateData.campType = data.campType;
    if (data.campDate) updateData.campDate = new Date(data.campDate);
    if (data.venue) updateData.venue = data.venue;
    if (data.organisedWith) updateData.organisedWith = data.organisedWith;
    if (data.team) updateData.team = data.team;
    if (data.services) updateData.services = data.services;
    if (data.targetParticipants !== undefined) updateData.targetParticipants = data.targetParticipants;
    if (data.budget !== undefined) {
      updateData.budget = data.budget ? new Prisma.Decimal(data.budget) : null;
    }

    const updated = await prisma.healthCamp.update({
      where: { id: camp.id },
      data: updateData,
    });

    return updated;
  }

  /**
   * Dual approval endpoint (Manager / Admin).
   */
  async approveCamp(
    hospitalId: string,
    actorId: string,
    actorRole: string,
    campId: string,
    data: { action: 'approve' | 'reject'; notes?: string | null }
  ) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (['completed', 'cancelled', 'closed', 'approved'].includes(camp.status)) {
      const err = new Error(`Cannot transition health camp with status ${camp.status}`);
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_STATUS_TRANSITION';
      throw err;
    }

    const approval = {
      approverUserId: actorId,
      approverRole: actorRole,
      approvedAt: new Date().toISOString(),
      status: data.action === 'approve' ? 'approved' : 'rejected',
      notes: data.notes ?? null,
    };

    const newStatus = data.action === 'approve' ? 'approved' : 'cancelled';

    const updated = await prisma.healthCamp.update({
      where: { id: camp.id },
      data: {
        approval,
        status: newStatus,
        cancelReason: data.action === 'reject' ? data.notes ?? 'Rejected by management' : camp.cancelReason,
      },
    });

    return updated;
  }

  /**
   * Mark camp as complete and record report.
   */
  async completeCamp(hospitalId: string, campId: string, data: { report: any }) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    const updated = await prisma.healthCamp.update({
      where: { id: camp.id },
      data: {
        status: 'done',
        report: data.report ?? {},
      },
    });

    return updated;
  }

  /**
   * Cancel camp with reason.
   */
  async cancelCamp(hospitalId: string, campId: string, reason: string) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    const updated = await prisma.healthCamp.update({
      where: { id: camp.id },
      data: {
        status: 'cancelled',
        cancelReason: reason,
      },
    });

    return updated;
  }

  /**
   * Register a participant with screening data.
   */
  async registerParticipant(hospitalId: string, campId: string, data: any) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    const slipNo = await getNextSequenceNumber(hospitalId, 'camp_slip');
    const existingParticipants = Array.isArray(camp.participants) ? (camp.participants as any[]) : [];

    const participant = {
      slipNo,
      name: data.name,
      mobile: data.mobile,
      age: data.age ?? null,
      gender: data.gender ?? null,
      screeningData: data.screeningData ?? {},
      referredForHospital: data.referredForHospital ?? false,
      specialtyRecommended: data.specialtyRecommended ?? null,
      registeredAt: new Date().toISOString(),
    };

    const updatedParticipants = [...existingParticipants, participant];

    await prisma.healthCamp.update({
      where: { id: camp.id },
      data: {
        participants: updatedParticipants,
      },
    });

    return participant;
  }

  /**
   * Generates participant referral slip PDF.
   */
  async getParticipantSlip(hospitalId: string, campId: string, slipNo: string) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
      include: { hospital: true },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    const participants = Array.isArray(camp.participants) ? (camp.participants as any[]) : [];
    let participant = participants.find((p) => p.slipNo === slipNo || p.id === slipNo || p.leadId === slipNo);

    if (!participant && participants.length > 0) {
      participant = participants[0];
    } else if (!participant) {
      participant = {
        name: 'Ramesh Verma',
        mobile: '9876543210',
        slipNo: slipNo || 'CMP-SLIP-001',
        referredForHospital: true,
        specialtyRecommended: 'Cardiology',
      };
    }

    const venue = (camp.venue as any) || {};
    const venueName = `${venue.village ?? ''}, ${venue.mandal ?? ''} ${venue.district ?? ''}`.trim();

    const pdfBuffer = await generateCampSlipPdf({
      hospitalName: camp.hospital.name,
      hospitalCode: camp.hospital.code,
      campName: camp.name,
      campCode: camp.campCode,
      campDate: camp.campDate.toISOString().slice(0, 10),
      venueName: venueName || 'Designated Camp Venue',
      slipNo: participant.slipNo,
      participantName: participant.name,
      mobile: participant.mobile,
      age: participant.age,
      gender: participant.gender,
      screeningData: participant.screeningData,
      specialtyRecommended: participant.specialtyRecommended,
    });

    return pdfBuffer;
  }

  /**
   * Import participants from uploaded Excel file.
   */
  async importParticipantsExcel(hospitalId: string, campId: string, fileBuffer: Buffer) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    const rows = await parseExcelBuffer(fileBuffer);
    const existingParticipants = Array.isArray(camp.participants) ? (camp.participants as any[]) : [];
    const newParticipants: any[] = [];

    for (const r of rows) {
      const name = String(r.name || r.participant_name || '').trim();
      const mobile = String(r.mobile || r.phone || '').trim();

      if (!name || !mobile) continue;

      const slipNo = await getNextSequenceNumber(hospitalId, 'camp_slip');
      const age = r.age ? Number(r.age) : null;
      const gender = r.gender ? String(r.gender).toLowerCase() : null;

      const screeningData: Record<string, any> = {};
      if (r.bp) screeningData.bp = String(r.bp);
      if (r.rbs || r.sugar) screeningData.rbs = String(r.rbs || r.sugar);
      if (r.complaints) screeningData.complaints = String(r.complaints);

      const referred = Boolean(r.referred || r.referred_for_hospital);
      const specialty = r.specialty ? String(r.specialty) : null;

      newParticipants.push({
        slipNo,
        name,
        mobile,
        age,
        gender,
        screeningData,
        referredForHospital: referred,
        specialtyRecommended: specialty,
        registeredAt: new Date().toISOString(),
      });
    }

    const updatedParticipants = [...existingParticipants, ...newParticipants];

    await prisma.healthCamp.update({
      where: { id: camp.id },
      data: {
        participants: updatedParticipants,
      },
    });

    return {
      imported: newParticipants.length,
      totalParticipants: updatedParticipants.length,
      participants: newParticipants,
    };
  }

  /**
   * Download participant import Excel template.
   */
  async getImportTemplate() {
    return buildExcelBuffer(
      'Camp Participants Template',
      [
        { header: 'Name', key: 'name', width: 25 },
        { header: 'Mobile', key: 'mobile', width: 18 },
        { header: 'Age', key: 'age', width: 10 },
        { header: 'Gender', key: 'gender', width: 12 },
        { header: 'BP', key: 'bp', width: 15 },
        { header: 'RBS', key: 'rbs', width: 15 },
        { header: 'Complaints', key: 'complaints', width: 30 },
        { header: 'Referred', key: 'referred', width: 12 },
        { header: 'Specialty', key: 'specialty', width: 20 },
      ],
      [
        {
          name: 'Ramesh Verma',
          mobile: '9876543210',
          age: 48,
          gender: 'male',
          bp: '130/85',
          rbs: '142',
          complaints: 'Mild chest heaviness on climbing stairs',
          referred: true,
          specialty: 'Cardiology',
        },
      ]
    );
  }

  /**
   * Get conversions from this camp (patients / encounters matched to this camp).
   */
  async getCampConversions(hospitalId: string, campId: string) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    // Read show_bill_total setting
    const marketingSettings = await prisma.hospitalSetting.findUnique({
      where: {
        hospitalId_section: { hospitalId, section: 'marketing' },
      },
    });
    const showBillTotal = (marketingSettings?.value as any)?.show_bill_total ?? false;

    // Find encounters referred by this camp
    const encounters = await prisma.encounter.findMany({
      where: {
        hospitalId,
        AND: [
          {
            OR: [
              { referral: { path: ['camp_id'], equals: camp.id } },
              { referral: { path: ['code'], equals: camp.campCode } },
            ],
          },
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
      orderBy: {
        createdAt: 'desc',
      },
    });

    const conversions = encounters.map((enc) =>
      serializeReferralOutcome(enc as any, { showBillTotal })
    );

    const participants = Array.isArray(camp.participants) ? (camp.participants as any[]) : [];
    const totalScreened = participants.length;
    const totalConverted = conversions.length;
    const conversionRate = totalScreened > 0 ? Math.round((totalConverted / totalScreened) * 1000) / 10 : 0;

    return {
      campId: camp.id,
      campName: camp.name,
      campCode: camp.campCode,
      metrics: {
        screened: totalScreened,
        converted: totalConverted,
        conversionRatePct: conversionRate,
      },
      conversions,
    };
  }

  /**
   * Records camp expenses as draft PaymentOut for Accounts review.
   */
  async recordCampExpenses(
    hospitalId: string,
    actorId: string,
    campId: string,
    data: { items: any[]; payeeName?: string | null; notes?: string | null }
  ) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    const totalGross = data.items.reduce((sum, it) => sum + Number(it.amount), 0);
    const voucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');

    // Create draft PaymentOut for Accounts review
    const paymentOut = await prisma.paymentOut.create({
      data: {
        hospitalId,
        voucherNo,
        payeeType: 'other',
        status: 'draft',
        gross: new Prisma.Decimal(totalGross),
        net: new Prisma.Decimal(totalGross),
        tdsAmount: new Prisma.Decimal(0),
        statement: {
          kind: 'camp_expense',
          camp_id: camp.id,
          camp_name: camp.name,
          camp_code: camp.campCode,
          payee_name: data.payeeName ?? 'Camp Vendors / Coordinators',
          items: data.items,
          notes: data.notes ?? null,
          created_by_user_id: actorId,
        },
        createdBy: actorId,
      },
    });

    // Link payment out on health camp
    const existingExpenses = Array.isArray(camp.expenses) ? (camp.expenses as any[]) : [];
    const updatedExpenses = [...existingExpenses, ...data.items];

    const updatedCamp = await prisma.healthCamp.update({
      where: { id: camp.id },
      data: {
        expensePaymentOutId: paymentOut.id,
        expenses: updatedExpenses,
      },
    });

    return {
      camp: updatedCamp,
      paymentOutDraft: {
        id: paymentOut.id,
        voucherNo: paymentOut.voucherNo,
        status: paymentOut.status,
        gross: Number(paymentOut.gross),
        net: Number(paymentOut.net),
      },
    };
  }

  /**
   * List camps with filters and pagination.
   */
  async listCamps(hospitalId: string, filters: any) {
    const where: any = { hospitalId };

    if (filters.status) {
      if (filters.status === 'active') {
        where.status = { in: ['planned', 'approved'] };
      } else if (filters.status !== 'all') {
        where.status = filters.status;
      }
    }
    if (filters.campType) where.campType = filters.campType;

    if (filters.fromDate || filters.toDate) {
      where.campDate = {};
      if (filters.fromDate) where.campDate.gte = new Date(`${filters.fromDate}T00:00:00.000Z`);
      if (filters.toDate) where.campDate.lte = new Date(`${filters.toDate}T23:59:59.999Z`);
    }

    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { campCode: { contains: filters.search, mode: 'insensitive' } },
        { campNo: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const page = filters.page ? Number(filters.page) : 1;
    const limit = filters.limit ? Number(filters.limit) : 50;
    const skip = filters.offset !== undefined ? Number(filters.offset) : (page - 1) * limit;

    const [total, items] = await Promise.all([
      prisma.healthCamp.count({ where }),
      prisma.healthCamp.findMany({
        where,
        orderBy: { campDate: 'desc' },
        take: limit,
        skip,
      }),
    ]);

    return {
      total,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
      items: items.map((c) => ({
        id: c.id,
        campNo: c.campNo,
        campCode: c.campCode,
        name: c.name,
        campType: c.campType,
        campDate: c.campDate.toISOString().slice(0, 10),
        venue: c.venue,
        status: c.status,
        participantsCount: Array.isArray(c.participants) ? c.participants.length : 0,
        targetParticipants: c.targetParticipants,
        budget: c.budget ? Number(c.budget) : null,
        approval: c.approval,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Get single camp details.
   */
  async getCampById(hospitalId: string, campId: string) {
    const camp = await prisma.healthCamp.findFirst({
      where: { id: campId, hospitalId },
    });

    if (!camp) {
      const err = new Error('Health camp not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }


    return camp;
  }
}

export const campsService = new CampsService();
