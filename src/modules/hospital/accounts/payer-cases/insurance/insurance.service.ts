import { prisma } from '../../../../../db/prisma';
import { Prisma } from '@prisma/client';
import { audit } from '../../../../../utils/audit';
import { DecimalHelper } from '../../common/decimalHelper';
import { getNextSequenceNumber } from '../../../common/numbering';

export interface ActorContext {
  sub: string;
  role: string;
  subRole?: string;
  branchId?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Case Creation & Listing
// ─────────────────────────────────────────────────────────────────────────────

export async function createInsuranceCase(
  hospitalId: string,
  input: {
    encounterId: string;
    patientId: string;
    payerPartyId: string;
    tpaPartyId?: string;
    policy: Record<string, any>;
    estimateAmount?: number;
  },
  actorId: string
) {
  // Validate encounter & patient exist
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: input.encounterId, hospitalId },
  });

  const patient = await prisma.patient.findFirstOrThrow({
    where: { id: input.patientId, hospitalId },
  });

  // Verify payer party
  const payerParty = await prisma.party.findFirstOrThrow({
    where: { id: input.payerPartyId, hospitalId, partyType: { in: ['insurer', 'tpa'] } },
  });

  const caseNo = await getNextSequenceNumber(hospitalId, 'payer_case');

  return prisma.$transaction(async (tx) => {
    // 1. Create payer case
    const payerCase = await tx.payerCase.create({
      data: {
        hospitalId,
        caseNo,
        caseType: 'insurance',
        encounterId: encounter.id,
        patientId: patient.id,
        payerPartyId: payerParty.id,
        tpaPartyId: input.tpaPartyId || null,
        policy: input.policy,
        status: 'new',
        eligibility: 'pending',
        estimateAmount: input.estimateAmount || null,
        events: [
          {
            type: 'case_created',
            at: new Date().toISOString(),
            by: actorId,
            details: 'Insurance desk opened TPA case',
          },
        ],
        createdBy: actorId,
      },
      include: {
        payerParty: true,
        tpaParty: true,
        patient: true,
        encounter: true,
      },
    });

    // 2. Synchronize encounter payer fields
    await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        payerType: 'insurance',
        payerPartyId: payerParty.id,
        payerCaseId: payerCase.id,
        payerStatus: 'pending',
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.accounts.insurance_case_created',
      module: 'billing',
      entityId: payerCase.id,
      newValues: {
        caseNo: payerCase.caseNo,
        encounterId: encounter.id,
        patientId: patient.id,
        payerPartyId: payerParty.id,
      },
    });

    return payerCase;
  });
}

