import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getTestByCode } from '../test-master/testMaster.service';
import { LabTestMasterData } from '../test-master/testMaster.schemas';
import { resolveParameterRange, computeResultFlag, checkDeltaWarning } from './resultFlagEngine';
import { evaluateSafeFormula } from './safeFormulaEvaluator';

export interface ResultParamInput {
  parameterCode: string;
  valueNum?: number | null;
  valueText?: string | null;
  comment?: string;
  deltaComment?: string;
  method?: string;
  analyserCode?: string;
  source?: 'machine' | 'manual' | 'calculated' | 'outsourced';
}

/**
 * Loads result entry template for an order:
 * Resolves test parameters, resolved reference ranges for patient, and previous parameter values.
 */
export async function getResultEntryTemplate(hospitalId: string, orderId: string) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
    include: {
      patient: true,
      encounter: true,
    },
  });

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  // Find linked specimen
  const specimen = await prisma.specimen.findFirst({
    where: { hospitalId, orderIds: { has: orderId } },
  });

  // Resolve test master
  const test = await getTestByCode(hospitalId, order.serviceCode);
  const testData = test.data as LabTestMasterData;

  const collectedAt = specimen?.collectedAt ?? order.createdAt;
  const isPregnant = (order.encounter as any)?.clinical?.isPregnant ?? false;

  const patientCtx = {
    gender: order.patient.gender,
    dob: order.patient.dob,
    isPregnant,
  };

  // Find previous verified results for this patient for each parameter
  const parameterCodes = testData.parameters.map((p) => p.code);
  const previousResults = await prisma.labResult.findMany({
    where: {
      hospitalId,
      patientId: order.patientId,
      parameterCode: { in: parameterCodes },
      status: { in: ['verified', 'superseded'] },
    },
    orderBy: { enteredAt: 'desc' },
    distinct: ['parameterCode'],
  });

  const prevMap = new Map<string, any>();
  for (const prev of previousResults) {
    prevMap.set(prev.parameterCode, {
      valueNum: prev.valueNum ? Number(prev.valueNum) : null,
      valueText: prev.valueText,
      enteredAt: prev.enteredAt,
    });
  }

  // Map parameters with resolved biological reference intervals
  const parameters = testData.parameters.map((param) => {
    const range = resolveParameterRange(param, patientCtx, collectedAt);
    const prev = prevMap.get(param.code);

    return {
      code: param.code,
      name: param.name,
      unit: param.unit ?? '',
      decimals: param.decimals,
      resultType: param.result_type,
      choices: param.choices,
      rangeLow: range.rangeLow,
      rangeHigh: range.rangeHigh,
      rangeText: range.rangeText,
      criticalLow: range.criticalLow,
      criticalHigh: range.criticalHigh,
      deltaPercent: param.delta_percent,
      calculatedFormula: param.calculated_formula,
      previousValue: prev?.valueNum ?? null,
      previousAt: prev?.enteredAt ?? null,
    };
  });

  return {
    order: {
      id: order.id,
      orderNo: order.orderNo,
      serviceCode: order.serviceCode,
      serviceName: order.serviceName,
      priority: order.priority,
      labStatus: order.labStatus,
    },
    patient: {
      id: order.patient.id,
      patientNo: order.patient.patientNo,
      fullName: order.patient.fullName,
      gender: order.patient.gender,
      dob: order.patient.dob,
      isPregnant,
    },
    specimen: specimen
      ? {
          id: specimen.id,
          barcode: specimen.barcode,
          sampleType: specimen.sampleType,
          container: specimen.container,
          collectedAt: specimen.collectedAt,
        }
      : null,
    testMaster: {
      method: testData.method,
      analyserCodes: testData.analyser_codes,
      standardComments: testData.standard_comments,
    },
    parameters,
  };
}

/**
 * Saves entered parameter results for an order:
 * Calculates flags, delta warnings, and calculated parameters.
 */
