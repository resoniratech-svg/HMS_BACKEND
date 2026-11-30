import { prisma } from '../../../../../db/prisma';
import { DecimalHelper } from '../../common/decimalHelper';
import { getNextSequenceNumber } from '../../../common/numbering';
import { z } from 'zod';
import {
  CreateSchemeCaseSchema,
  ListSchemeCasesQuerySchema,
  SchemePreauthRequestSchema,
  SchemePreauthDecisionSchema,
  SchemeClinicalDocsSchema,
  SchemeDischargeApprovalSchema,
  SchemeSettlementSchema,
  SchemeFollowupSchema,
} from './schemes.schemas';

export async function createSchemeCase(
  hospitalId: string,
  input: z.infer<typeof CreateSchemeCaseSchema>,
  userId?: string
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });
  if (!encounter) {
    throw Object.assign(new Error('Encounter not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const patient = await prisma.patient.findFirst({
    where: { id: input.patientId, hospitalId },
  });
  if (!patient) {
    throw Object.assign(new Error('Patient not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const payerParty = await prisma.party.findFirst({
    where: { id: input.payerPartyId, hospitalId },
  });
  if (!payerParty) {
    throw Object.assign(new Error('Payer scheme party not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const existingActive = await prisma.payerCase.findFirst({
    where: {
      encounterId: input.encounterId,
      status: { notIn: ['closed', 'converted_to_cash', 'not_eligible'] },
    },
  });
  if (existingActive) {
    throw Object.assign(
      new Error(`Active payer case ${existingActive.caseNo} already exists for this encounter`),
      { status: 409, code: 'ACTIVE_CASE_EXISTS' }
    );
  }

  const caseNo = await getNextSequenceNumber(hospitalId, 'payer_case');

  const estimate = input.estimateAmount ?? input.package.amount;

  const payerCase = await prisma.payerCase.create({
    data: {
      hospitalId,
      branchId: encounter.branchId,
      caseNo,
      caseType: 'scheme',
      encounterId: input.encounterId,
      patientId: input.patientId,
      payerPartyId: input.payerPartyId,
      tpaPartyId: input.tpaPartyId ?? null,
      policy: {
        schemeDetails: input.schemeDetails,
        cardNo: input.schemeDetails.cardNo,
        beneficiaryId: input.schemeDetails.beneficiaryId,
        documents: [],
      },
      package: input.package,
      estimateAmount: DecimalHelper.toDecimal(estimate),
      status: 'new',
      eligibility: input.schemeDetails.biometricVerified ? 'eligible' : 'pending',
      approvedInitial: null,
      approvedCurrent: null,
      approvedFinal: null,
      conditions: {},
      deductions: [],
      events: [
        {
          type: 'case_created',
          at: new Date().toISOString(),
          by: userId,
          details: { packageCode: input.package.code, packageName: input.package.name },
        },
      ],
      createdBy: userId,
    },
  });

  await prisma.encounter.update({
    where: { id: input.encounterId },
    data: {
      payerType: 'scheme',
      payerPartyId: input.payerPartyId,
      payerCaseId: payerCase.id,
      payerStatus: 'pending',
    },
  });

  return payerCase;
}

export async function listSchemeCases(
  hospitalId: string,
  query: z.infer<typeof ListSchemeCasesQuerySchema>
) {
  const where: any = {
    hospitalId,
    caseType: 'scheme',
  };

  if (query.status) {
    where.status = query.status;
  }
  if (query.payerPartyId) {
    where.payerPartyId = query.payerPartyId;
  }
  if (query.packageCode) {
    where.package = {
      path: ['code'],
      equals: query.packageCode,
    };
  }
  if (query.search) {
    where.OR = [
      { caseNo: { contains: query.search, mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.payerCase.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, fullName: true, patientNo: true, mobile: true } },
        encounter: { select: { id: true, encounterNo: true, status: true, currentBed: true } },
        payerParty: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.payerCase.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getSchemeCaseById(hospitalId: string, id: string) {
  const payerCase = await prisma.payerCase.findFirst({
    where: { id, hospitalId, caseType: 'scheme' },
    include: {
      patient: true,
      encounter: {
        include: {
          currentBed: true,
          diagnoses: true,
        },
      },
      payerParty: true,
      tpaParty: true,
    },
  });

  if (!payerCase) {
    throw Object.assign(new Error('Scheme case not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return payerCase;
}

export async function submitSchemePreauth(
  hospitalId: string,
  id: string,
  input: z.infer<typeof SchemePreauthRequestSchema>,
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  if (['closed', 'settled', 'converted_to_cash'].includes(payerCase.status)) {
    throw Object.assign(
      new Error(`Cannot submit preauth for case with status ${payerCase.status}`),
      { status: 400, code: 'INVALID_STATUS' }
    );
  }

  const pkg = payerCase.package as any;
  const requestedTariff = pkg?.amount ? Number(pkg.amount) : Number(payerCase.estimateAmount ?? 0);

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'scheme_preauth_submitted',
      at: new Date().toISOString(),
      by: userId,
      biometricToken: input.biometricToken,
      clinicalSummary: input.clinicalSummary,
      provisionalDiagnosis: input.provisionalDiagnosis,
      procedurePlanned: input.procedurePlanned,
      preOpPhotos: input.preOpPhotos,
      diagnosticReports: input.diagnosticReports,
      stayDays: input.estimatedStayDays,
      amount: requestedTariff,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'preauth_submitted',
      eligibility: 'eligible',
      events: updatedEvents,
    },
  });

  await prisma.encounter.update({
    where: { id: payerCase.encounterId },
    data: { payerStatus: 'pending' },
  });

  return updated;
}

export async function decideSchemePreauth(
  hospitalId: string,
  id: string,
  input: z.infer<typeof SchemePreauthDecisionSchema>,
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  if (payerCase.status !== 'preauth_submitted') {
    throw Object.assign(
      new Error(`Cannot decide preauth for case not in 'preauth_submitted' (current: ${payerCase.status})`),
      { status: 400, code: 'INVALID_STATE' }
    );
  }

  const newStatus = input.decision === 'approved' ? 'approved' : 'rejected';
  const approvedAmt = input.decision === 'approved' ? (input.approvedAmount ?? (payerCase.package as any)?.amount ?? 0) : null;

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: input.decision === 'approved' ? 'scheme_preauth_approved' : 'scheme_preauth_rejected',
      at: new Date().toISOString(),
      by: userId,
      sanctionNo: input.sanctionNo,
      approvedAmount: approvedAmt,
      validUntil: input.validUntil,
      rejectionReason: input.rejectionReason,
      remarks: input.remarks,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: newStatus,
      approvedInitial: approvedAmt !== null ? DecimalHelper.toDecimal(approvedAmt) : null,
      approvedCurrent: approvedAmt !== null ? DecimalHelper.toDecimal(approvedAmt) : null,
      events: updatedEvents,
    },
  });

  await prisma.encounter.update({
    where: { id: payerCase.encounterId },
    data: {
      approvedAmount: approvedAmt !== null ? DecimalHelper.toDecimal(approvedAmt) : null,
      payerStatus: input.decision === 'approved' ? 'approved' : 'rejected',
    },
  });

  return updated;
}

export async function uploadSchemeClinicalDocs(
  hospitalId: string,
  id: string,
  input: z.infer<typeof SchemeClinicalDocsSchema>,
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  const policy = (payerCase.policy as any) || {};
  const existingDocs = policy.documents || [];
  const updatedDocs = [...existingDocs, input];

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'scheme_doc_uploaded',
      at: new Date().toISOString(),
      by: userId,
      docType: input.documentType,
      url: input.url,
      description: input.description,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      policy: {
        ...policy,
        documents: updatedDocs,
      },
      events: updatedEvents,
    },
  });

  return updated;
}

