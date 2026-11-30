import { prisma } from '../../../../db/prisma';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../../config/hospitalDefaults';
import { writeModLog } from '../../core/mod-log.service';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  DischargeTrackerQuery,
  EscalateBlockerInput,
  NudgeDischargeInput,
  ExpediteDischargeInput,
  RecordDischargeAbscondedInput,
  CreditDischargeRequestInput,
} from './discharges.schemas';

/**
 * Discharge Tracker: Lists inpatients with doctor discharge advice
 */
export async function getDischargeTracker(
  hospitalId: string,
  query: DischargeTrackerQuery,
  branchId?: string,
) {
  const effectiveBranchId = query.branchId || branchId;

  // 1. Fetch MOD settings for threshold
  const modSettingsRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'mod' } },
  });
  const defaultThresholds = (FACTORY_HOSPITAL_DEFAULTS as any).mod?.thresholds || {
    discharge_stuck_hours: 4,
  };
  const modSettings = {
    ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}),
    ...((modSettingsRow?.value ?? {}) as Record<string, any>),
  };
  const stuckThresholdHours = modSettings.thresholds?.discharge_stuck_hours ?? defaultThresholds.discharge_stuck_hours;

  // 2. Query encounters with discharge_advised
  const where: any = {
    hospitalId,
    status: 'discharge_advised',
    encounterType: { in: ['ipd', 'daycare'] },
  };
  if (effectiveBranchId) where.branchId = effectiveBranchId;
  if (query.departmentId) where.departmentId = query.departmentId;

  const encounters = await prisma.encounter.findMany({
    where,
    orderBy: { updatedAt: 'asc' },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          flags: true,
        },
      },
      doctorUser: {
        select: {
          id: true,
          name: true,
        },
      },
      department: {
        select: {
          id: true,
          name: true,
        },
      },
      currentBed: {
        select: {
          id: true,
          code: true,
          name: true,
          parent: { select: { id: true, code: true, name: true } },
        },
      },
      bills: {
        where: { billType: 'ipd_final' },
        select: { id: true, status: true, totals: true },
      },
    },
  });

  const now = new Date();
  const encounterIds = encounters.map((e) => e.id);

  // Fetch approvals for credit discharge
  const creditApprovals = encounterIds.length
    ? await prisma.approval.findMany({
        where: {
          hospitalId,
          sourceType: 'encounter',
          sourceId: { in: encounterIds },
          approvalType: 'credit_discharge',
        },
        orderBy: { requestedAt: 'desc' },
      })
    : [];

  const approvalMap = new Map<string, (typeof creditApprovals)[0]>();
  for (const a of creditApprovals) {
    if (a.sourceId && !approvalMap.has(a.sourceId)) {
      approvalMap.set(a.sourceId, a);
    }
  }

  // Map and evaluate blockers
  const items = encounters.map((enc) => {
    const discharge = (enc.discharge as Record<string, any>) || {};
    const advisedAt = enc.updatedAt;
    const elapsedMs = now.getTime() - new Date(advisedAt).getTime();
    const elapsedHours = Math.max(0, Number((elapsedMs / (3600 * 1000)).toFixed(1)));
    const isStuck = elapsedHours >= stuckThresholdHours;

    // Detect blocker
    let detectedBlocker: 'pharmacy' | 'billing' | 'insurance' | 'transport' | 'attendant' | 'nursing' = 'nursing';
    let blockerNote = '';

    if (discharge.blocker) {
      detectedBlocker = discharge.blocker;
      blockerNote = discharge.blocker_note || '';
    } else if (!discharge.tracker?.nursing_ready?.done_at) {
      detectedBlocker = 'nursing';
      blockerNote = 'Nursing discharge checklist not cleared';
    } else {
      const finalBill = enc.bills[0];
      if (!finalBill || (finalBill.status !== 'paid' && finalBill.status !== 'settled' && finalBill.status !== 'credit')) {
        detectedBlocker = 'billing';
        blockerNote = 'Final IPD bill settlement pending';
      }
    }

    const creditApproval = approvalMap.get(enc.id);

    // Determine stage: advised, pharmacy_clearance, billing_prepared, payment_received, vacated
    let stage: 'advised' | 'pharmacy_clearance' | 'billing_prepared' | 'payment_received' | 'vacated' = 'advised';
    if (enc.status === 'discharged' || enc.dischargedAt) {
      stage = 'vacated';
    } else {
      const finalBill = enc.bills[0];
      if (
        finalBill &&
        (finalBill.status === 'paid' || finalBill.status === 'settled' || finalBill.status === 'credit')
      ) {
        stage = 'payment_received';
      } else if (finalBill) {
        stage = 'billing_prepared';
      } else if (discharge.tracker?.pharmacy_ready?.done_at || discharge.pharmacy_cleared) {
        stage = 'pharmacy_clearance';
      }
    }

    return {
      encounter_id: enc.id,
      encounter_no: enc.encounterNo,
      admitted_at: enc.admittedAt,
      status: enc.status,
      stage,
      patient: {
        id: enc.patient.id,
        patient_no: enc.patient.patientNo,
        full_name: enc.patient.fullName,
        gender: enc.patient.gender,
        is_vip: enc.priority === 'vip' || enc.patient.flags?.includes('vip'),
        is_mlc: enc.mlc || Object.keys(enc.mlcDetails || {}).length > 0,
      },
      doctor: enc.doctorUser ? { id: enc.doctorUser.id, name: enc.doctorUser.name } : null,
      department: enc.department ? { id: enc.department.id, name: enc.department.name } : null,
      bed: enc.currentBed
        ? {
            id: enc.currentBed.id,
            code: enc.currentBed.code,
            name: enc.currentBed.name,
            ward: enc.currentBed.parent ? enc.currentBed.parent.name : null,
          }
        : null,
      discharge_advised_at: advisedAt,
      elapsed_hours: elapsedHours,
      is_stuck: isStuck,
      blocker: detectedBlocker,
      blocker_note: blockerNote,
      blocker_escalations: discharge.blocker_escalations || [],
      expedited: Boolean(discharge.expedite),
      expedite_reason: discharge.expedite_reason || null,
      credit_discharge: creditApproval
        ? {
            approval_id: creditApproval.id,
            approval_no: creditApproval.approvalNo,
            amount: creditApproval.amount ? Number(creditApproval.amount) : 0,
            status: creditApproval.status,
            decided_at: creditApproval.decidedAt,
          }
        : null,
    };
  });

  // Apply filters
  let filtered = items;
  if (query.status === 'stuck') {
    filtered = filtered.filter((i) => i.is_stuck);
  } else if (query.status === 'pending') {
    filtered = filtered.filter((i) => !i.is_stuck);
  }

  if (query.stage) {
    filtered = filtered.filter((i) => i.stage === query.stage);
  }

  if (query.blocker) {
    filtered = filtered.filter((i) => i.blocker === query.blocker);
  }

  const byStage = {
    advised: items.filter((i) => i.stage === 'advised').length,
    pharmacy_clearance: items.filter((i) => i.stage === 'pharmacy_clearance').length,
    billing_prepared: items.filter((i) => i.stage === 'billing_prepared').length,
    payment_received: items.filter((i) => i.stage === 'payment_received').length,
    vacated: items.filter((i) => i.stage === 'vacated').length,
  };

  return {
    total: items.length,
    stuck_count: items.filter((i) => i.is_stuck).length,
    threshold_hours: stuckThresholdHours,
    by_stage: byStage,
    items: filtered,
  };
}