export async function listInsuranceCases(
  hospitalId: string,
  query: {
    status?: string;
    tpaId?: string;
    payerPartyId?: string;
    search?: string;
    page: number;
    limit: number;
  }
) {
  const where: Prisma.PayerCaseWhereInput = {
    hospitalId,
    caseType: 'insurance',
  };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  if (query.tpaId) {
    where.tpaPartyId = query.tpaId;
  }

  if (query.payerPartyId) {
    where.payerPartyId = query.payerPartyId;
  }

  if (query.search) {
    where.OR = [
      { caseNo: { contains: query.search, mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search, mode: 'insensitive' } } },
      { encounter: { encounterNo: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.payerCase.count({ where }),
    prisma.payerCase.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true } },
        encounter: { select: { id: true, encounterNo: true, encounterType: true, status: true, createdAt: true } },
        payerParty: { select: { id: true, name: true, code: true } },
        tpaParty: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function getInsuranceCaseById(hospitalId: string, id: string) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({
    where: { id, hospitalId },
    include: {
      patient: true,
      encounter: {
        include: {
          currentBed: true,
          charges: true,
          bills: true,
        },
      },
      payerParty: true,
      tpaParty: true,
      writeOffApproval: true,
    },
  });

  // Calculate live charges & enhancement alert
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'accounts' } },
  });
  const accountsConfig = (setting?.value as Record<string, any>) || {};
  const alertPercent = Number(accountsConfig.enhancement_alert_percent ?? 80);

  const charges = payerCase.encounter.charges;
  const currentGross = charges.reduce((sum, c) => DecimalHelper.toNumber(DecimalHelper.add(sum, Number(c.gross))), 0);
  const currentNet = charges.reduce((sum, c) => DecimalHelper.toNumber(DecimalHelper.add(sum, Number(c.net))), 0);

  const approvedCurrent = Number(payerCase.approvedCurrent || payerCase.approvedInitial || 0);

  let isEnhancementRequired = false;
  let chargeVsApprovedPercent = 0;

  if (approvedCurrent > 0) {
    chargeVsApprovedPercent = Number(((currentNet / approvedCurrent) * 100).toFixed(1));
    if (chargeVsApprovedPercent >= alertPercent) {
      isEnhancementRequired = true;
    }
  }

  return {
    ...payerCase,
    financialMetrics: {
      currentGross,
      currentNet,
      approvedCurrent,
      chargeVsApprovedPercent,
      isEnhancementRequired,
      enhancementThresholdPercent: alertPercent,
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Pre-Authorization & Enhancements Lifecycle
// ─────────────────────────────────────────────────────────────────────────────

export async function checkEligibility(
  hospitalId: string,
  id: string,
  input: {
    eligibility: 'eligible' | 'not_eligible';
    notes?: string;
    sumInsuredAvailable?: number;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'eligibility_checked',
      at: new Date().toISOString(),
      by: actorId,
      result: input.eligibility,
      notes: input.notes,
    },
  ];

  const newStatus = input.eligibility === 'eligible' ? 'verified' : 'not_eligible';

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      eligibility: input.eligibility,
      status: newStatus,
      events: updatedEvents,
      policy: {
        ...((payerCase.policy as Record<string, any>) || {}),
        sumInsuredAvailable: input.sumInsuredAvailable,
        eligibilityNotes: input.notes,
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.eligibility_checked',
    module: 'billing',
    entityId: id,
    newValues: { eligibility: input.eligibility },
  });

  return updated;
}

export async function requestPreauth(
  hospitalId: string,
  id: string,
  input: {
    requestedAmount: number;
    provisionalDiagnosis: string;
    plannedProcedure?: string;
    roomCategory?: string;
    documents?: string[];
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const eventPayload = {
    type: 'preauth_requested',
    at: new Date().toISOString(),
    by: actorId,
    requestedAmount: input.requestedAmount,
    diagnosis: input.provisionalDiagnosis,
    procedure: input.plannedProcedure,
    documentsCount: input.documents?.length || 0,
  };

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'preauth_submitted',
      estimateAmount: input.requestedAmount,
      events: [...((payerCase.events as any[]) || []), eventPayload],
      conditions: {
        ...((payerCase.conditions as Record<string, any>) || {}),
        provisionalDiagnosis: input.provisionalDiagnosis,
        plannedProcedure: input.plannedProcedure,
        roomCategory: input.roomCategory,
        preauthDocuments: input.documents || [],
      },
    },
  });

  await prisma.encounter.update({
    where: { id: payerCase.encounterId },
    data: { payerStatus: 'pending' },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.preauth_requested',
    module: 'billing',
    entityId: id,
    newValues: { requestedAmount: input.requestedAmount },
  });

  return updated;
}

