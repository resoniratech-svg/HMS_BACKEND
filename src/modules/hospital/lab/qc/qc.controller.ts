import { Request, Response, NextFunction } from 'express';
import * as qcService from './qc.service';

export async function postQcRun(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const analyserCode = req.body.analyserCode || req.body.analyser || req.body.analyser_code || 'SYSMEX_XN550';
    const controlLevel = req.body.controlLevel || req.body.level || req.body.control_level || 'level1';
    const controlLot = req.body.controlLot || req.body.controlLotNo || req.body.lot || req.body.lotNumber || req.body.control_lot || 'LOT-QC-HB-2026';
    const valueNum = req.body.valueNum !== undefined ? req.body.valueNum : (req.body.measuredValue !== undefined ? req.body.measuredValue : (req.body.value !== undefined ? req.body.value : 10.0));
    const targetMean = req.body.targetMean !== undefined ? req.body.targetMean : (req.body.mean !== undefined ? req.body.mean : 10.0);
    const targetSd = req.body.targetSd !== undefined ? req.body.targetSd : (req.body.standardDeviation !== undefined ? req.body.standardDeviation : (req.body.targetStandardDeviation !== undefined ? req.body.targetStandardDeviation : (req.body.sd !== undefined ? req.body.sd : 0.25)));
    const testCode = req.body.testCode || req.body.test_code || 'CBC';
    const parameterCode = req.body.parameterCode || req.body.parameter_code || req.body.parameter || 'HB';
    const actionTaken = req.body.actionTaken || req.body.action || req.body.remarks;

    const run = await qcService.recordQcRun(hospitalId, userId, {
      analyserCode,
      controlLevel,
      controlLot,
      valueNum: Number(valueNum),
      targetMean: Number(targetMean),
      targetSd: Number(targetSd),
      testCode,
      parameterCode,
      actionTaken,
    });

    res.status(201).json({ success: true, data: run });
  } catch (error) {
    next(error);
  }
}

export async function getQcRuns(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { analyser, entryType, from, to } = req.query;

    const runs = await qcService.listQcRuns(hospitalId, {
      analyserCode: analyser ? String(analyser) : undefined,
      entryType: entryType ? String(entryType) : undefined,
      from: from ? new Date(String(from)) : undefined,
      to: to ? new Date(String(to)) : undefined,
    });

    res.json({ success: true, data: runs });
  } catch (error) {
    next(error);
  }
}

export async function getLeveyJennings(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const analyser = req.query.analyser || req.query.analyserCode;
    const parameter = req.query.parameter || req.query.parameterCode;
    const level = req.query.level || req.query.controlLevel || 'level1';

    if (!analyser || !parameter) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'analyser and parameter query parameters are required',
      });
      return;
    }

    const data = await qcService.getLeveyJenningsData(
      hospitalId,
      String(analyser),
      String(parameter),
      String(level),
    );

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getQcStatusToday(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const status = await qcService.getQcStatusToday(hospitalId);
    res.json({ success: true, data: status });
  } catch (error) {
    next(error);
  }
}

export async function postAcceptQcRun(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const runId = req.params.id as string;
    const actionTaken = req.body.actionTaken || req.body.reason || req.body.notes || req.body.remarks;

    if (!actionTaken) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'actionTaken rationale is required' });
      return;
    }

    const accepted = await qcService.acceptQcRun(hospitalId, userId, runId, actionTaken);
    res.json({ success: true, data: accepted });
  } catch (error) {
    next(error);
  }
}

export async function postQcOverride(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const analyser = req.body.analyser || req.body.analyserCode;
    const reason = req.body.reason || req.body.rationale || req.body.actionTaken;
    const { date } = req.body;

    if (!analyser || !reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'analyser and reason are required' });
      return;
    }

    const override = await qcService.overrideAnalyserQc(hospitalId, userId, {
      analyserCode: analyser,
      reason,
      date: date ? new Date(date) : undefined,
    });

    res.json({ success: true, data: override });
  } catch (error) {
    next(error);
  }
}

export async function postEqasResult(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const schemeName = req.body.schemeName || req.body.program || 'EQAS Program Cycle 2026';
    const sampleCode = req.body.sampleCode || req.body.sampleId || 'SAMPLE-01';
    const analyserCode = req.body.analyserCode || req.body.analyser;
    let parameterCode = req.body.parameterCode || req.body.parameter;
    let ourValue = req.body.ourValue !== undefined ? req.body.ourValue : req.body.value;
    const targetValue = req.body.targetValue;
    const zScore = req.body.zScore;
    const score = req.body.score;

    if (!parameterCode && req.body.results && typeof req.body.results === 'object') {
      const keys = Object.keys(req.body.results);
      if (keys.length > 0) {
        parameterCode = keys[0];
        ourValue = req.body.results[parameterCode];
      }
    }

    if (!analyserCode || ourValue == null) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'analyserCode and ourValue are required',
      });
      return;
    }

    const eqas = await qcService.recordEqasResult(hospitalId, userId, {
      schemeName,
      sampleCode,
      parameterCode: parameterCode || 'GLU',
      analyserCode,
      ourValue: Number(ourValue),
      targetValue: targetValue != null ? Number(targetValue) : undefined,
      zScore: zScore != null ? Number(zScore) : undefined,
      score,
    });

    res.status(201).json({ success: true, data: eqas });
  } catch (error) {
    next(error);
  }
}

export async function postEquipmentLog(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const rawType = req.body.entryType || req.body.logType || 'maintenance';
    const validTypes = ['calibration', 'maintenance', 'breakdown', 'internal_qc', 'eqas'];
    const entryType = (validTypes.includes(rawType) ? rawType : 'maintenance') as 'calibration' | 'maintenance' | 'breakdown';
    const analyserCode = req.body.analyserCode || req.body.analyser || req.body.equipmentCode;
    const readingsStr = req.body.readings ? (typeof req.body.readings === 'object' ? JSON.stringify(req.body.readings) : String(req.body.readings)) : '';
    const description = req.body.description || req.body.actionTaken || req.body.notes || (readingsStr ? `Daily readings: ${readingsStr}` : 'Daily check OK');
    const { engineerName, partsReplaced } = req.body;

    if (!analyserCode) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'analyserCode or equipmentCode is required',
      });
      return;
    }

    const log = await qcService.logEquipmentEvent(hospitalId, userId, {
      entryType,
      analyserCode,
      description,
      engineerName,
      partsReplaced,
    });

    res.status(201).json({ success: true, data: log });
  } catch (error) {
    next(error);
  }
}
