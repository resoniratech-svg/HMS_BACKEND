import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { sendTemplatedEmail } from '../utils/mailer';
import { todayIst, addDays, formatDateIn, alreadyDoneToday } from './helpers';

const DAYS_BEFORE = [7, 3, 1];

// Daily 09:00 IST — TRIAL_ENDING 7, 3 and 1 days before the trial ends (spec 15.1)
export async function runTrialEnding(): Promise<{ sent: number }> {
  const today = todayIst();
  let sent = 0;
  for (const days of DAYS_BEFORE) {
    const hospitals = await prisma.hospital.findMany({
      where: { status: 'trial', trialEndsAt: addDays(today, days) },
      select: { id: true, name: true, email: true, trialEndsAt: true },
    });
    for (const h of hospitals) {
      if (await alreadyDoneToday('hospital.trial_ending_sent', h.id)) continue;
      const ok = await sendTemplatedEmail('TRIAL_ENDING', h.email, {
        hospital_name: h.name,
        end_date: formatDateIn(h.trialEndsAt),
        days: String(days),
      });
      if (!ok) continue;
      await audit({ hospitalId: h.id, action: 'hospital.trial_ending_sent', module: 'hospitals', entityId: h.id, newValues: { days } });
      sent++;
    }
  }
  return { sent };
}
