import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { sendMail } from '../utils/mailer';
import { systemNote, withNote, TicketMessage } from '../modules/support/support.service';

const SLA_NOTE = 'SLA breached';

// Every 15 min — flag tickets past sla_due_at and notify the assignee and super admins (spec 15.1)
export async function runTicketSla(): Promise<{ flagged: number }> {
  const now = new Date();
  const tickets = await prisma.supportTicket.findMany({
    where: { status: { in: ['open', 'in_progress', 'waiting_on_hospital'] }, slaDueAt: { lt: now } },
    include: { hospital: { select: { name: true } }, assignee: { select: { email: true, status: true } } },
  });

  const superAdmins = await prisma.user.findMany({
    where: { role: 'super_admin', status: 'active' },
    select: { email: true },
  });

  let flagged = 0;
  for (const t of tickets) {
    const messages = (Array.isArray(t.messages) ? t.messages : []) as unknown as TicketMessage[];
    // The note is the flag, so each breach is reported once
    if (messages.some((m) => m.author_name === 'System' && m.text.startsWith(SLA_NOTE))) continue;

    await prisma.supportTicket.update({
      where: { id: t.id },
      data: { messages: withNote(t.messages, systemNote(`${SLA_NOTE} (was due ${t.slaDueAt.toISOString()})`)) },
    });

    const to = new Set(superAdmins.map((u) => u.email));
    if (t.assignee?.status === 'active') to.add(t.assignee.email);
    const subject = `SLA breached: ${t.ticketNo} — ${t.subject}`;
    const html = `<p>Ticket <b>${t.ticketNo}</b> from <b>${t.hospital.name}</b> (${t.priority} priority) passed its SLA at ${t.slaDueAt.toISOString()}.</p>`;
    for (const email of to) await sendMail({ to: email, subject, html });

    await audit({ hospitalId: t.hospitalId, action: 'ticket.sla_breached', module: 'support', entityId: t.id, newValues: { priority: t.priority } });
    flagged++;
  }
  return { flagged };
}