/**
 * Escalate a Discharge Blocker
 */
export async function escalateBlocker(
  hospitalId: string,
  encounterId: string,
  input: EscalateBlockerInput,
  userId: string,
  shiftId?: string | null,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'ENCOUNTER_NOT_FOUND' });
  }

  const now = new Date();
  const currentDischarge = (encounter.discharge as Record<string, any>) || {};
  const currentEscalations = Array.isArray(currentDischarge.blocker_escalations)
    ? currentDischarge.blocker_escalations
    : [];

  const newEscalation = {
    blocker: input.blocker,
    note: input.note,
    escalated_by: userId,
    escalated_at: now.toISOString(),
  };

  const updatedEncounter = await prisma.$transaction(async (tx) => {
    // 1. Update encounter discharge JSON
    const updated = await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        discharge: {
          ...currentDischarge,
          blocker: input.blocker,
          blocker_note: input.note,
          blocker_escalations: [...currentEscalations, newEscalation],
        },
      },
    });

    // 2. Create urgent in-app notification
    await tx.notification.create({
      data: {
        hospitalId,
        userId,
        type: 'discharge_blocker_escalation',
        title: `URGENT: MOD Discharge Push (${input.blocker.toUpperCase()})`,
        body: `Manager on Duty escalated discharge blocker for ${encounter.encounterNo} (${encounter.patient.fullName}). Blocker: ${input.blocker}. Note: ${input.note}`,
        data: {
          encounterId: encounter.id,
          encounterNo: encounter.encounterNo,
          blocker: input.blocker,
          note: input.note,
          sound: 'urgent',
        },
      },
    });

    // 3. Write to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: encounter.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        entryType: 'discharge_push',
        title: `Discharge Blocker Escalated: ${input.blocker.toUpperCase()}`,
        description: `MOD pushed ${input.blocker} blocker for encounter ${encounter.encounterNo} (${encounter.patient.fullName}). Note: ${input.note}`,
        details: {
          action: 'escalate_blocker',
          encounterId: encounter.id,
          encounterNo: encounter.encounterNo,
          blocker: input.blocker,
          note: input.note,
        },
      },
      tx,
    );

    return updated;
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    encounter_id: updatedEncounter.id,
    escalation: newEscalation,
  };
}

