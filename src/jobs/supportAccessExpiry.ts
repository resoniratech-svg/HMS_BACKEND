import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { systemNote, withNote } from '../modules/support/support.service';

// Every 15 min — approved support access past access_expires_at → expired, noted on the ticket (spec 15.1)
export async function runSupportAccessExpiry(): Promise<{ expired: number }> {
  const now = new Date();
  const tickets = await prisma.supportTicket.findMany({
    where: { accessStatus: 'approved', accessExpiresAt: { lt: now } },
    select: { id: true, hospitalId: true, messages: true },
  });
  let expired = 0;
  for (const t of tickets) {
    const res = await prisma.supportTicket.updateMany({
      where: { id: t.id, accessStatus: 'approved' },
      data: { accessStatus: 'expired' },
    });
    if (res.count === 0) continue;
    await prisma.supportTicket.update({
      where: { id: t.id },
      data: { messages: withNote(t.messages, systemNote('Support access window expired')) },
    });
    await audit({ hospitalId: t.hospitalId, action: 'ticket.access_expired', module: 'support', entityId: t.id });
    expired++;
  }
  return { expired };
}
