import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { encryptSecret } from '../../../../utils/crypto';
import { getNextSequenceNumber } from '../../common/numbering';
import { serializePartner } from '../common/marketingSerializers';
import { generatePartnerCardPdf } from './partners.card';
import QRCode from 'qrcode';
import {
  CreatePartnerInput,
  UpdatePartnerInput,
  UpdatePartnerPaymentInput,
  ListPartnersQuery,
} from './partners.schemas';

export class PartnersService {
  /**
   * Lists referral partners with filtering, search, and pagination.
   */
  static async listPartners(
    hospitalId: string,
    query: ListPartnersQuery,
    userScope?: { userId: string; subRole: string }
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    // Load hospital setting for inactive days
    const setting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'marketing' } },
    });
    const inactiveDays = Number((setting?.value as any)?.inactive_partner_days ?? 60);
    const inactiveCutoff = new Date(Date.now() - inactiveDays * 24 * 60 * 60 * 1000);

    const where: any = {
      hospitalId,
      partyType: 'referral_partner',
    };

    if (query.status) {
      where.status = query.status;
    }

    // Role-based scoping: PROs can only view assigned partners unless elevated
    if (userScope?.subRole === 'pro') {
      where.attributes = {
        path: ['assigned_executive_user_id'],
        equals: userScope.userId,
      };
    } else if (query.assignedExecutiveUserId) {
      where.attributes = {
        path: ['assigned_executive_user_id'],
        equals: query.assignedExecutiveUserId,
      };
    }

    const partners = await prisma.party.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // In-memory attribute filtering for complex JSON fields
    let filtered = partners;

    if (query.partnerType) {
      filtered = filtered.filter(
        (p) => (p.attributes as any)?.partner_type === query.partnerType
      );
    }

    if (query.village) {
      filtered = filtered.filter(
        (p) => (p.attributes as any)?.village?.toLowerCase() === query.village?.toLowerCase()
      );
    }

    if (query.district) {
      filtered = filtered.filter(
        (p) => (p.attributes as any)?.district?.toLowerCase() === query.district?.toLowerCase()
      );
    }

    if (query.search) {
      const q = query.search.toLowerCase();
      filtered = filtered.filter((p) => {
        const attrs = (p.attributes as any) || {};
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          attrs.referral_code?.toLowerCase().includes(q) ||
          attrs.clinic_name?.toLowerCase().includes(q) ||
          attrs.village?.toLowerCase().includes(q) ||
          attrs.mobile?.includes(q)
        );
      });
    }

    if (query.inactiveOnly) {
      filtered = filtered.filter((p) => {
        const lastRef = (p.attributes as any)?.last_referral_at;
        if (!lastRef) return true;
        return new Date(lastRef) < inactiveCutoff;
      });
    }

    const total = filtered.length;
    const paginated = filtered.slice(skip, skip + limit);

    return {
      data: paginated.map((p) => serializePartner(p)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Creates a new referral partner with a unique referral code and encrypted payment info.
   */
  static async createPartner(hospitalId: string, input: CreatePartnerInput, actorId?: string) {
    // 1. Check duplicate mobile or registration number
    const existing = await prisma.party.findMany({
      where: {
        hospitalId,
        partyType: 'referral_partner',
      },
      select: { attributes: true },
    });

    for (const p of existing) {
      const attrs = (p.attributes as any) || {};
      if (attrs.mobile === input.mobile) {
        const err: any = new Error(`A partner with mobile ${input.mobile} already exists`);
        err.status = 409;
        err.code = 'DUPLICATE_PARTNER_MOBILE';
        throw err;
      }
      if (input.registrationNo && attrs.registration_no === input.registrationNo) {
        const err: any = new Error(
          `A partner with registration number ${input.registrationNo} already exists`
        );
        err.status = 409;
        err.code = 'DUPLICATE_REGISTRATION_NO';
        throw err;
      }
    }

    // 2. Generate referral code
    const referralCode = await getNextSequenceNumber(hospitalId, 'partner');

    // 3. Encrypt payment details if provided
    let paymentEnc: string | null = null;
    let paymentLast4: string | null = null;

    if (input.payment) {
      paymentEnc = encryptSecret(JSON.stringify(input.payment));
      const last4Source =
        input.payment.bankAccount || input.payment.upi || input.payment.pan || '';
      paymentLast4 = last4Source.slice(-4) || 'XXXX';
    }

    const attributes = {
      partner_type: input.partnerType,
      referral_code: referralCode,
      qualification: input.qualification ?? null,
      registration_no: input.registrationNo ?? null,
      clinic_name: input.clinicName ?? null,
      village: input.village ?? null,
      mandal: input.mandal ?? null,
      district: input.district ?? null,
      address: input.address ?? null,
      geo: input.geo ?? null,
      mobile: input.mobile,
      alt_mobile: input.altMobile ?? null,
      email: input.email ?? null,
      assigned_executive_user_id: input.assignedExecutiveUserId ?? null,
      documents: input.documents ?? [],
      last_visit_at: null,
      last_referral_at: null,
    };

    const partner = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'referral_partner',
        name: input.name.trim(),
        code: referralCode,
        status: 'active',
        paymentEnc,
        paymentLast4,
        attributes,
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.partner.created',
      module: 'marketing',
      entityId: partner.id,
      newValues: {
        name: partner.name,
        code: partner.code,
        partnerType: input.partnerType,
        referralCode,
      },
    });

    return serializePartner(partner);
  }

  /**
   * Retrieves partner details and summary metrics.
   */
  static async getPartnerById(
    hospitalId: string,
    partnerId: string,
    userScope?: { userId: string; subRole: string }
  ) {
    const partner = await prisma.party.findFirst({
      where: {
        id: partnerId,
        hospitalId,
        partyType: 'referral_partner',
      },
    });

    if (!partner) {
      const err: any = new Error('Referral partner not found');
      err.status = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }

    const attrs = (partner.attributes as any) || {};

    if (userScope?.subRole === 'pro' && attrs.assigned_executive_user_id !== userScope.userId) {
      const err: any = new Error('Access denied: partner is not assigned to you');
      err.status = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    // Referral stats (encounters with this partner's referral code or ref_id)
    const [totalVisits, totalReferrals] = await Promise.all([
      prisma.fieldVisit.count({
        where: { hospitalId, partnerId },
      }),
      prisma.$queryRaw<any[]>`
        SELECT COUNT(*)::int as count
        FROM encounters
        WHERE hospital_id = ${hospitalId}::uuid
          AND (
            (referral->>'ref_id') = ${partner.id}
            OR (referral->>'code') = ${attrs.referral_code}
          )
      `,
    ]);

    const refCount = Number(totalReferrals[0]?.count || 0);

    return {
      ...serializePartner(partner),
      stats: {
        totalVisits,
        totalReferrals: refCount,
      },
    };
  }

  /**
   * Updates basic partner details.
   */
  static async updatePartner(
    hospitalId: string,
    partnerId: string,
    input: UpdatePartnerInput,
    actorId?: string,
    userScope?: { userId: string; subRole: string }
  ) {
    const partner = await prisma.party.findFirstOrThrow({
      where: { id: partnerId, hospitalId, partyType: 'referral_partner' },
    });

    const currentAttrs = (partner.attributes as any) || {};

    if (userScope?.subRole === 'pro' && currentAttrs.assigned_executive_user_id !== userScope.userId) {
      const err: any = new Error('Access denied: partner is not assigned to you');
      err.status = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }

    const updatedAttrs = {
      ...currentAttrs,
      partner_type: input.partnerType ?? currentAttrs.partner_type,
      qualification: input.qualification !== undefined ? input.qualification : currentAttrs.qualification,
      registration_no: input.registrationNo !== undefined ? input.registrationNo : currentAttrs.registration_no,
      clinic_name: input.clinicName !== undefined ? input.clinicName : currentAttrs.clinic_name,
      village: input.village !== undefined ? input.village : currentAttrs.village,
      mandal: input.mandal !== undefined ? input.mandal : currentAttrs.mandal,
      district: input.district !== undefined ? input.district : currentAttrs.district,
      address: input.address !== undefined ? input.address : currentAttrs.address,
      geo: input.geo !== undefined ? input.geo : currentAttrs.geo,
      mobile: input.mobile ?? currentAttrs.mobile,
      alt_mobile: input.altMobile !== undefined ? input.altMobile : currentAttrs.alt_mobile,
      email: input.email !== undefined ? input.email : currentAttrs.email,
      assigned_executive_user_id:
        input.assignedExecutiveUserId !== undefined
          ? input.assignedExecutiveUserId
          : currentAttrs.assigned_executive_user_id,
      documents: input.documents ?? currentAttrs.documents,
    };

    const updated = await prisma.party.update({
      where: { id: partnerId },
      data: {
        name: input.name ? input.name.trim() : partner.name,
        attributes: updatedAttrs,
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.partner.updated',
      module: 'marketing',
      entityId: partner.id,
      oldValues: currentAttrs,
      newValues: updatedAttrs,
    });

    return serializePartner(updated);
  }

  /**
   * Updates bank/UPI/PAN payment details, storing them encrypted with AES-256-GCM.
   */
  static async updatePayment(
    hospitalId: string,
    partnerId: string,
    input: UpdatePartnerPaymentInput,
    actorId?: string
  ) {
    const partner = await prisma.party.findFirstOrThrow({
      where: { id: partnerId, hospitalId, partyType: 'referral_partner' },
    });

    const paymentEnc = encryptSecret(JSON.stringify(input));
    const last4Source = input.bankAccount || input.upi || input.pan || '';
    const paymentLast4 = last4Source.slice(-4) || 'XXXX';

    await prisma.party.update({
      where: { id: partnerId },
      data: {
        paymentEnc,
        paymentLast4,
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.partner.payment_updated',
      module: 'marketing',
      entityId: partner.id,
      newValues: { paymentLast4 },
    });

    return {
      success: true,
      partnerId,
      paymentConfigured: true,
      paymentLast4,
    };
  }

  /**
   * Assigns or reassigns an executive user to a referral partner.
   */
  static async assignExecutive(
    hospitalId: string,
    partnerId: string,
    assignedExecutiveUserId: string,
    actorId?: string
  ) {
    const [partner, executive] = await Promise.all([
      prisma.party.findFirstOrThrow({
        where: { id: partnerId, hospitalId, partyType: 'referral_partner' },
      }),
      prisma.user.findFirstOrThrow({
        where: { id: assignedExecutiveUserId, hospitalId, status: 'active' },
      }),
    ]);

    const currentAttrs = (partner.attributes as any) || {};
    const updatedAttrs = {
      ...currentAttrs,
      assigned_executive_user_id: executive.id,
    };

    const updated = await prisma.party.update({
      where: { id: partnerId },
      data: { attributes: updatedAttrs },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.partner.executive_assigned',
      module: 'marketing',
      entityId: partner.id,
      newValues: { assignedExecutiveUserId: executive.id, executiveName: executive.name },
    });

    return serializePartner(updated);
  }

  /**
   * Deactivates a partner.
   */
  static async deactivatePartner(hospitalId: string, partnerId: string, actorId?: string) {
    const partner = await prisma.party.update({
      where: { id: partnerId },
      data: { status: 'inactive' },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.partner.deactivated',
      module: 'marketing',
      entityId: partner.id,
      newValues: { status: 'inactive' },
    });

    return serializePartner(partner);
  }

  /**
   * Reactivates an inactive partner.
   */
  static async reactivatePartner(hospitalId: string, partnerId: string, actorId?: string) {
    const partner = await prisma.party.update({
      where: { id: partnerId },
      data: { status: 'active' },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'marketing.partner.reactivated',
      module: 'marketing',
      entityId: partner.id,
      newValues: { status: 'active' },
    });

    return serializePartner(partner);
  }

  /**
   * Generates a printable PDF Partner Identification Card.
   */
  static async getPartnerCard(hospitalId: string, partnerId: string): Promise<Buffer> {
    const [partner, hospital] = await Promise.all([
      prisma.party.findFirstOrThrow({
        where: { id: partnerId, hospitalId, partyType: 'referral_partner' },
      }),
      prisma.hospital.findUniqueOrThrow({
        where: { id: hospitalId },
        select: { name: true, code: true },
      }),
    ]);

    const attrs = (partner.attributes as any) || {};

    return generatePartnerCardPdf({
      hospitalName: hospital.name,
      hospitalCode: hospital.code,
      partnerName: partner.name,
      referralCode: attrs.referral_code || partner.code,
      partnerType: attrs.partner_type || 'General Partner',
      qualification: attrs.qualification,
      clinicName: attrs.clinic_name,
      village: attrs.village,
      district: attrs.district,
      mobile: attrs.mobile,
    });
  }

  /**
   * Generates a standalone QR code PNG image for a referral partner.
   */
  static async getPartnerQr(hospitalId: string, partnerId: string): Promise<Buffer> {
    const [partner, hospital] = await Promise.all([
      prisma.party.findFirstOrThrow({
        where: { id: partnerId, hospitalId, partyType: 'referral_partner' },
      }),
      prisma.hospital.findUniqueOrThrow({
        where: { id: hospitalId },
        select: { code: true },
      }),
    ]);

    const attrs = (partner.attributes as any) || {};
    const refCode = attrs.referral_code || partner.code;

    const qrPayload = JSON.stringify({
      type: 'partner_verification',
      hosp: hospital.code,
      ref: refCode,
      name: partner.name,
    });

    return QRCode.toBuffer(qrPayload, {
      width: 300,
      margin: 1,
      color: {
        dark: '#1e293b',
        light: '#ffffff',
      },
    });
  }

  /**
   * Returns geographical pins for active partners with lat/lng coordinates.
   */
  static async getPartnerMapPins(
    hospitalId: string,
    userScope?: { userId: string; subRole: string }
  ) {
    const where: any = {
      hospitalId,
      partyType: 'referral_partner',
      status: 'active',
    };

    if (userScope?.subRole === 'pro') {
      where.attributes = {
        path: ['assigned_executive_user_id'],
        equals: userScope.userId,
      };
    }

    const partners = await prisma.party.findMany({
      where,
      select: {
        id: true,
        name: true,
        code: true,
        attributes: true,
      },
    });

    const pins = [];
    for (const p of partners) {
      const attrs = (p.attributes as any) || {};
      if (attrs.geo && typeof attrs.geo.lat === 'number' && typeof attrs.geo.lng === 'number') {
        pins.push({
          id: p.id,
          name: p.name,
          code: attrs.referral_code || p.code,
          partnerType: attrs.partner_type,
          clinicName: attrs.clinic_name,
          village: attrs.village,
          lat: attrs.geo.lat,
          lng: attrs.geo.lng,
          lastVisitAt: attrs.last_visit_at,
          lastReferralAt: attrs.last_referral_at,
        });
      }
    }

    return pins;
  }
}
