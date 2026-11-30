import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { evaluateWestgardRules } from './westgardEngine';

export interface CreateQcRunInput {
  analyserCode: string;
  testCode?: string;
  parameterCode?: string;
  controlLevel: string; // e.g. 'Level 1 (Low)', 'Level 2 (Normal)', 'Level 3 (High)'
  controlLot: string;
  valueNum: number;
  targetMean: number;
  targetSd: number;
  actionTaken?: string;
}

/**
 * Records an internal QC run and evaluates Westgard rules automatically.
 */
export async function recordQcRun(
  hospitalId: string,
  userId: string,
  input: CreateQcRunInput,
) {
  // Fetch previous QC runs for this analyser, parameter, and control level
  const previousRuns = await prisma.qcRun.findMany({
    where: {
      hospitalId,
      analyserCode: input.analyserCode,
      parameterCode: input.parameterCode,
      controlLevel: input.controlLevel,
      entryType: 'internal_qc',
    },
    orderBy: { runAt: 'desc' },
    take: 10,
  });

  const previousZScores: number[] = [];
  for (const prev of previousRuns) {
    if (prev.valueNum != null && prev.targetMean != null && prev.targetSd != null && Number(prev.targetSd) > 0) {
      previousZScores.unshift((Number(prev.valueNum) - Number(prev.targetMean)) / Number(prev.targetSd));
    }
  }

  const evalResult = evaluateWestgardRules(
    input.valueNum,
    input.targetMean,
    input.targetSd,
    previousZScores,
  );

  const qcRun = await prisma.qcRun.create({
    data: {
      hospitalId,
      entryType: 'internal_qc',
      analyserCode: input.analyserCode,
      testCode: input.testCode ?? null,
      parameterCode: input.parameterCode ?? null,
      controlLevel: input.controlLevel,
      controlLot: input.controlLot,
      valueNum: input.valueNum,
      targetMean: input.targetMean,
      targetSd: input.targetSd,
      ruleResult: evalResult.ruleResult,
      rulesBroken: evalResult.rulesBroken,
      actionTaken: input.actionTaken ?? null,
      runAt: new Date(),
      runBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.qc.run_recorded',
    module: 'lab',
    entityId: qcRun.id,
    newValues: {
      analyser: input.analyserCode,
      ruleResult: evalResult.ruleResult,
      value: input.valueNum,
    },
  });

  return {
    ...qcRun,
    zScore: evalResult.zScore,
  };
}

/**
 * Lists QC runs matching query filters.
 */
export async function listQcRuns(
  hospitalId: string,
  filter: {
    analyserCode?: string;
    entryType?: string;
    from?: Date;
    to?: Date;
  },
) {
  const where: any = { hospitalId };

  if (filter.analyserCode) where.analyserCode = filter.analyserCode;
  if (filter.entryType) where.entryType = filter.entryType;
  if (filter.from || filter.to) {
    where.runAt = {};
    if (filter.from) where.runAt.gte = filter.from;
    if (filter.to) where.runAt.lte = filter.to;
  }

  const runs = await prisma.qcRun.findMany({
    where,
    orderBy: { runAt: 'desc' },
    include: {
      runByUser: { select: { id: true, name: true } },
      acceptedByUser: { select: { id: true, name: true } },
    },
    take: 200,
  });

  return runs;
}

/**
 * Generates Levey-Jennings chart dataset for a parameter and control level.
 */
export async function getLeveyJenningsData(
  hospitalId: string,
  analyserCode: string,
  parameterCode: string,
  controlLevel: string,
) {
  const runs = await prisma.qcRun.findMany({
    where: {
      hospitalId,
      analyserCode,
      parameterCode,
      controlLevel,
      entryType: 'internal_qc',
    },
    orderBy: { runAt: 'asc' },
    take: 60,
  });

  if (runs.length === 0) {
    return {
      analyserCode,
      parameterCode,
      controlLevel,
      targetMean: null,
      targetSd: null,
      limits: null,
      points: [],
    };
  }

  const latest = runs[runs.length - 1];
  const targetMean = latest.targetMean ? Number(latest.targetMean) : 0;
  const targetSd = latest.targetSd ? Number(latest.targetSd) : 0;

  const limits = {
    mean: targetMean,
    plus1Sd: targetMean + targetSd,
    minus1Sd: targetMean - targetSd,
    plus2Sd: targetMean + 2 * targetSd,
    minus2Sd: targetMean - 2 * targetSd,
    plus3Sd: targetMean + 3 * targetSd,
    minus3Sd: targetMean - 3 * targetSd,
  };

  const points = runs.map((r) => {
    const val = r.valueNum ? Number(r.valueNum) : 0;
    const zScore = targetSd > 0 ? (val - targetMean) / targetSd : 0;

    return {
      id: r.id,
      runAt: r.runAt,
      value: val,
      zScore: Math.round(zScore * 100) / 100,
      ruleResult: r.ruleResult,
      rulesBroken: r.rulesBroken,
      accepted: r.acceptedBy != null,
    };
  });

  return {
    analyserCode,
    parameterCode,
    controlLevel,
    targetMean,
    targetSd,
    limits,
    points,
  };
}

/**
 * Returns today's live QC status for all analysers in the hospital.
 */
export async function getQcStatusToday(hospitalId: string) {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  // Find all configured analysers from hospital_settings
  const setting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'lab_interfaces' } },
  });

  const configuredAnalysers: string[] = (setting?.value as any)?.analysers || [
    'CELLDYN_01',
    'COBAS_C311',
    'SYSMEX_XN',
    'ARCHITECT_I1000',
  ];

  const todayRuns = await prisma.qcRun.findMany({
    where: {
      hospitalId,
      entryType: 'internal_qc',
      runAt: { gte: todayStart },
    },
    orderBy: { runAt: 'desc' },
  });

  return configuredAnalysers.map((code) => {
    const runsForAnalyser = todayRuns.filter((r) => r.analyserCode === code);

    let status: 'passed' | 'warning' | 'rejected' | 'not_run' = 'not_run';
    if (runsForAnalyser.length > 0) {
      if (runsForAnalyser.some((r) => r.ruleResult === 'reject' && !r.acceptedBy)) {
        status = 'rejected';
      } else if (runsForAnalyser.some((r) => r.ruleResult === 'warning')) {
        status = 'warning';
      } else {
        status = 'passed';
      }
    }

    return {
      analyserCode: code,
      status,
      runsTodayCount: runsForAnalyser.length,
      lastRunAt: runsForAnalyser[0]?.runAt ?? null,
    };
  });
}