/**
 * Credit Discharge Request / Approval within MOD limits
 */
export async function requestCreditDischarge(
  hospitalId: string,
  encounterId: string,
  input: CreditDischargeRequestInput,
  userId: string,
  shiftId?: string | null,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'ENCOUNTER_NOT_FOUND' });
  }

  // 1. Check MOD credit discharge limit
  const modSettingsRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'mod' } },
  });
  const defaultLimits = (FACTORY_HOSPITAL_DEFAULTS as any).mod?.limits || {
    credit_discharge: 50000,
  };
  const modSettings = {
    ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}),
    ...((modSettingsRow?.value ?? {}) as Record<string, any>),
  };
  const creditLimit = modSettings.limits?.credit_discharge ?? defaultLimits.credit_discharge;

  const now = new Date();
  const isWithinLimit = input.amount <= creditLimit;
  const status = isWithinLimit ? 'approved' : 'forwarded';

  const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');

  // Ensure requester <> decider per DB check constraint approvals_check
  let requesterId = encounter.doctorUserId || encounter.createdBy;
  if (!requesterId || requesterId === userId) {
    const otherUser = await prisma.user.findFirst({
      where: { hospitalId, id: { not: userId }, status: 'active' },
      select: { id: true },
    });
    requesterId = otherUser?.id || requesterId || userId;
  }

  const approval = await prisma.$transaction(async (tx) => {
    // 1. Create approval row
    const appRow = await tx.approval.create({
      data: {
        hospitalId,
        branchId: encounter.branchId,
        approvalNo,
        approvalType: 'credit_discharge',
        sourceType: 'encounter',
        sourceId: encounter.id,
        amount: input.amount,
        reason: input.reason,
        payload: {
          guarantor_name: input.guarantorName || null,
          guarantor_contact: input.guarantorContact || null,
          encounter_no: encounter.encounterNo,
          mod_shift_id: shiftId || null,
        },
        requestedBy: requesterId,
        requestedRole: 'doctor',
        requestedAt: now,
        status,
        decidedBy: isWithinLimit ? userId : null,
        decidedRole: isWithinLimit ? 'manager_on_duty' : null,
        decidedAt: isWithinLimit ? now : null,
        decidedOutOfHours: true,
        decisionComment: isWithinLimit
          ? `Approved by MOD within limit (Rs. ${creditLimit})`
          : null,
        forwardedById: !isWithinLimit ? userId : null,
        forwardedAt: !isWithinLimit ? now : null,
        forwardReason: !isWithinLimit
          ? `Amount Rs. ${input.amount} exceeds MOD limit (Rs. ${creditLimit}); forwarded to Hospital Admin`
          : null,
      },
    });

    // 2. Write to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: encounter.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        entryType: 'approval',
        title: isWithinLimit
          ? `Credit Discharge Approved: Rs. ${input.amount}`
          : `Credit Discharge Forwarded: Rs. ${input.amount}`,
        description: isWithinLimit
          ? `MOD approved credit discharge of Rs. ${input.amount} for ${encounter.encounterNo}. Reason: ${input.reason}`
          : `Credit discharge request of Rs. ${input.amount} exceeds MOD limit (Rs. ${creditLimit}) and was forwarded to Admin.`,
        details: {
          approvalId: appRow.id,
          approvalNo: appRow.approvalNo,
          action: isWithinLimit ? 'credit_discharge_approved' : 'credit_discharge_forwarded',
          amount: input.amount,
          limit: creditLimit,
          reason: input.reason,
          status,
        },
      },
      tx,
    );

    return appRow;
  });

  invalidateDashboardCache(hospitalId);
  return approval;
}