export async function approveSchemeDischarge(
  hospitalId: string,
  id: string,
  input: z.infer<typeof SchemeDischargeApprovalSchema>,
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  if (!['approved', 'enhanced'].includes(payerCase.status)) {
    throw Object.assign(
      new Error(`Cannot record discharge approval from state '${payerCase.status}' (must be 'approved' or 'enhanced')`),
      { status: 400, code: 'INVALID_STATE' }
    );
  }

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'scheme_discharge_approved',
      at: new Date().toISOString(),
      by: userId,
      finalSanctionNo: input.dischargeSanctionNo,
      biometricToken: input.biometricToken,
      postOpPhotos: input.postOpPhotos,
      dischargeDate: input.dischargeDate,
      approvedFinal: input.approvedFinal,
      deductions: input.deductions,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'final_approved',
      approvedFinal: DecimalHelper.toDecimal(input.approvedFinal),
      deductions: input.deductions,
      events: updatedEvents,
    },
  });

  await prisma.encounter.update({
    where: { id: payerCase.encounterId },
    data: {
      approvedAmount: DecimalHelper.toDecimal(input.approvedFinal),
      payerStatus: 'final_approved',
    },
  });

  return updated;
}

export async function generateSchemeEClaim(hospitalId: string, id: string, userId?: string) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  if (!['final_approved', 'approved'].includes(payerCase.status)) {
    throw Object.assign(
      new Error(`Cannot generate e-claim: case status must be 'final_approved' (current: ${payerCase.status})`),
      { status: 400, code: 'INVALID_STATE' }
    );
  }

  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
  });

  const pkg = (payerCase.package as any) || {};
  const policy = (payerCase.policy as any) || {};
  const schemeDetails = policy.schemeDetails || {};

  const claimAmount = Number(payerCase.approvedFinal ?? payerCase.approvedCurrent ?? pkg.amount ?? 0);

  const events = (payerCase.events as any[]) || [];
  const dischargeEvt = events.slice().reverse().find((e) => e.type === 'scheme_discharge_approved');
  const preauthEvt = events.slice().reverse().find((e) => e.type === 'scheme_preauth_submitted');
  const biometricToken = dischargeEvt?.biometricToken || preauthEvt?.biometricToken || '';

  // Generate standardized NHA PM-JAY / Aarogyasri Trust XML format
  const eclaimXml = `<?xml version="1.0" encoding="UTF-8"?>
<SchemeEClaim xmlns="urn:hms:scheme:eclaim:v1">
  <Header>
    <HospitalCode>${hospital?.code ?? 'HOSP-01'}</HospitalCode>
    <HospitalName>${escapeXml(hospital?.name ?? '')}</HospitalName>
    <ClaimReferenceNo>${payerCase.caseNo}</ClaimReferenceNo>
    <GeneratedAt>${new Date().toISOString()}</GeneratedAt>
  </Header>
  <Patient>
    <PatientNo>${payerCase.patient.patientNo}</PatientNo>
    <FullName>${escapeXml(payerCase.patient.fullName)}</FullName>
    <Gender>${payerCase.patient.gender}</Gender>
    <BeneficiaryURN>${escapeXml(schemeDetails.beneficiaryId || '')}</BeneficiaryURN>
    <CardNo>${escapeXml(schemeDetails.cardNo || '')}</CardNo>
    <District>${escapeXml(schemeDetails.district || '')}</District>
    <BiometricVerified>${schemeDetails.biometricVerified ? 'true' : 'false'}</BiometricVerified>
    <BiometricAuthToken>${escapeXml(biometricToken)}</BiometricAuthToken>
  </Patient>
  <Encounter>
    <EncounterNo>${payerCase.encounter.encounterNo}</EncounterNo>
    <EncounterType>${payerCase.encounter.encounterType}</EncounterType>
  </Encounter>
  <Package>
    <PackageCode>${escapeXml(pkg.code || '')}</PackageCode>
    <PackageName>${escapeXml(pkg.name || '')}</PackageName>
    <TariffAmount>${pkg.amount || 0}</TariffAmount>
    <ClaimAmount>${claimAmount}</ClaimAmount>
  </Package>
  <Documents>
    ${((policy.documents as any[]) || [])
      .map(
        (doc) => `
    <Document>
      <Type>${doc.documentType}</Type>
      <Url>${escapeXml(doc.url)}</Url>
      <CapturedAt>${doc.capturedAt}</CapturedAt>
    </Document>`
      )
      .join('')}
  </Documents>
</SchemeEClaim>`.trim();

  const updatedClaim = {
    submittedAt: new Date().toISOString(),
    mode: 'xml_portal',
    claimAmount,
    reference: `ECLAIM-${payerCase.caseNo}`,
    xmlPayload: eclaimXml,
  };

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'scheme_eclaim_generated',
      at: new Date().toISOString(),
      by: userId,
      claimAmount,
      claimRef: updatedClaim.reference,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: 'claim_submitted',
      claim: updatedClaim,
      events: updatedEvents,
    },
  });

  return {
    payerCase: updated,
    eclaimXml,
    claimReference: updatedClaim.reference,
  };
}

