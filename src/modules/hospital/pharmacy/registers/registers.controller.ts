import { Request, Response } from 'express';
import { GetStatutoryRegisterQuerySchema } from './registers.schemas';
import * as regService from './registers.service';

export async function getScheduleH1Register(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = GetStatutoryRegisterQuerySchema.parse(req.query);

    if (query.format === 'pdf') {
      const pdf = await regService.generateScheduleH1Pdf(hospitalId, query);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="schedule_h1_register.pdf"');
      return res.send(pdf);
    }

    const data = await regService.getScheduleH1Register(hospitalId, query);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'SCHEDULE_H1_ERROR',
      message: err.message,
    });
  }
}

export async function getScheduleXRegister(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = GetStatutoryRegisterQuerySchema.parse(req.query);

    if (query.format === 'pdf') {
      const pdf = await regService.generateScheduleXPdf(hospitalId, query);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="schedule_x_register.pdf"');
      return res.send(pdf);
    }

    const data = await regService.getScheduleXRegister(hospitalId, query);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'SCHEDULE_X_ERROR',
      message: err.message,
    });
  }
}

export async function exportStatutoryRegister(req: Request, res: Response) {
  // Ensure query format defaults to 'pdf' for /export
  if (!req.query.format) {
    req.query.format = 'pdf';
  }
  const schedule = (req.query.schedule as string)?.toUpperCase();
  if (schedule === 'X') {
    return getScheduleXRegister(req, res);
  }
  return getScheduleH1Register(req, res);
}
