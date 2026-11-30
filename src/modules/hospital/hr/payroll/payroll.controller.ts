import { Request, Response, NextFunction } from 'express';
import * as service from './payroll.service';

function actorOf(req: Request): string {
  return (req as any).user?.sub || (req as any).user?.id || 'system';
}

function hospitalOf(req: Request): string {
  return (req as any).hospitalId;
}

export async function computePayrollHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.computePayrollRun(hospitalId, actorId, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function adjustPayslipHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const payslipId = String(req.params.id);

    const result = await service.adjustPayslip(hospitalId, actorId, payslipId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decidePayrollHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const runId = String(req.params.id);

    const result = await service.decidePayrollRun(hospitalId, actorId, runId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function handoverAccountsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const runId = String(req.params.id);

    const result = await service.handoverToAccounts(hospitalId, actorId, runId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function markPaidHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const runId = String(req.params.id);

    const result = await service.markPayrollPaid(hospitalId, actorId, runId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function releasePayslipsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const runId = String(req.params.id);

    const result = await service.releasePayslips(hospitalId, actorId, runId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listPayrollRunsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listPayrollRuns(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getPayrollRunByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const runId = String(req.params.id);

    const run = await (await import('../../../../db/prisma')).prisma.payrollRun.findFirst({
      where: { id: runId, hospitalId },
      include: {
        paymentOut: true,
      },
    });

    if (!run) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Payroll run not found' });
      return;
    }

    res.json({ success: true, data: run });
  } catch (err) {
    next(err);
  }
}

export async function listPayslipsForRunHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const runId = String(req.params.id);

    const result = await service.listPayslipsForRun(hospitalId, runId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getPayslipByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const payslipId = String(req.params.id);

    const result = await service.getPayslipById(hospitalId, payslipId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPayslipPdfHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const payslipId = String(req.params.id);

    const buffer = await service.generatePayslipPdfBuffer(hospitalId, payslipId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="payslip-${payslipId}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function requestSalaryAdvanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.requestSalaryAdvance(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listSalaryAdvancesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listSalaryAdvances(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function approveSalaryAdvanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const advanceId = String(req.params.id);

    const result = await service.approveSalaryAdvance(hospitalId, actorId, advanceId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function disburseSalaryAdvanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const advanceId = String(req.params.id);

    const result = await service.disburseSalaryAdvance(hospitalId, actorId, advanceId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function exportBankTransferSheetHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const runId = String(req.params.id);

    const csv = await service.exportBankTransferSheet(hospitalId, runId);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="bank-transfer-run-${runId}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

export async function exportStatutoryReturnHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const runId = String(req.params.id);
    const type = (req.query.type as any) || 'epfo';

    const csv = await service.exportStatutoryReturn(hospitalId, runId, type);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="statutory-${type}-run-${runId}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}