/**
 * Pathologist accepts a warning/failed QC run with clinical rationale.
 */
export async function acceptQcRun(
  hospitalId: string,
  pathologistUserId: string,
  runId: string,
  actionTaken: string,
) {
  const run = await prisma.qcRun.findFirst({
    where: { id: runId, hospitalId },
  });

  if (!run) {
    const error: any = new Error('QC run not found');
    error.status = 404;
    error.code = 'QC_RUN_NOT_FOUND';
    throw error;
  }

  const now = new Date();
  const updated = await prisma.qcRun.update({
    where: { id: run.id },
    data: {
      acceptedBy: pathologistUserId,
      acceptedAt: now,
      actionTaken,
    },
  });

  await audit({
    userId: pathologistUserId,
    hospitalId,
    action: 'lab.qc.run_accepted',
    module: 'lab',
    entityId: run.id,
    newValues: { actionTaken },
  });

  return updated;
}

/**
 * Pathologist logs a general QC override for an analyser.
 */
export async function overrideAnalyserQc(
  hospitalId: string,
  pathologistUserId: string,
  input: { analyserCode: string; date?: Date; reason: string },
) {
  const now = new Date();
  const todayStart = new Date(input.date || now);
  todayStart.setHours(0, 0, 0, 0);

  // 1. Accept any existing rejected or unaccepted runs today for this analyser
  const updatedExisting = await prisma.qcRun.updateMany({
    where: {
      hospitalId,
      analyserCode: input.analyserCode,
      entryType: 'internal_qc',
      runAt: { gte: todayStart },
      acceptedBy: null,
    },
    data: {
      acceptedBy: pathologistUserId,
      acceptedAt: now,
      actionTaken: input.reason,
    },
  });

  // 2. If no QC runs existed today for this analyser, create a formal override QC run
  // so that checkQcGate finds an accepted record today
  if (updatedExisting.count === 0) {
    const existingRunToday = await prisma.qcRun.findFirst({
      where: {
        hospitalId,
        analyserCode: input.analyserCode,
        entryType: 'internal_qc',
        runAt: { gte: todayStart },
      },
    });

    if (!existingRunToday) {
      await prisma.qcRun.create({
        data: {
          hospitalId,
          entryType: 'internal_qc',
          analyserCode: input.analyserCode,
          controlLevel: 'Override',
          controlLot: 'OVERRIDE',
          valueNum: 0,
          targetMean: 0,
          targetSd: 1,
          ruleResult: 'pass',
          actionTaken: input.reason,
          acceptedBy: pathologistUserId,
          acceptedAt: now,
          runAt: now,
          runBy: pathologistUserId,
        },
      });
    }
  }

  await audit({
    userId: pathologistUserId,
    hospitalId,
    action: 'lab.qc.analyser_overridden',
    module: 'lab',
    entityId: input.analyserCode,
    newValues: { reason: input.reason, at: now },
  });

  return {
    analyserCode: input.analyserCode,
    overriddenBy: pathologistUserId,
    overriddenAt: now,
    reason: input.reason,
  };
}

/**
 * Records External Quality Assessment Scheme (EQAS) results.
 */
export async function recordEqasResult(
  hospitalId: string,
  userId: string,
  input: {
    schemeName: string;
    sampleCode: string;
    parameterCode: string;
    analyserCode: string;
    ourValue: number;
    targetValue?: number;
    zScore?: number;
    score?: string;
  },
) {
  const qcRun = await prisma.qcRun.create({
    data: {
      hospitalId,
      entryType: 'eqas',
      analyserCode: input.analyserCode,
      parameterCode: input.parameterCode,
      valueNum: input.ourValue,
      targetMean: input.targetValue ?? null,
      details: {
        schemeName: input.schemeName,
        sampleCode: input.sampleCode,
        zScore: input.zScore ?? null,
        performanceScore: input.score ?? null,
      },
      runAt: new Date(),
      runBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.qc.eqas_recorded',
    module: 'lab',
    entityId: qcRun.id,
    newValues: { scheme: input.schemeName, sample: input.sampleCode },
  });

  return qcRun;
}

/**
 * Records equipment calibration, maintenance, or breakdown log.
 */
export async function logEquipmentEvent(
  hospitalId: string,
  userId: string,
  input: {
    entryType: 'calibration' | 'maintenance' | 'breakdown';
    analyserCode: string;
    description: string;
    engineerName?: string;
    partsReplaced?: string[];
  },
) {
  const log = await prisma.qcRun.create({
    data: {
      hospitalId,
      entryType: input.entryType,
      analyserCode: input.analyserCode,
      actionTaken: input.description,
      details: {
        engineerName: input.engineerName ?? null,
        partsReplaced: input.partsReplaced ?? [],
      },
      runAt: new Date(),
      runBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: `lab.equipment.${input.entryType}_logged`,
    module: 'lab',
    entityId: log.id,
    newValues: { analyser: input.analyserCode, description: input.description },
  });

  return log;
}
