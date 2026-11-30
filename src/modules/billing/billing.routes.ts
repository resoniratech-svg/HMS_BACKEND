import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { uuidParams } from '../../middleware/uuidParams';
import {
  CreateInvoiceSchema, UpdateInvoiceSchema, RecordPaymentSchema,
  CancelInvoiceSchema, GenerateRenewalsSchema,
} from './billing.schemas';
import * as ctrl from './billing.controller';

const router = Router();
uuidParams(router, 'id');
const guard = [authenticate, requirePasswordChanged, authorize('billing', 'read')];
const writeGuard = [authenticate, requirePasswordChanged, authorize('billing', 'write')];

// Invoice routes
router.get('/invoices', ...guard, ctrl.listInvoices);
router.post('/invoices', ...writeGuard, validate(CreateInvoiceSchema), ctrl.createInvoice);
router.post('/invoices/generate-renewals', ...writeGuard, validate(GenerateRenewalsSchema), ctrl.generateRenewals);
router.get('/invoices/export', ...guard, ctrl.exportInvoices);
router.get('/invoices/:id', ...guard, ctrl.getInvoice);
router.patch('/invoices/:id', ...writeGuard, validate(UpdateInvoiceSchema), ctrl.updateInvoice);
router.post('/invoices/:id/issue', ...writeGuard, ctrl.issueInvoice);
router.get('/invoices/:id/pdf', ...guard, ctrl.downloadPdf);
router.post('/invoices/:id/email', ...writeGuard, ctrl.emailInvoice);
router.post('/invoices/:id/payment', ...writeGuard, validate(RecordPaymentSchema), ctrl.recordPayment);
router.post('/invoices/:id/payments', ...writeGuard, validate(RecordPaymentSchema), ctrl.recordPayment);
router.post('/invoices/:id/reminder', ...writeGuard, ctrl.sendReminder);
router.post('/invoices/:id/reminders', ...writeGuard, ctrl.sendReminder);
router.post('/invoices/:id/cancel', ...writeGuard, validate(CancelInvoiceSchema), ctrl.cancelInvoice);

// Webhook — no auth, signature-verified instead
router.post('/payments/webhook', ctrl.paymentWebhook);

export default router;
