import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { todayIst } from './helpers';

// Daily 01:00 IST — issued invoices with due_date < today → overdue (spec 15.1)
export async function runInvoiceOverdue(): Promise<{ updated: number }> {
  const today = todayIst();
  const due = await prisma.invoice.findMany({
    where: { status: 'issued', dueDate: { lt: today } },
    select: { id: true, hospitalId: true, invoiceNo: true },
  });
  let updated = 0;
  for (const inv of due) {
    // Conditional update keeps the job safe to run twice
    const res = await prisma.invoice.updateMany({ where: { id: inv.id, status: 'issued' }, data: { status: 'overdue' } });
    if (res.count === 0) continue;
    updated++;
    await audit({
      hospitalId: inv.hospitalId, action: 'invoice.overdue', module: 'billing', entityId: inv.id,
      oldValues: { status: 'issued' }, newValues: { status: 'overdue', invoiceNo: inv.invoiceNo },
    });
  }
  return { updated };
}
