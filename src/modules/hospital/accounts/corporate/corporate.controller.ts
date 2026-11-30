import { Request, Response, NextFunction } from 'express';
import * as corporateService from './corporate.service';
import {
  CreateCorporateCaseSchema,
  ListCorporateCasesQuerySchema,
  GenerateCorporateInvoiceSchema,
  ListCorporateInvoicesQuerySchema,
  CorporateInvoicePaymentSchema,
  TdsCreditNoteSchema,
  SendCorporateReminderSchema,
} from './corporate.schemas';

export async function createCorporateCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const body = CreateCorporateCaseSchema.parse(req.body);
    const result = await corporateService.createCorporateCase(hospitalId, body, userId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listCorporateCases(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = ListCorporateCasesQuerySchema.parse(req.query);
    const result = await corporateService.listCorporateCases(hospitalId, query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function listCorporateCompanies(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const result = await corporateService.listCorporateCompanies(hospitalId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getUnbilledCorporateBills(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const companyPartyId = req.params.companyPartyId as string;
    const result = await corporateService.getUnbilledCorporateBills(hospitalId, companyPartyId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function generateCorporateInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const body = GenerateCorporateInvoiceSchema.parse(req.body);
    const result = await corporateService.generateCorporateInvoice(hospitalId, body, userId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listCorporateInvoices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = ListCorporateInvoicesQuerySchema.parse(req.query);
    const result = await corporateService.listCorporateInvoices(hospitalId, query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getCorporateInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;
    const result = await corporateService.getCorporateInvoiceById(hospitalId, id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function sendCorporateInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const result = await corporateService.sendCorporateInvoice(hospitalId, id, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function receiveCorporatePayment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = CorporateInvoicePaymentSchema.parse(req.body);
    const result = await corporateService.receiveCorporatePayment(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function cancelCorporateInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const result = await corporateService.cancelCorporateInvoice(hospitalId, id, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCorporateStatement(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const companyPartyId = req.params.companyPartyId as string;
    const result = await corporateService.getCorporateStatement(hospitalId, companyPartyId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordTdsCredit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const body = TdsCreditNoteSchema.parse(req.body);
    const result = await corporateService.recordTdsCredit(hospitalId, id, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function sendCorporateReminder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const companyPartyId = req.params.companyPartyId as string;
    const body = SendCorporateReminderSchema.parse(req.body);
    const result = await corporateService.sendCorporateReminder(hospitalId, companyPartyId, body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function downloadCorporateInvoicePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;
    const pdfBuffer = await corporateService.generateCorporateInvoicePdf(hospitalId, id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="corporate_invoice_${id}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function updateCorporateAuthorisation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const id = req.params.id as string;
    const result = await corporateService.updateCorporateAuthorisation(hospitalId, id, req.body, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestCorporateInvoiceWriteOff(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).hospitalUser || (req as any).user;
    const actor = {
      sub: user?.sub || '',
      role: user?.role || '',
      subRole: user?.subRole,
      branchId: user?.branchId || null,
    };
    const id = req.params.id as string;
    const { reason, notes } = req.body;
    const result = await corporateService.requestCorporateInvoiceWriteOff(hospitalId, id, { reason, notes }, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