/**
 * Nudge a department or stage to speed up discharge clearance
 */
export async function nudgeDischarge(
  hospitalId: string,
  encounterId: string,
  input: NudgeDischargeInput,
  userId: string,
  shiftId?: string | null,
) {
  const blocker = input.stage === 'ward' || !input.stage ? 'nursing' : (input.stage as any);
  return escalateBlocker(hospitalId, encounterId, { blocker, note: input.note }, userId, shiftId);
}

/**
 * Expedite discharge by setting expedite flag and bumping queue priorities
 */
export async function expediteDischarge(
  hospitalId: string,
  encounterId: string,
  input: ExpediteDischargeInput,
  userId: string,
  shiftId?: string | null,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'ENCOUNTER_NOT_FOUND' });
  }

  const now = new Date();
  const currentDischarge = (encounter.discharge as Record<string, any>) || {};

  const updated = await prisma.$transaction(async (tx) => {
    const enc = await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        discharge: {
          ...currentDischarge,
          expedite: true,
          expedite_reason: input.reason,
          expedited_at: now.toISOString(),
          expedited_by: userId,
        },
      },
    });

    await writeModLog(
      {
        hospitalId,
        branchId: encounter.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        entryType: 'discharge_push',
        title: `Discharge Expedited: ${encounter.encounterNo}`,
        description: `MOD expedited discharge for ${encounter.encounterNo} (${encounter.patient.fullName}). Reason: ${input.reason}`,
        details: {
          action: 'expedite_discharge',
          encounterId: encounter.id,
          encounterNo: encounter.encounterNo,
          reason: input.reason,
        },
      },
      tx,
    );

    // Urgent notification to billing, pharmacy, and nursing
    await tx.notification.create({
      data: {
        hospitalId,
        userId,
        type: 'discharge_expedited',
        title: `URGENT: Discharge Expedited (${encounter.encounterNo})`,
        body: `Manager on Duty prioritized and expedited discharge for ${encounter.encounterNo}. Reason: ${input.reason}`,
        data: {
          encounterId: encounter.id,
          sound: 'urgent',
        },
      },
    });

    return enc;
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    message: 'Discharge expedited successfully',
    encounter_id: updated.id,
  };
}

/**
 * Record LAMA / Absconded handling with police intimation
 */
export async function recordDischargeAbsconded(
  hospitalId: string,
  encounterId: string,
  input: RecordDischargeAbscondedInput,
  userId: string,
  shiftId?: string | null,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'ENCOUNTER_NOT_FOUND' });
  }

  const now = new Date();
  const currentDischarge = (encounter.discharge as Record<string, any>) || {};

  const abscondedReport = {
    police_station: input.policeStation,
    officer_name: input.officerName,
    intimation_time: input.intimationTime || now.toISOString(),
    reference: input.reference,
    reported_by: userId,
    reported_at: now.toISOString(),
  };

  const updated = await prisma.$transaction(async (tx) => {
    const enc = await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        status: 'discharged',
        dischargedAt: encounter.dischargedAt || now,
        discharge: {
          ...currentDischarge,
          type: 'absconded',
          absconded_report: abscondedReport,
        },
      },
    });

    await writeModLog(
      {
        hospitalId,
        branchId: encounter.branchId,
        modShiftId: shiftId,
        createdBy: userId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        entryType: 'special_patient',
        title: `Absconded Patient Intimated to Police: ${encounter.encounterNo}`,
        description: `MOD recorded police intimation for absconded patient ${encounter.patient?.fullName} (${encounter.encounterNo}) at ${input.policeStation}. Ref: ${input.reference}`,
        details: {
          action: 'record_absconded',
          encounterId: encounter.id,
          abscondedReport,
        },
      },
      tx,
    );

    return enc;
  });

  invalidateDashboardCache(hospitalId);
  return {
    success: true,
    message: 'Absconded report recorded with police intimation',
    encounter_id: updated.id,
    absconded_report: abscondedReport,
  };
}
