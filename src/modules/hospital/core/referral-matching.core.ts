import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';

export interface ReferralMatchInput {
  hospitalId: string;
  patientId: string;
  encounterId?: string;
  referralCode?: string;
  patientMobile?: string;
  campSlipNumber?: string;
  actorId?: string;
}

export interface ReferralMatchResult {
  matched: boolean;
  type?: 'partner' | 'camp' | 'lead' | 'campaign' | 'self' | 'other';
  refId?: string;
  code?: string;
  name?: string;
  campId?: string;
  leadId?: string;
  campaignId?: string;
  matchedBy?: 'code' | 'mobile' | 'manual';
  matchedAt?: string;
}

/**
 * Deterministic Referral Matching Core Service (PART T1, T3.1):
 * Resolves referral attribution during patient registration or encounter booking.
 * Order of resolution:
 * 1. Referral Partner Code match
 * 2. Camp Slip Number match (within match window, default 30 days)
 * 3. Open Lead Mobile match
 * 4. Campaign Recipient Mobile match (within match window, default 30 days)
 */
export async function matchReferralCore(input: ReferralMatchInput): Promise<ReferralMatchResult> {
  const { hospitalId, patientId, encounterId, referralCode, patientMobile, campSlipNumber, actorId } = input;
  const now = new Date();
  const nowIso = now.toISOString();

  // Load match window days from hospital settings (default 30)
  const setting = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'marketing',
      },
    },
  });
  const settingsData = (setting?.value as Record<string, any>) || {};
  const matchWindowDays = Number(settingsData.referral_match_window_days ?? 30);
  const cutoffDate = new Date(now.getTime() - matchWindowDays * 24 * 60 * 60 * 1000);

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Partner Code Match
  // ───────────────────────────────────────────────────────────────────────────
  if (referralCode && referralCode.trim()) {
    const cleanCode = referralCode.trim().toUpperCase();

    // Query active referral partner with matching code in attributes
    const partner = await prisma.party.findFirst({
      where: {
        hospitalId,
        partyType: 'referral_partner',
        status: 'active',
      },
    });

    // Check expression match across parties for this hospital
    const matchedPartner = await prisma.$queryRaw<any[]>`
      SELECT id, code, name, attributes
      FROM parties
      WHERE hospital_id = ${hospitalId}::uuid
        AND party_type = 'referral_partner'
        AND status = 'active'
        AND UPPER(attributes->>'referral_code') = ${cleanCode}
      LIMIT 1
    `;

    if (matchedPartner && matchedPartner.length > 0) {
      const p = matchedPartner[0];
      const matchResult: ReferralMatchResult = {
        matched: true,
        type: 'partner',
        refId: p.id,
        code: cleanCode,
        name: p.name,
        matchedBy: 'code',
        matchedAt: nowIso,
      };

      // Update partner's last_referral_at
      const attrs = (p.attributes as Record<string, any>) || {};
      attrs.last_referral_at = nowIso;
      await prisma.party.update({
        where: { id: p.id },
        data: { attributes: attrs },
      });

      if (encounterId) {
        await applyReferralToEncounter(hospitalId, encounterId, matchResult, actorId);
      }

      return matchResult;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Camp Slip Match
  // ───────────────────────────────────────────────────────────────────────────
  const slipCandidate = campSlipNumber?.trim() || (referralCode?.trim().toUpperCase().startsWith('CS-') || referralCode?.trim().toUpperCase().startsWith('SLIP-') ? referralCode.trim() : null);

  if (slipCandidate) {
    // Search camps conducted within the match window that have this participant slip
    const camps = await prisma.healthCamp.findMany({
      where: {
        hospitalId,
        campDate: { gte: cutoffDate },
      },
      select: {
        id: true,
        campNo: true,
        campCode: true,
        name: true,
        participants: true,
      },
    });

    for (const c of camps) {
      const participants = Array.isArray(c.participants) ? (c.participants as any[]) : [];
      const pIndex = participants.findIndex(
        (p) => String(p.slip_number || '').toUpperCase() === slipCandidate.toUpperCase()
      );

      if (pIndex !== -1) {
        const participant = participants[pIndex];
        const matchResult: ReferralMatchResult = {
          matched: true,
          type: 'camp',
          refId: c.id,
          campId: c.id,
          code: c.campCode,
          name: c.name,
          matchedBy: 'code',
          matchedAt: nowIso,
        };

        // Mark participant converted in healthCamp
        participant.converted = true;
        participant.converted_encounter_id = encounterId ?? null;
        participant.converted_at = nowIso;
        participants[pIndex] = participant;

        await prisma.healthCamp.update({
          where: { id: c.id },
          data: { participants },
        });

        if (encounterId) {
          await applyReferralToEncounter(hospitalId, encounterId, matchResult, actorId);
        }

        return matchResult;
      }
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Open Lead Mobile Match
  // ───────────────────────────────────────────────────────────────────────────
  if (patientMobile && patientMobile.trim()) {
    const cleanMobile = patientMobile.trim();

    const openLead = await prisma.lead.findFirst({
      where: {
        hospitalId,
        mobile: cleanMobile,
        status: {
          in: ['new', 'contacted', 'interested', 'appointment_requested', 'appointment_booked'],
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (openLead) {
      const matchResult: ReferralMatchResult = {
        matched: true,
        type: 'lead',
        refId: openLead.id,
        leadId: openLead.id,
        code: openLead.leadNo,
        name: openLead.name,
        matchedBy: 'mobile',
        matchedAt: nowIso,
      };

      // Transition lead to visited / converted
      await prisma.lead.update({
        where: { id: openLead.id },
        data: {
          status: 'visited',
          matchedPatientId: patientId,
          matchedEncounterId: encounterId ?? null,
        },
      });

      if (encounterId) {
        await applyReferralToEncounter(hospitalId, encounterId, matchResult, actorId);
      }

      return matchResult;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Campaign Attribution Match
    // ─────────────────────────────────────────────────────────────────────────
    // Check if patient's mobile or ID was included in a campaign within match window
    const recentCampaigns = await prisma.campaign.findMany({
      where: {
        hospitalId,
        status: { in: ['sent', 'scheduled'] },
        updatedAt: { gte: cutoffDate },
      },
      select: {
        id: true,
        campaignNo: true,
        name: true,
        recipientRefs: true,
        recipients: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    for (const camp of recentCampaigns) {
      const isIdMatch = camp.recipients.includes(patientId);
      const refs = Array.isArray(camp.recipientRefs) ? (camp.recipientRefs as any[]) : [];
      const isMobileMatch = refs.some((r) => r.mobile === cleanMobile);

      if (isIdMatch || isMobileMatch) {
        const matchResult: ReferralMatchResult = {
          matched: true,
          type: 'campaign',
          refId: camp.id,
          campaignId: camp.id,
          code: camp.campaignNo,
          name: camp.name,
          matchedBy: 'mobile',
          matchedAt: nowIso,
        };

        if (encounterId) {
          await applyReferralToEncounter(hospitalId, encounterId, matchResult, actorId);
        }

        return matchResult;
      }
    }
  }

  return { matched: false };
}

/**
 * Applies structured referral JSON onto an encounter and audits the attribution.
 */
export async function applyReferralToEncounter(
  hospitalId: string,
  encounterId: string,
  referralData: ReferralMatchResult,
  actorId?: string,
): Promise<void> {
  const referralPayload = {
    type: referralData.type ?? 'self',
    ref_id: referralData.refId ?? null,
    code: referralData.code ?? null,
    name: referralData.name ?? null,
    camp_id: referralData.campId ?? null,
    lead_id: referralData.leadId ?? null,
    campaign_id: referralData.campaignId ?? null,
    matched_by: referralData.matchedBy ?? 'manual',
    matched_at: referralData.matchedAt ?? new Date().toISOString(),
  };

  await prisma.encounter.update({
    where: { id: encounterId },
    data: { referral: referralPayload },
  });

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'marketing.referral.matched',
    module: 'marketing',
    entityId: encounterId,
    newValues: referralPayload,
  });
}

/**
 * Manual referral link executed by Reception staff upon resolving a referral_correction task.
 */
export async function manuallyLinkReferral(
  hospitalId: string,
  encounterId: string,
  linkData: {
    type: 'partner' | 'camp' | 'lead' | 'campaign';
    refId: string;
    code?: string;
    name?: string;
  },
  actorId: string,
): Promise<void> {
  const result: ReferralMatchResult = {
    matched: true,
    type: linkData.type,
    refId: linkData.refId,
    code: linkData.code,
    name: linkData.name,
    campId: linkData.type === 'camp' ? linkData.refId : undefined,
    leadId: linkData.type === 'lead' ? linkData.refId : undefined,
    campaignId: linkData.type === 'campaign' ? linkData.refId : undefined,
    matchedBy: 'manual',
    matchedAt: new Date().toISOString(),
  };

  await applyReferralToEncounter(hospitalId, encounterId, result, actorId);
}
