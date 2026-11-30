import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { sendTemplatedEmail } from '../utils/mailer';
import { todayIst, addDays, getBillingSettings, getSupportContact } from './helpers';

async function suspend(hospital: { id: string; name: string; email: string; status: string }, reason: string, contact: string): Promise<boolean> {
  const res = await prisma.hospital.updateMany({
    where: { id: hospital.id, status: hospital.status },
    data: { status: 'suspended', suspendedAt: new Date(), statusReason: reason },
  });
  if (res.count === 0) return false;
  await audit({
    hospitalId: hospital.id, action: 'hospital.auto_suspended', module: 'hospitals', entityId: hospital.id,
    oldValues: { status: hospital.status }, newValues: { status: 'suspended', reason },
  });
  await sendTemplatedEmail('HOSPITAL_SUSPENDED', hospital.email, { hospital_name: hospital.name, reason, contact });
  return true;
}

/**
 * Daily 01:15 IST (spec 15.1):
 *  - trial ended without a paid invoice → suspended
 *  - active hospital with an overdue invoice → grace
 *  - grace longer than billing.grace_days (counted from the oldest overdue due date) → suspended
 */
export async function runHospitalStatus(): Promise<{ trialSuspended: number; toGrace: number; graceSuspended: number }> {
  const today = todayIst();
  const billing = await getBillingSettings();
  const contact = await getSupportContact();
  let trialSuspended = 0;
  let toGrace = 0;
  let graceSuspended = 0;

  // 1. Trials that have ended
  const trials = await prisma.hospital.findMany({
    where: { status: 'trial', trialEndsAt: { lt: today } },
    select: { id: true, name: true, email: true, status: true },
  });
  for (const h of trials) {
    const paid = await prisma.invoice.count({ where: { hospitalId: h.id, status: 'paid' } });
    if (paid === 0 && await suspend(h, 'Trial period ended without payment', contact)) trialSuspended++;
  }

  // 2. Active hospitals with an overdue invoice
  const overdueActive = await prisma.hospital.findMany({
    where: { status: 'active', invoices: { some: { status: 'overdue' } } },
    select: { id: true },
  });
  for (const h of overdueActive) {
    const res = await prisma.hospital.updateMany({
      where: { id: h.id, status: 'active' },
      data: { status: 'grace', statusReason: 'Subscription invoice overdue' },
    });
    if (res.count === 0) continue;
    toGrace++;
    await audit({
      hospitalId: h.id, action: 'hospital.grace', module: 'hospitals', entityId: h.id,
      oldValues: { status: 'active' }, newValues: { status: 'grace' },
    });
  }

  // 3. Grace period over
  if (billing.suspend_after_grace) {
    const graceHospitals = await prisma.hospital.findMany({
      where: { status: 'grace' },
      select: { id: true, name: true, email: true, status: true },
    });
    for (const h of graceHospitals) {
      const oldest = await prisma.invoice.findFirst({
        where: { hospitalId: h.id, status: 'overdue' },
        orderBy: { dueDate: 'asc' },
        select: { dueDate: true },
      });
      if (!oldest?.dueDate) continue;
      // Grace starts the day after the due date
      const graceEnd = addDays(oldest.dueDate, Number(billing.grace_days) + 1);
      if (today > graceEnd && await suspend(h, 'Subscription payment overdue beyond the grace period', contact)) graceSuspended++;
    }
  }

  return { trialSuspended, toGrace, graceSuspended };
}