export async function recordPreauthDecision(
  hospitalId: string,
  id: string,
  input: {
    decision: 'approved' | 'rejected';
    approvedAmount?: number;
    authorizationNo?: string;
    conditions?: string;
    rejectionReason?: string;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const isApproved = input.decision === 'approved';
  const newStatus = isApproved ? 'approved' : 'rejected';
  const approvedAmt = isApproved ? input.approvedAmount || 0 : 0;

  const eventPayload = {
    type: isApproved ? 'preauth_approved' : 'preauth_rejected',
    at: new Date().toISOString(),
    by: actorId,
    decision: input.decision,
    approvedAmount: approvedAmt,
    authorizationNo: input.authorizationNo,
    reason: input.rejectionReason,
  };

  return prisma.$transaction(async (tx) => {
    const updatedCase = await tx.payerCase.update({
      where: { id },
      data: {
        status: newStatus,
        approvedInitial: isApproved ? approvedAmt : null,
        approvedCurrent: isApproved ? approvedAmt : null,
        events: [...((payerCase.events as any[]) || []), eventPayload],
        conditions: {
          ...((payerCase.conditions as Record<string, any>) || {}),
          initialAuthNo: input.authorizationNo,
          conditionsText: input.conditions,
          rejectionReason: input.rejectionReason,
        },
      },
    });

    await tx.encounter.update({
      where: { id: payerCase.encounterId },
      data: {
        payerStatus: isApproved ? 'approved' : 'rejected',
        approvedAmount: isApproved ? approvedAmt : 0,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: `hospital.accounts.preauth_${input.decision}`,
      module: 'billing',
      entityId: id,
      newValues: {
        decision: input.decision,
        approvedAmount: approvedAmt,
        authNo: input.authorizationNo,
      },
    });

    return updatedCase;
  });
}

export async function requestEnhancement(
  hospitalId: string,
  id: string,
  input: {
    requestedAmount: number;
    additionalReason: string;
    justification?: string;
    currentChargesTotal?: number;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const eventPayload = {
    type: 'enhancement_requested',
    at: new Date().toISOString(),
    by: actorId,
    requestedAmount: input.requestedAmount,
    reason: input.additionalReason,
    justification: input.justification,
    currentChargesTotal: input.currentChargesTotal,
  };

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'enhancement_requested',
      events: [...((payerCase.events as any[]) || []), eventPayload],
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.enhancement_requested',
    module: 'billing',
    entityId: id,
    newValues: { requestedAmount: input.requestedAmount },
  });

  return updated;
}

export async function recordEnhancementDecision(
  hospitalId: string,
  id: string,
  input: {
    decision: 'approved' | 'rejected';
    approvedCurrent?: number;
    authorizationNo?: string;
    rejectionReason?: string;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const isApproved = input.decision === 'approved';
  const newStatus = isApproved ? 'enhanced' : 'approved';
  const newApprovedCurrent = isApproved ? input.approvedCurrent || payerCase.approvedCurrent : payerCase.approvedCurrent;

  const eventPayload = {
    type: isApproved ? 'enhancement_approved' : 'enhancement_rejected',
    at: new Date().toISOString(),
    by: actorId,
    decision: input.decision,
    newApprovedCurrent,
    authNo: input.authorizationNo,
    reason: input.rejectionReason,
  };

  return prisma.$transaction(async (tx) => {
    const updatedCase = await tx.payerCase.update({
      where: { id },
      data: {
        status: newStatus,
        approvedCurrent: newApprovedCurrent,
        events: [...((payerCase.events as any[]) || []), eventPayload],
      },
    });

    if (isApproved && input.approvedCurrent) {
      await tx.encounter.update({
        where: { id: payerCase.encounterId },
        data: {
          approvedAmount: input.approvedCurrent,
        },
      });
    }

    await audit({
      userId: actorId,
      hospitalId,
      action: `hospital.accounts.enhancement_${input.decision}`,
      module: 'billing',
      entityId: id,
      newValues: {
        decision: input.decision,
        approvedCurrent: newApprovedCurrent,
      },
    });

    return updatedCase;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Query Management
// ─────────────────────────────────────────────────────────────────────────────

export async function recordPayerQuery(
  hospitalId: string,
  id: string,
  input: {
    queryText: string;
    deadline?: string;
    targetRole: 'doctor' | 'accounts';
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const queryId = `QRY-${Date.now()}`;
  const queryItem = {
    queryId,
    text: input.queryText,
    targetRole: input.targetRole,
    deadline: input.deadline || null,
    raisedAt: new Date().toISOString(),
    raisedBy: actorId,
    status: 'open',
  };

  const conditions = (payerCase.conditions as Record<string, any>) || {};
  const queries = Array.isArray(conditions.queries) ? conditions.queries : [];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'query_raised',
      conditions: {
        ...conditions,
        queries: [...queries, queryItem],
      },
      events: [
        ...((payerCase.events as any[]) || []),
        {
          type: 'query_received',
          at: new Date().toISOString(),
          by: actorId,
          queryId,
          text: input.queryText,
          targetRole: input.targetRole,
        },
      ],
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.payer_query_recorded',
    module: 'billing',
    entityId: id,
    newValues: { queryId, targetRole: input.targetRole },
  });

  return updated;
}

export async function respondToPayerQuery(
  hospitalId: string,
  id: string,
  input: {
    responseText: string;
    supportingDocuments?: string[];
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const conditions = (payerCase.conditions as Record<string, any>) || {};
  const queries = Array.isArray(conditions.queries) ? conditions.queries : [];

  // Update open queries to answered
  const updatedQueries = queries.map((q: any) =>
    q.status === 'open'
      ? {
          ...q,
          status: 'answered',
          response: input.responseText,
          answeredAt: new Date().toISOString(),
          answeredBy: actorId,
          documents: input.supportingDocuments || [],
        }
      : q
  );

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'query_answered',
      conditions: {
        ...conditions,
        queries: updatedQueries,
      },
      events: [
        ...((payerCase.events as any[]) || []),
        {
          type: 'query_answered',
          at: new Date().toISOString(),
          by: actorId,
          response: input.responseText,
        },
      ],
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.payer_query_answered',
    module: 'billing',
    entityId: id,
    newValues: { response: input.responseText },
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Discharge Approval & Claim Dispatch
// ─────────────────────────────────────────────────────────────────────────────

export async function approveDischarge(
  hospitalId: string,
  id: string,
  input: {
    approvedFinal: number;
    finalAuthLetterNo: string;
    deductions?: Array<{ reason: string; amount: number }>;
    coPayAmount?: number;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const eventPayload = {
    type: 'discharge_approved',
    at: new Date().toISOString(),
    by: actorId,
    approvedFinal: input.approvedFinal,
    authLetterNo: input.finalAuthLetterNo,
    deductionsTotal: (input.deductions || []).reduce((s, d) => s + d.amount, 0),
    coPay: input.coPayAmount || 0,
  };

  return prisma.$transaction(async (tx) => {
    const updatedCase = await tx.payerCase.update({
      where: { id },
      data: {
        status: 'final_approved',
        approvedFinal: input.approvedFinal,
        deductions: input.deductions || [],
        conditions: {
          ...((payerCase.conditions as Record<string, any>) || {}),
          finalAuthLetterNo: input.finalAuthLetterNo,
          patientCoPay: input.coPayAmount || 0,
        },
        events: [...((payerCase.events as any[]) || []), eventPayload],
      },
    });

    await tx.encounter.update({
      where: { id: payerCase.encounterId },
      data: {
        payerStatus: 'final_approved',
        approvedAmount: input.approvedFinal,
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.accounts.discharge_approved',
      module: 'billing',
      entityId: id,
      newValues: {
        approvedFinal: input.approvedFinal,
        authLetterNo: input.finalAuthLetterNo,
      },
    });

    return updatedCase;
  });
}

export async function recordClaimDispatch(
  hospitalId: string,
  id: string,
  input: {
    mode: 'portal' | 'courier' | 'physical' | 'email';
    portalSubmissionId?: string;
    courierName?: string;
    consignmentNo?: string;
    dispatchDate: string;
    claimAmount: number;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({ where: { id, hospitalId } });

  const claimData = {
    ...input,
    dispatchedAt: new Date().toISOString(),
    dispatchedBy: actorId,
  };

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'claim_submitted',
      claim: claimData,
      events: [
        ...((payerCase.events as any[]) || []),
        {
          type: 'claim_dispatched',
          at: new Date().toISOString(),
          by: actorId,
          mode: input.mode,
          claimAmount: input.claimAmount,
        },
      ],
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.accounts.claim_dispatched',
    module: 'billing',
    entityId: id,
    newValues: {
      mode: input.mode,
      claimAmount: input.claimAmount,
    },
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Settlement Advice & Deductions Write-Off
// ─────────────────────────────────────────────────────────────────────────────

export async function recordSettlement(
  hospitalId: string,
  id: string,
  input: {
    settlementDate: string;
    claimedAmount: number;
    settledAmount: number;
    tdsDeducted: number;
    deductions: Array<{ reason: string; amount: number }>;
    bankAccountCode: string;
    paymentRef: string;
    notes?: string;
  },
  actorId: string
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({
    where: { id, hospitalId },
    include: { encounter: true, patient: true },
  });

  const nextPayNo = await getNextSequenceNumber(hospitalId, 'receipt');

  return prisma.$transaction(async (tx) => {
    // 1. Create Payment of type 'payer_receipt'
    const payment = await tx.payment.create({
      data: {
        hospitalId,
        paymentNo: nextPayNo,
        paymentType: 'payer_receipt',
        patientId: payerCase.patientId,
        encounterId: payerCase.encounterId,
        payerCaseId: payerCase.id,
        amount: input.settledAmount,
        tdsAmount: input.tdsDeducted,
        businessDate: new Date(input.settlementDate),
        splits: [
          {
            mode: 'bank_transfer',
            amount: input.settledAmount,
            bankAccountCode: input.bankAccountCode,
            reference: input.paymentRef,
            tdsDeducted: input.tdsDeducted,
            status: 'done',
          },
        ],
        cashAmount: 0,
        status: 'done',
        remarks: `TPA Settlement for Case ${payerCase.caseNo}: Settled Rs. ${input.settledAmount}, TDS Rs. ${input.tdsDeducted}`,
        createdBy: actorId,
      },
    });

    // 2. Compute deductions / short settlement
    const deductionsTotal = input.deductions.reduce((sum, d) => sum + d.amount, 0);

    const settlementData = {
      ...input,
      paymentId: payment.id,
      paymentNo: payment.paymentNo,
      settledAt: new Date().toISOString(),
      settledBy: actorId,
      deductionsTotal,
    };

    // 3. Update PayerCase
    const updatedCase = await tx.payerCase.update({
      where: { id },
      data: {
        status: 'settled',
        settlement: settlementData,
        closedAt: new Date(),
        events: [
          ...((payerCase.events as any[]) || []),
          {
            type: 'settlement_recorded',
            at: new Date().toISOString(),
            by: actorId,
            settledAmount: input.settledAmount,
            tdsDeducted: input.tdsDeducted,
            deductionsTotal,
          },
        ],
      },
    });

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hospital.accounts.settlement_recorded',
      module: 'billing',
      entityId: id,
      newValues: {
        settledAmount: input.settledAmount,
        tdsDeducted: input.tdsDeducted,
        deductionsTotal,
      },
    });

    return { payerCase: updatedCase, payment };
  });
}

export async function requestPayerWriteOff(
  hospitalId: string,
  id: string,
  input: {
    reason: string;
    notes?: string;
  },
  actor: ActorContext
) {
  const payerCase = await prisma.payerCase.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const settlement = (payerCase.settlement as Record<string, any>) || {};
  const deductionsTotal = Number(settlement.deductionsTotal || 0);

  if (deductionsTotal <= 0) {
    throw Object.assign(new Error('Payer case does not have any recorded deductions for write-off'), {
      status: 400,
      code: 'NO_DEDUCTIONS_TO_WRITE_OFF',
    });
  }

  const nextAppNo = await getNextSequenceNumber(hospitalId, 'approval');

  const approval = await prisma.approval.create({
    data: {
      hospitalId,
      branchId: actor.branchId || null,
      approvalNo: nextAppNo,
      approvalType: 'payer_write_off',
      sourceType: 'payer_case',
      sourceId: payerCase.id,
      amount: deductionsTotal,
      reason: input.reason,
      payload: {
        caseNo: payerCase.caseNo,
        payerPartyId: payerCase.payerPartyId,
        deductions: settlement.deductions || [],
        notes: input.notes,
      },
      requestedBy: actor.sub,
      requestedRole: actor.subRole || actor.role,
      status: 'pending',
    },
  });

  await prisma.payerCase.update({
    where: { id },
    data: { writeOffApprovalId: approval.id },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'hospital.accounts.payer_write_off_requested',
    module: 'approvals',
    entityId: approval.id,
    newValues: {
      caseId: payerCase.id,
      amount: deductionsTotal,
      reason: input.reason,
    },
  });

  return approval;
}