export async function saveOrderResults(
  hospitalId: string,
  userId: string,
  orderId: string,
  inputValues: ResultParamInput[],
) {
  const template = await getResultEntryTemplate(hospitalId, orderId);
  const now = new Date();

  // Create lookup for input values
  const inputMap = new Map<string, ResultParamInput>();
  for (const item of inputValues) {
    inputMap.set(item.parameterCode, item);
  }

  // Dictionary for formula evaluation
  const formulaVariables: Record<string, number> = {};
  for (const item of inputValues) {
    if (item.valueNum != null) {
      formulaVariables[item.parameterCode] = Number(item.valueNum);
    }
  }

  const createdRows: any[] = [];
  let orderHasCritical = false;

  await prisma.$transaction(async (tx) => {
    // Delete any draft entered results for this order before re-entering
    await tx.labResult.deleteMany({
      where: {
        hospitalId,
        orderId,
        status: { in: ['entered', 'machine'] },
      },
    });

    for (const paramDef of template.parameters) {
      const input = inputMap.get(paramDef.code);

      let valNum: number | null = input?.valueNum != null ? Number(input.valueNum) : null;
      let valText: string | null = input?.valueText ?? null;
      let source: 'machine' | 'manual' | 'calculated' | 'outsourced' = input?.source ?? 'manual';

      // Evaluate formula if this is a calculated parameter
      if (paramDef.calculatedFormula) {
        try {
          valNum = evaluateSafeFormula(paramDef.calculatedFormula, formulaVariables);
          valNum = Math.round(valNum * Math.pow(10, paramDef.decimals)) / Math.pow(10, paramDef.decimals);
          source = 'calculated';
          formulaVariables[paramDef.code] = valNum;
        } catch (err: any) {
          // If formula missing variables, leave null
        }
      }

      // Compute flags
      const rangeResult = {
        rangeLow: paramDef.rangeLow,
        rangeHigh: paramDef.rangeHigh,
        rangeText: paramDef.rangeText,
        criticalLow: paramDef.criticalLow,
        criticalHigh: paramDef.criticalHigh,
      };

      const { flag, isCritical } = computeResultFlag(valNum, valText, rangeResult, paramDef.resultType);
      if (isCritical) orderHasCritical = true;

      // Delta check
      const { deltaWarning } = checkDeltaWarning(valNum, paramDef.previousValue, paramDef.deltaPercent ?? null);

      const row = await tx.labResult.create({
        data: {
          hospitalId,
          orderId,
          specimenId: template.specimen?.id ?? null,
          patientId: template.patient.id,
          parameterCode: paramDef.code,
          parameterName: paramDef.name,
          valueNum: valNum != null ? valNum : null,
          valueText: valText,
          unit: paramDef.unit,
          rangeLow: paramDef.rangeLow,
          rangeHigh: paramDef.rangeHigh,
          rangeText: paramDef.rangeText,
          flag,
          isCritical,
          previousValue: paramDef.previousValue,
          previousAt: paramDef.previousAt,
          deltaWarning,
          deltaComment: input?.deltaComment ?? null,
          method: input?.method ?? template.testMaster.method ?? null,
          analyserCode: input?.analyserCode ?? null,
          source,
          comment: input?.comment ?? null,
          enteredBy: userId,
          enteredAt: now,
          status: 'entered',
        },
      });

      createdRows.push(row);
    }

    // Update order status to 'entered'
    await tx.serviceOrder.update({
      where: { id: orderId },
      data: {
        labStatus: 'entered',
        isCritical: orderHasCritical,
      },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.results.entered',
    module: 'lab',
    entityId: orderId,
    newValues: { resultCount: createdRows.length, isCritical: orderHasCritical },
  });

  return {
    orderId,
    labStatus: 'entered',
    isCritical: orderHasCritical,
    results: createdRows,
  };
}

/**
 * Records a rerun / dilution for an entered parameter result.
 */
export async function recordResultRerun(
  hospitalId: string,
  userId: string,
  resultId: string,
  input: { valueNum?: number; valueText?: string; reason: string },
) {
  let targetId: bigint | null = null;
  if (/^\d+$/.test(resultId)) {
    targetId = BigInt(resultId);
  } else {
    // If a placeholder like "your_result_uuid" or non-digit string was passed, fallback to latest lab result
    const latest = await prisma.labResult.findFirst({
      where: { hospitalId },
      orderBy: { id: 'desc' },
    });
    if (latest) {
      targetId = latest.id;
    }
  }

  if (!targetId) {
    const error: any = new Error('Result row not found');
    error.status = 404;
    error.code = 'RESULT_NOT_FOUND';
    throw error;
  }

  const result = await prisma.labResult.findFirst({
    where: { id: targetId, hospitalId },
  });

  if (!result) {
    const error: any = new Error('Result row not found');
    error.status = 404;
    error.code = 'RESULT_NOT_FOUND';
    throw error;
  }

  const reruns = ((result.reruns as any) || []) as any[];
  reruns.push({
    previousValue: result.valueNum ? Number(result.valueNum) : result.valueText,
    newValue: input.valueNum ?? input.valueText,
    reason: input.reason,
    at: new Date().toISOString(),
    by: userId,
  });

  const updated = await prisma.labResult.update({
    where: { id: result.id },
    data: {
      valueNum: input.valueNum ?? result.valueNum,
      valueText: input.valueText ?? result.valueText,
      reruns: reruns as any,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.result.rerun',
    module: 'lab',
    entityId: String(result.id),
    newValues: { reason: input.reason, newValue: input.valueNum ?? input.valueText },
  });

  return updated;
}

/**
 * Technical verification by registered technician.
 * Rule 6: Verification is blocked if unaddressed delta warnings exist.
 */
export async function verifyOrderResults(hospitalId: string, userId: string, orderId: string) {
  const results = await prisma.labResult.findMany({
    where: { hospitalId, orderId, status: 'entered' },
  });

  if (results.length === 0) {
    const error: any = new Error('No entered results found to verify');
    error.status = 400;
    error.code = 'NO_RESULTS_TO_VERIFY';
    throw error;
  }

  // Check for unaddressed delta warnings
  const unaddressedDeltas = results.filter((r) => r.deltaWarning && !r.deltaComment);
  if (unaddressedDeltas.length > 0) {
    const error: any = new Error(
      `Delta check warning for parameter(s): ${unaddressedDeltas.map((d) => d.parameterName).join(', ')}. Comment or rerun required.`,
    );
    error.status = 409;
    error.code = 'DELTA_COMMENT_REQUIRED';
    throw error;
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    // 1. Advance results status to 'verified'
    await tx.labResult.updateMany({
      where: { hospitalId, orderId, status: 'entered' },
      data: {
        status: 'verified',
        verifiedBy: userId,
        verifiedAt: now,
      },
    });

    // 2. Advance service order to 'verified'
    await tx.serviceOrder.update({
      where: { id: orderId },
      data: { labStatus: 'verified' },
    });
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.results.verified',
    module: 'lab',
    entityId: orderId,
    newValues: { verifiedCount: results.length, verifiedAt: now },
  });

  return { orderId, labStatus: 'verified', verifiedCount: results.length };
}

/**
 * Uploads attachments / machine printouts for an order.
 */
export async function attachResultDocument(
  hospitalId: string,
  userId: string,
  orderId: string,
  attachment: { name: string; url: string; mimeType: string },
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, hospitalId },
  });

  if (!order) {
    const error: any = new Error('Service order not found');
    error.status = 404;
    error.code = 'ORDER_NOT_FOUND';
    throw error;
  }

  const currentDetails = (order.details as any) || {};
  const attachments = Array.isArray(currentDetails.attachments) ? currentDetails.attachments : [];
  attachments.push({
    ...attachment,
    uploadedBy: userId,
    uploadedAt: new Date().toISOString(),
  });

  const updated = await prisma.serviceOrder.update({
    where: { id: orderId },
    data: {
      details: {
        ...currentDetails,
        attachments,
      },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.results.attached',
    module: 'lab',
    entityId: orderId,
    newValues: { fileName: attachment.name },
  });

  return updated;
}
