import { Request, Response, NextFunction } from 'express';
import { hospitalOf, actorOf } from '../common/dataScope';
import * as selfService from './selfService.service';

export async function getProfileHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const profile = await selfService.getMyProfile(hospitalId, userId);
    res.json({ success: true, profile });
  } catch (err) {
    next(err);
  }
}

export async function getRosterHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const shifts = await selfService.getMyRoster(hospitalId, userId, {
      from: req.query.from as string,
      to: req.query.to as string,
      periodKey: req.query.periodKey as string,
    });
    res.json({ success: true, count: shifts.length, shifts });
  } catch (err) {
    next(err);
  }
}

export async function requestSwapHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const result = await selfService.requestMyShiftSwap(hospitalId, userId, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getLeaveBalancesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const balances = await selfService.getMyLeaveBalances(hospitalId, userId);
    res.json({ success: true, balances });
  } catch (err) {
    next(err);
  }
}

export async function getLeaveRequestsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const result = await selfService.getMyLeaveRequests(hospitalId, userId, {
      status: req.query.status as string,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function applyLeaveHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const result = await selfService.applyMyLeave(hospitalId, userId, req.body);
    res.status(201).json({ success: true, leaveRequest: result });
  } catch (err) {
    next(err);
  }
}

export async function getAttendanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const result = await selfService.getMyAttendance(hospitalId, userId, {
      month: req.query.month as string,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function recordPunchHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const record = await selfService.recordMyPunch(hospitalId, userId, req.body);
    res.status(201).json({ success: true, record });
  } catch (err) {
    next(err);
  }
}

export async function requestRegularisationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const record = await selfService.requestMyRegularisation(hospitalId, userId, req.body);
    res.json({ success: true, record });
  } catch (err) {
    next(err);
  }
}

export async function getPayslipsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const payslips = await selfService.getMyPayslips(hospitalId, userId);
    res.json({ success: true, count: payslips.length, payslips });
  } catch (err) {
    next(err);
  }
}

export async function downloadPayslipPdfHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const payslipId = String(req.params.id);

    const pdfBuffer = await selfService.downloadMyPayslipPdf(hospitalId, userId, payslipId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="payslip-${payslipId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function getMyShiftSwapsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const swaps = await selfService.getMyShiftSwaps(hospitalId, userId);
    res.json({ success: true, count: swaps.length, swaps });
  } catch (err) {
    next(err);
  }
}

export async function getMyResignationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const resignation = await selfService.getMyResignationStatus(hospitalId, userId);
    res.json({ success: true, ...resignation });
  } catch (err) {
    next(err);
  }
}

export async function applyMyResignationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const result = await selfService.applyMyResignation(hospitalId, userId, req.body);
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function downloadMyExperienceLetterHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const pdfBuffer = await selfService.downloadMyExperienceLetterPdf(hospitalId, userId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="experience-letter.pdf"');
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function downloadMyRelievingLetterHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const pdfBuffer = await selfService.downloadMyRelievingLetterPdf(hospitalId, userId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="relieving-letter.pdf"');
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function downloadMyAppointmentLetterHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const userId = actorOf(req);
    const pdfBuffer = await selfService.downloadMyAppointmentLetterPdf(hospitalId, userId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="appointment-letter.pdf"');
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

