import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { logger } from '../../utils/logger';

/**
 * Daily 23:55 IST Night Audit:
 * - Scans for unclosed cash ledgers across all hospitals
 * - Generates notification alerts for receptionists and hospital admins
 * - Audits night audit ledger status
 */
export async function runReceptionNightAudit(): Promise<Record<string, number>> {
  const unclosedLedgers = await prisma.cashLedger.findMany({
    where: {
      status: 'open',
    },
    include: {
      counter: { select: { id: true, code: true, name: true } },
      user: { select: { id: true, name: true, employeeCode: true } },
    },
  });

  let warningsIssued = 0;

  for (const ledger of unclosedLedgers) {
    try {
      // Issue notification to the cashier / receptionist
      await prisma.notification.create({
        data: {
          hospitalId: ledger.hospitalId,
          userId: ledger.userId,
          type: 'ledger_unclosed_warning',
          title: `Unclosed Cash Ledger: ${ledger.ledgerNo}`,
          body: `Counter ${ledger.counter?.name ?? 'Counter'} shift drawer was not closed before night audit. Please perform cash count and close shift.`,
          link: `/reception/cash-ledger/${ledger.id}`,
          data: {
            ledgerId: ledger.id,
            ledgerNo: ledger.ledgerNo,
            openedAt: ledger.openedAt,
          },
        },
      });
      warningsIssued++;
    } catch (err) {
      logger.error({ err, ledgerId: ledger.id }, 'Failed to create unclosed ledger notification');
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.reception_night_audit',
    module: 'jobs',
    newValues: {
      unclosedLedgersCount: unclosedLedgers.length,
      warningsIssued,
    },
  });

  return {
    unclosedLedgersCount: unclosedLedgers.length,
    warningsIssued,
  };
}
