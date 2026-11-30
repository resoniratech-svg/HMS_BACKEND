import { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';

/**
 * Monthly 1st 00:01 IST:
 * - Copies active doctor target rules from previous month to current month if configured for auto-rollover
 */
export async function runDoctorTargetRollover(): Promise<Record<string, number>> {
  const now = new Date();
  const currentMonthDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));

  // Find all active doctor targets
  const activeTargets = await prisma.rule.findMany({
    where: {
      ruleType: 'doctor_target',
      status: 'active',
    },
  });

  let rolledOver = 0;

  for (const t of activeTargets) {
    const params = (t.params as any) || {};
    if (params.auto_rollover !== false) {
      // Check if current month target already exists
      const existing = await prisma.rule.findFirst({
        where: {
          hospitalId: t.hospitalId,
          ruleType: 'doctor_target',
          subjectId: t.subjectId,
          periodMonth: currentMonthDate,
        },
      });

      if (!existing) {
        await prisma.rule.create({
          data: {
            hospitalId: t.hospitalId,
            ruleType: 'doctor_target',
            subjectType: t.subjectType,
            subjectId: t.subjectId,
            periodMonth: currentMonthDate,
            params: t.params as Prisma.InputJsonValue,
            effectiveFrom: currentMonthDate,
            status: 'active',
          },
        });
        rolledOver++;
      }
    }
  }

  await audit({
    userRole: 'system',
    action: 'hospital.job.doctor_targets_rolled_over',
    module: 'jobs',
    newValues: { rolledOver },
  });

  return { rolledOver };
}
