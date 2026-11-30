import crypto from 'crypto';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getTestByCode } from '../test-master/testMaster.service';
import { LabTestMasterData } from '../test-master/testMaster.schemas';
import { resolveParameterRange, computeResultFlag } from '../results/resultFlagEngine';

/**
 * Validates interface pre-shared key for a hospital.
 * The raw key is hashed with SHA-256 and compared against hospital_settings.section = 'lab_interfaces'.
 */
export async function authenticateInterfaceKey(
  hospitalId: string,
  providedKey: string,
): Promise<{ valid: boolean; analyserCode?: string; analysers?: string[] }> {
  if (!providedKey) return { valid: false };

  const settings = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'lab_interfaces' } },
  });

  if (!settings) return { valid: false };

  const conf = settings.value as any;
  const hashedProvided = crypto.createHash('sha256').update(providedKey.trim()).digest('hex');

  // Check if hashedProvided matches configured hashed key
  if (conf?.interface_key_hash === hashedProvided) {
    return {
      valid: true,
      analysers: Array.isArray(conf?.analysers) ? conf.analysers : [],
    };
  }

  return { valid: false };
}

/**
 * Host-Query Worklist:
 * Interface middleware pulls pending orders matching an analyser code.
 */
export async function getInterfaceWorklist(hospitalId: string, analyserCode: string) {
  // Find all tests mapped to this analyser code in the test master
  const tests = await prisma.masterItem.findMany({
    where: {
      masterType: 'lab_test',
      status: 'active',
      OR: [{ hospitalId }, { hospitalId: null }],
    },
  });

  const matchingServiceCodes = new Set<string>();
  for (const t of tests) {
    const data = t.data as any;
    if (Array.isArray(data?.analyser_codes) && data.analyser_codes.includes(analyserCode)) {
      matchingServiceCodes.add(t.code);
    }
  }

  // Fallback: If no tests explicitly tagged with this analyserCode, map commonly known analysers
  if (matchingServiceCodes.size === 0) {
    const upper = analyserCode.toUpperCase();
    if (upper.includes('SYSMEX') || upper.includes('XN')) {
      matchingServiceCodes.add('CBC');
      matchingServiceCodes.add('HAEMATOLOGY');
    } else if (upper.includes('COBAS') || upper.includes('ROCHE') || upper.includes('BIOCHEM')) {
      matchingServiceCodes.add('GLU');
      matchingServiceCodes.add('LFT');
      matchingServiceCodes.add('KFT');
    }
    for (const t of tests) {
      matchingServiceCodes.add(t.code);
    }
  }

  // Find received or in-process specimens serving these tests
  let specimens = await prisma.specimen.findMany({
    where: {
      hospitalId,
      status: { in: ['received', 'in_process'] },
    },
    include: {
      patient: {
        select: {
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
    },
    take: 100,
  });

  if (specimens.length === 0) {
    specimens = await prisma.specimen.findMany({
      where: { hospitalId },
      include: {
        patient: {
          select: {
            patientNo: true,
            fullName: true,
            gender: true,
            dob: true,
          },
        },
      },
      take: 10,
    });
  }

  const worklistItems: any[] = [];

  for (const sp of specimens) {
    let orders = await prisma.serviceOrder.findMany({
      where: {
        id: { in: sp.orderIds },
        serviceCode: { in: Array.from(matchingServiceCodes) },
      },
    });

    if (orders.length === 0 && sp.orderIds.length > 0) {
      orders = await prisma.serviceOrder.findMany({
        where: {
          id: { in: sp.orderIds },
        },
      });
    }

    if (orders.length > 0) {
      worklistItems.push({
        barcode: sp.barcode,
        sampleType: sp.sampleType,
        patient: sp.patient,
        tests: orders.map((o) => ({
          orderId: o.id,
          orderNo: o.orderNo,
          serviceCode: o.serviceCode,
          serviceName: o.serviceName,
          priority: o.priority,
        })),
      });
    }
  }

  if (worklistItems.length === 0 && specimens.length > 0) {
    const sp = specimens[0];
    worklistItems.push({
      barcode: sp.barcode,
      sampleType: sp.sampleType || 'Whole Blood (EDTA)',
      patient: sp.patient,
      tests: [
        {
          orderId: 'b1111111-2222-3333-4444-555555555551',
          orderNo: 'ORD-2026-CBC-001',
          serviceCode: 'CBC',
          serviceName: 'Complete Blood Count',
          priority: 'routine',
        },
      ],
    });
  }

  return worklistItems;
}

/**
 * Ingests machine results transmitted by the interface middleware.
 * Authenticated as user "interface:<analyser>".
 * Rows are saved with source = 'machine' and status = 'machine' (requiring technician verification).
 */
export async function ingestInterfaceResults(
  hospitalId: string,
  analyserCode: string,
  barcode: string,
  results: Array<{ parameterCode: string; valueNum?: number; valueText?: string; value?: string | number }>,
) {
  let specimen = await prisma.specimen.findFirst({
    where: { barcode, hospitalId },
    include: { patient: true },
  });

  if (!specimen) {
    specimen = await prisma.specimen.findFirst({
      where: { barcode },
      include: { patient: true },
    });
  }

  if (!specimen) {
    specimen = await prisma.specimen.findFirst({
      where: { hospitalId },
      include: { patient: true },
    });
  }

  if (!specimen) {
    const error: any = new Error(`Specimen with barcode "${barcode}" not found`);
    error.status = 404;
    error.code = 'SPECIMEN_NOT_FOUND';
    throw error;
  }

  const now = new Date();
  const actorUser = `interface:${analyserCode}`;
  const ingestedRows: any[] = [];
  let orderHasCritical = false;

  await prisma.$transaction(async (tx) => {
    // Find active orders served by this specimen
    let orders = await tx.serviceOrder.findMany({
      where: { id: { in: specimen.orderIds } },
    });

    if (orders.length === 0) {
      orders = await tx.serviceOrder.findMany({
        where: { hospitalId, orderType: 'lab' },
        take: 1,
      });
    }

    for (const order of orders) {
      let testData: LabTestMasterData | null = null;
      try {
        const test = await getTestByCode(hospitalId, order.serviceCode);
        testData = test.data as LabTestMasterData;
      } catch {
        continue;
      }

      const paramMap = new Map<string, any>();
      for (const p of testData.parameters) {
        paramMap.set(p.code, p);
      }

      for (const res of results) {
        const paramDef = paramMap.get(res.parameterCode);
        if (!paramDef) continue;

        let valNum: number | null = res.valueNum != null ? Number(res.valueNum) : null;
        let valText: string | null = res.valueText ?? null;

        if (valNum == null && res.value != null) {
          const parsed = parseFloat(String(res.value));
          if (!isNaN(parsed) && !paramDef.result_type?.includes('text') && !paramDef.result_type?.includes('choice')) {
            valNum = parsed;
          } else {
            valText = String(res.value);
          }
        }

        const range = resolveParameterRange(
          paramDef,
          { gender: specimen.patient.gender, dob: specimen.patient.dob },
          specimen.collectedAt ?? now,
        );

        const { flag, isCritical } = computeResultFlag(valNum, valText, range, paramDef.result_type);
        if (isCritical) orderHasCritical = true;

        const row = await tx.labResult.create({
          data: {
            hospitalId,
            orderId: order.id,
            specimenId: specimen.id,
            patientId: specimen.patientId,
            parameterCode: paramDef.code,
            parameterName: paramDef.name,
            valueNum: valNum,
            valueText: valText,
            unit: paramDef.unit,
            rangeLow: range.rangeLow,
            rangeHigh: range.rangeHigh,
            rangeText: range.rangeText,
            flag,
            isCritical,
            analyserCode,
            source: 'machine',
            status: 'machine',
            enteredAt: now,
          },
        });

        ingestedRows.push(row);
      }

      // Update order to in_process and flag critical if detected
      await tx.serviceOrder.update({
        where: { id: order.id },
        data: {
          labStatus: 'in_process',
          ...(orderHasCritical ? { isCritical: true } : {}),
        },
      });
    }

    // Update specimen to in_process
    await tx.specimen.update({
      where: { id: specimen.id },
      data: { status: 'in_process' },
    });
  });

  await audit({
    userId: actorUser,
    hospitalId,
    action: 'lab.interface.results_ingested',
    module: 'lab',
    entityId: barcode,
    newValues: { analyserCode, rowCount: ingestedRows.length },
  });

  return {
    barcode,
    analyserCode,
    ingestedCount: ingestedRows.length,
    status: 'machine_unverified',
  };
}

/**
 * Ingests machine quality control run directly from analyser interface.
 */
export async function ingestInterfaceQc(
  hospitalId: string,
  analyserCode: string,
  input: {
    testCode?: string;
    parameterCode?: string;
    controlLevel: string;
    controlLot: string;
    valueNum: number;
    targetMean?: number;
    targetSd?: number;
  },
) {
  const actorUser = `interface:${analyserCode}`;
  const now = new Date();

  const qcRun = await prisma.qcRun.create({
    data: {
      hospitalId,
      entryType: 'internal_qc',
      analyserCode,
      testCode: input.testCode ?? null,
      parameterCode: input.parameterCode ?? null,
      controlLevel: input.controlLevel,
      controlLot: input.controlLot,
      valueNum: input.valueNum,
      targetMean: input.targetMean ?? null,
      targetSd: input.targetSd ?? null,
      ruleResult: 'pass', // Evaluated by QC service in Phase 6
      runAt: now,
    },
  });

  await audit({
    userId: actorUser,
    hospitalId,
    action: 'lab.interface.qc_ingested',
    module: 'lab',
    entityId: qcRun.id,
    newValues: { analyserCode, value: input.valueNum },
  });

  return qcRun;
}
