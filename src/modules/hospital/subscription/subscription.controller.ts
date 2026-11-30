import { Request, Response, NextFunction } from 'express';
import * as subService from './subscription.service';

export async function getPackageInfo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const info = await subService.getPackageInfo(hospitalId);
    res.json({ success: true, data: info });
  } catch (err) {
    next(err);
  }
}

export async function getInvoices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const invoices = await subService.getInvoices(hospitalId);
    res.json({ success: true, invoices });
  } catch (err) {
    next(err);
  }
}

export async function getInvoicePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const buffer = await subService.getInvoicePdf(hospitalId, req.params.id as string);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="invoice-${req.params.id}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function createUpgradeRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const ticket = await subService.createUpgradeRequest(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: ticket });
  } catch (err) {
    next(err);
  }
}

export async function getSupportTickets(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const tickets = await subService.getSupportTickets(hospitalId);
    res.json({ success: true, tickets });
  } catch (err) {
    next(err);
  }
}

export async function getSupportTicket(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ticket = await subService.getSupportTicket(hospitalId, req.params.id as string);
    res.json({ success: true, data: ticket });
  } catch (err) {
    next(err);
  }
}

export async function createSupportTicket(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const ticket = await subService.createSupportTicket(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: ticket });
  } catch (err) {
    next(err);
  }
}

export async function addTicketMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await subService.addTicketMessage(hospitalId, req.params.id as string, req.body.text, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getAnnouncements(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await subService.getAnnouncements();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