export async function settleSchemeCase(
  hospitalId: string,
  id: string,
  input: z.infer<typeof SchemeSettlementSchema>,
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  if (!['claim_submitted', 'final_approved'].includes(payerCase.status)) {
    throw Object.assign(
      new Error(`Cannot settle scheme case in status '${payerCase.status}'. Must be 'claim_submitted' or 'final_approved'.`),
      { status: 400, code: 'INVALID_STATE' }
    );
  }

  const netReceived = input.settledAmount;
  const tdsAmt = input.tdsAmount;
  const disallowed = input.disallowedAmount;
  const totalSettlementCredit = DecimalHelper.toNumber(DecimalHelper.add(netReceived, tdsAmt));

  // Determine final status: settled if disallowed is 0, else short_settled
  const newStatus = disallowed > 0 ? 'short_settled' : 'settled';

  const paymentNo = await getNextSequenceNumber(hospitalId, 'receipt');

  const receiptPayment = await prisma.payment.create({
    data: {
      hospitalId,
      encounterId: payerCase.encounterId,
      patientId: payerCase.patientId,
      paymentNo,
      paymentType: 'payer_receipt',
      amount: DecimalHelper.toDecimal(netReceived),
      tdsAmount: DecimalHelper.toDecimal(tdsAmt),
      businessDate: new Date(input.settlementDate),
      payerCaseId: payerCase.id,
      remarks: `Aarogyasri/Scheme settlement for case ${payerCase.caseNo} via UTR ${input.utrNumber}`,
      splits: [
        {
          method: 'bank_transfer',
          amount: netReceived,
          reference: input.utrNumber,
          tds: tdsAmt,
        },
      ],
      createdBy: userId,
    },
  });

  const settlementObj = {
    amount: netReceived,
    totalCredit: totalSettlementCredit,
    date: input.settlementDate,
    utr: input.utrNumber,
    tds: tdsAmt,
    disallowed,
    disallowedReasons: input.disallowedReasons,
    paymentId: receiptPayment.id,
    settledBy: userId,
  };

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'scheme_settlement_recorded',
      at: new Date().toISOString(),
      by: userId,
      settledAmount: netReceived,
      tds: tdsAmt,
      disallowed,
      utr: input.utrNumber,
      paymentId: receiptPayment.id,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      status: newStatus,
      settlement: settlementObj,
      deductions: input.disallowedReasons,
      events: updatedEvents,
      closedAt: disallowed === 0 ? new Date() : null,
    },
  });

  return {
    payerCase: updated,
    payment: receiptPayment,
  };
}

