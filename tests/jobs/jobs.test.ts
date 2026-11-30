jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { prisma, createPlan, createHospital, createUser, cleanup } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';
import { JOBS } from '../../src/jobs';
import { runInvoiceOverdue } from '../../src/jobs/invoiceOverdue';
import { runHospitalStatus } from '../../src/jobs/hospitalStatus';
import { runPaymentReminders } from '../../src/jobs/paymentReminders';
import { runTrialEnding } from '../../src/jobs/trialEnding';
import { runSupportAccessExpiry } from '../../src/jobs/supportAccessExpiry';
import { runTicketSla } from '../../src/jobs/ticketSla';
import { runTempPasswordCleanup } from '../../src/jobs/tempPasswordCleanup';
import { todayIst, addDays } from '../../src/utils/dates';

let seq = 0;
async function invoice(hospitalId: string, planId: string, status: string, dueDate: Date) {
  seq++;
  return prisma.invoice.create({
    data: {
      invoiceNo: `TEST/JOB/${Date.now()}${seq}`, hospitalId, planId, billingCycle: 'monthly',
      periodFrom: todayIst(), periodTo: addDays(todayIst(), 30),
      amount: 100, taxableAmount: 100, gstPercent: 18, igst: 18, total: 118,
      status, issueDate: addDays(dueDate, -7), dueDate,
    },
  });
}

describe('Background jobs (spec 15.1)', () => {
  let planId: string;
  const hospitalIds: string[] = [];
  const userIds: string[] = [];

  beforeAll(async () => {
    planId = (await createPlan()).id;
  });

  afterAll(async () => {
    await cleanup({ hospitalIds, userIds, planIds: [planId] });
    await prisma.$disconnect();
  });

  it('registers all background jobs on the spec schedule', () => {
    expect(Object.fromEntries(Object.entries(JOBS).map(([k, v]) => [k, v.schedule]))).toEqual({
      'invoice-overdue': '0 1 * * *',
      'hospital-status': '15 1 * * *',
      'payment-reminders': '0 9 * * *',
      'trial-ending': '0 9 * * *',
      'support-access-expiry': '*/15 * * * *',
      'ticket-sla': '*/15 * * * *',
      'temp-password-cleanup': '*/15 * * * *',
      'session-cleanup': '0 2 * * *',
      'hr-attendance-reconciliation': '0 2 * * *',
      'hr-credentials-expiry': '0 6 * * *',
      'hr-exit-deactivations': '0 1 * * *',
    });
  });

  it('invoice overdue: issued past due → overdue, and running twice changes nothing more', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const past = await invoice(h.id, planId, 'issued', addDays(todayIst(), -1));
    const today = await invoice(h.id, planId, 'issued', todayIst());

    await runInvoiceOverdue();
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: past.id } })).status).toBe('overdue');
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: today.id } })).status).toBe('issued');

    const before = await prisma.auditLog.count({ where: { entityId: past.id, action: 'invoice.overdue' } });
    await runInvoiceOverdue();
    expect(await prisma.auditLog.count({ where: { entityId: past.id, action: 'invoice.overdue' } })).toBe(before);
    const row = await prisma.auditLog.findFirstOrThrow({ where: { entityId: past.id, action: 'invoice.overdue' } });
    expect(row.userRole).toBe('system');
  });

  it('hospital status: overdue → grace, grace past grace days → suspended, ended trial → suspended', async () => {
    const active = await createHospital(planId, { status: 'active' });
    const longGrace = await createHospital(planId, { status: 'grace' });
    const trial = await createHospital(planId, { status: 'trial', trialEndsAt: addDays(todayIst(), -1) });
    hospitalIds.push(active.id, longGrace.id, trial.id);
    await invoice(active.id, planId, 'overdue', addDays(todayIst(), -2));
    await invoice(longGrace.id, planId, 'overdue', addDays(todayIst(), -30));

    (sendTemplatedEmail as jest.Mock).mockClear();
    await runHospitalStatus();

    expect((await prisma.hospital.findUniqueOrThrow({ where: { id: active.id } })).status).toBe('grace');
    expect((await prisma.hospital.findUniqueOrThrow({ where: { id: longGrace.id } })).status).toBe('suspended');
    expect((await prisma.hospital.findUniqueOrThrow({ where: { id: trial.id } })).status).toBe('suspended');
    const suspendedMails = (sendTemplatedEmail as jest.Mock).mock.calls.filter((c) => c[0] === 'HOSPITAL_SUSPENDED');
    expect(suspendedMails).toHaveLength(2);

    // Idempotent: a second run sends nothing new
    (sendTemplatedEmail as jest.Mock).mockClear();
    await runHospitalStatus();
    expect((sendTemplatedEmail as jest.Mock).mock.calls.filter((c) => [longGrace.email, trial.email].includes(c[1]))).toHaveLength(0);
  });

  it('payment reminders: sent on configured days, once per day', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const inv = await invoice(h.id, planId, 'issued', addDays(todayIst(), 3)); // 3 days before due is a default reminder day

    (sendTemplatedEmail as jest.Mock).mockClear();
    await runPaymentReminders();
    await runPaymentReminders();
    const calls = (sendTemplatedEmail as jest.Mock).mock.calls.filter((c) => c[0] === 'PAYMENT_REMINDER' && c[1] === h.email);
    expect(calls).toHaveLength(1);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } })).remindersSent).toBe(1);
  });

  it('trial ending: emails 7 days before', async () => {
    const h = await createHospital(planId, { status: 'trial', trialEndsAt: addDays(todayIst(), 7) });
    hospitalIds.push(h.id);
    (sendTemplatedEmail as jest.Mock).mockClear();
    await runTrialEnding();
    await runTrialEnding();
    expect((sendTemplatedEmail as jest.Mock).mock.calls.filter((c) => c[0] === 'TRIAL_ENDING' && c[1] === h.email)).toHaveLength(1);
  });

  it('support access expiry and ticket SLA add notes to the ticket', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const t = await prisma.supportTicket.create({
      data: {
        ticketNo: `TKTJ${Date.now()}`.slice(0, 20), hospitalId: h.id, subject: 'Test', description: 'Test',
        category: 'bug', priority: 'critical', slaDueAt: new Date(Date.now() - 60000),
        accessStatus: 'approved', accessHours: 1, accessExpiresAt: new Date(Date.now() - 1000),
      },
    });

    await runSupportAccessExpiry();
    await runTicketSla();
    await runTicketSla();

    const after = await prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.accessStatus).toBe('expired');
    const notes = (after.messages as Array<{ text: string; kind: string }>).map((m) => m.text);
    expect(notes.some((n) => n.includes('expired'))).toBe(true);
    expect(notes.filter((n) => n.startsWith('SLA breached'))).toHaveLength(1);
  });

  it('temp password cleanup clears expired temporary passwords', async () => {
    const u = await createUser('support_engineer');
    userIds.push(u.id);
    await prisma.user.update({ where: { id: u.id }, data: { tempPasswordHash: 'x', tempPasswordExpiresAt: new Date(Date.now() - 1000) } });
    await runTempPasswordCleanup();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).tempPasswordHash).toBeNull();
  });
});
