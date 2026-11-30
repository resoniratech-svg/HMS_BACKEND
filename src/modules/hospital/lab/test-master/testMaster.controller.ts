import { Request, Response, NextFunction } from 'express';
import * as testMasterService from './testMaster.service';

export async function getTestMaster(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const section = req.query.section as string | undefined;
    const query = (req.query.q || req.query.search) as string | undefined;
    const tests = await testMasterService.listTestMaster(hospitalId, section, query);
    res.json({ success: true, data: tests });
  } catch (error) {
    next(error);
  }
}

export async function getTestByCode(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const code = req.params.code as string;
    const test = await testMasterService.getTestByCode(hospitalId, code);
    res.json({ success: true, data: test });
  } catch (error) {
    next(error);
  }
}

export async function postLocalTest(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const created = await testMasterService.createLocalTest(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    next(error);
  }
}

export async function putHospitalTest(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const code = req.params.code as string;
    const updated = await testMasterService.updateHospitalTest(hospitalId, userId, code, req.body);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function deleteHospitalTest(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const code = req.params.code as string;
    const result = await testMasterService.deleteHospitalTest(hospitalId, userId, code);
    res.json(result);
  } catch (error) {
    next(error);
  }
}
