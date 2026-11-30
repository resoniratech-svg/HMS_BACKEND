import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';

// Daily 02:00 IST — delete refresh tokens that expired more than 30 days ago (spec 15.1)
export async function runSessionCleanup(): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - 30 * 86400000);
  const res = await prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: cutoff } } });
  if (res.count > 0) {
    await audit({ action: 'job.session_cleanup', module: 'auth', newValues: { deleted: res.count } });
  }
  return { deleted: res.count };
}
