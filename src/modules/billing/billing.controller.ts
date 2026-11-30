import { Request, Response } from 'express';
import * as service from './billing.service';

// Helper to cast req.params values (Express 5 types them as string | string[])
const param = (req: Request, key: string): string => req.params[key] as string;

const ok = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data });

const fail = (res: Response, err: unknown) => {
  const e = err as { status?: number; code?: string; message?: string };
  res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'An error occurred' });
};

export const listInvoices = async (req: Request, res: Response) => {
  try { ok(res, await service.listInvoices(req.query as unknown as Parameters<typeof service.listInvoices>[0])); }
  catch (e) { fail(res, e); }
};

export const createInvoice = async (req: Request, res: Response) => {
  try { ok(res, await service.createInvoice(req.body, req.user!.sub), 201); }
  catch (e) { fail(res, e); }
};

export const generateRenewals = async (req: Request, res: Response) => {
  try { ok(res, await service.generateRenewalInvoices(req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};

export const exportInvoices = async (req: Request, res: Response) => {
  try {
    const buffer = await service.exportInvoices(req.query as unknown as Parameters<typeof service.exportInvoices>[0]);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="invoices.xlsx"');
    res.send(buffer);
  } catch (e) { fail(res, e); }
};

export const getInvoice = async (req: Request, res: Response) => {
  try { ok(res, await service.getInvoice(param(req, 'id'))); }
  catch (e) { fail(res, e); }
};

export const updateInvoice = async (req: Request, res: Response) => {
  try { ok(res, await service.updateInvoice(param(req, 'id'), req.body, req.user!.sub)); }
  catch (e) { fail(res, e); }
};

export const issueInvoice = async (req: Request, res: Response) => {
  try { ok(res, await service.issueInvoice(param(req, 'id'), req.user!.sub)); }
  catch (e) { fail(res, e); }
};

export const downloadPdf = async (req: Request, res: Response) => {
  try {
    const id = param(req, 'id');
    const buffer = await service.downloadInvoicePdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${id}.pdf"`);
    res.send(buffer);
  } catch (e) { fail(res, e); }
};

export const emailInvoice = async (req: Request, res: Response) => {
  try { await service.emailInvoice(param(req, 'id'), req.user!.sub); ok(res, { message: 'Invoice emailed' }); }
  catch (e) { fail(res, e); }
};

export const recordPayment = async (req: Request, res: Response) => {
  try { await service.recordPayment(param(req, 'id'), req.body, req.user!.sub); ok(res, { message: 'Payment recorded' }); }
  catch (e) { fail(res, e); }
};

export const sendReminder = async (req: Request, res: Response) => {
  try { await service.sendReminder(param(req, 'id'), req.user!.sub); ok(res, { message: 'Reminder sent' }); }
  catch (e) { fail(res, e); }
};

export const cancelInvoice = async (req: Request, res: Response) => {
  try { await service.cancelInvoice(param(req, 'id'), req.body, req.user!.sub); ok(res, { message: 'Invoice cancelled' }); }
  catch (e) { fail(res, e); }
};

export const paymentWebhook = async (req: Request, res: Response) => {
  try {
    const signature = (req.headers['x-razorpay-signature'] ?? '') as string;
    // Raw bytes captured by express.json (see app.ts); the signature is over the exact body
    const rawBody = req.rawBody?.toString('utf8') ?? '';
    await service.handleWebhook(rawBody, signature);
    res.json({ status: 'ok' });
  } catch (e) { fail(res, e); }
};