export async function manageFollowups(
  hospitalId: string,
  id: string,
  input: z.infer<typeof SchemeFollowupSchema>,
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);

  const existingFollowups = (payerCase.followups as any[]) || [];

  // Replace or append
  const idx = existingFollowups.findIndex((f) => f.followupSequence === input.followupSequence);
  let updatedFollowups: any[];
  if (idx >= 0) {
    updatedFollowups = [...existingFollowups];
    updatedFollowups[idx] = {
      ...updatedFollowups[idx],
      ...input,
      updatedAt: new Date().toISOString(),
      updatedBy: userId,
    };
  } else {
    updatedFollowups = [
      ...existingFollowups,
      {
        ...input,
        createdAt: new Date().toISOString(),
        createdBy: userId,
      },
    ];
  }

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      followups: updatedFollowups,
    },
  });

  return updated.followups;
}

export async function updateSchemePackage(
  hospitalId: string,
  id: string,
  input: {
    code: string;
    name: string;
    amount: number;
    priceItemId?: string;
    specialty?: string;
    preOpChecklist?: string[];
  },
  userId?: string
) {
  const payerCase = await getSchemeCaseById(hospitalId, id);
  if (['closed', 'settled', 'final_approved'].includes(payerCase.status)) {
    throw Object.assign(
      new Error(`Cannot update package for case in status '${payerCase.status}'`),
      { status: 400, code: 'INVALID_STATE' }
    );
  }

  const updatedEvents = [
    ...((payerCase.events as any[]) || []),
    {
      type: 'scheme_package_updated',
      at: new Date().toISOString(),
      by: userId,
      packageCode: input.code,
      packageName: input.name,
      amount: input.amount,
    },
  ];

  const updated = await prisma.payerCase.update({
    where: { id },
    data: {
      package: input,
      estimateAmount: DecimalHelper.toDecimal(input.amount),
      events: updatedEvents,
    },
  });

  return updated;
}

function escapeXml(unsafe: string): string {
  return (unsafe || '').replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '\'':
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return c;
    }
  });
}
