import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { sendTemplatedEmail } from '../utils/mailer';
import { todayIst, daysBetween, formatDateIn, getBillingSettings, alreadyDoneToday } from './helpers';

// Daily 09:00 IST — PAYMENT_REMINDER on the configured days before and after the due date (spec 15.1)
export async function runPaymentReminders(): Promise<{ sent: number }> {
  const today = todayIst();
  const billing = await getBillingSettings();
  const before = (billing.reminder_days_before_due ?? []).map(Number);
  const after = (billing.reminder_days_after_due ?? []).map(Number);

  const invoices = await prisma.invoice.findMany({
    where: { status: { in: ['issued', 'overdue'] }, dueDate: { not: null } },
    include: { hospital: { select: { name: true, email: true } } },
  });

  let sent = 0;
  for (const inv of invoices) {
    const daysToDue = daysBetween(today, inv.dueDate!);
    const isBefore = daysToDue > 0 && before.includes(daysToDue);
    const isAfter = daysToDue < 0 && after.includes(-daysToDue);
    if (!isBefore && !isAfter) continue;
    if (await alreadyDoneToday('invoice.reminder_sent', inv.id)) continue;

    const days = isBefore ? `due in ${daysToDue} day(s)` : `${-daysToDue} day(s) overdue`;
    const ok = await sendTemplatedEmail('PAYMENT_REMINDER', inv.hospital.email, {
      hospital_name: inv.hospital.name,
      invoice_no: inv.invoiceNo,
      total: `₹${Number(inv.total).toFixed(2)}`,
      due_date: formatDateIn(inv.dueDate),
      days,
    });
    if (!ok) continue;
    await prisma.invoice.update({ where: { id: inv.id }, data: { remindersSent: { increment: 1 }, lastReminderAt: new Date() } });
    await audit({ hospitalId: inv.hospitalId, action: 'invoice.reminder_sent', module: 'billing', entityId: inv.id, newValues: { days } });
    sent++;
  }
  return { sent };
}
