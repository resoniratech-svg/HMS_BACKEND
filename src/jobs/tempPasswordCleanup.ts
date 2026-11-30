import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { expireOldPasswordRequests } from '../modules/password-requests/password-requests.service';

// Every 15 min — clear expired temporary passwords (spec 15.1), and expire hospital admins'
// password requests nobody approved within PASSWORD_REQUEST_TTL_HOURS
export async function runTempPasswordCleanup(): Promise<{ cleared: number; requestsExpired: number }> {
  const res = await prisma.user.updateMany({
    where: { tempPasswordHash: { not: null }, tempPasswordExpiresAt: { lt: new Date() } },
    data: { tempPasswordHash: null, tempPasswordExpiresAt: null },
  });
  if (res.count > 0) {
    await audit({ action: 'job.temp_password_cleanup', module: 'auth', newValues: { cleared: res.count } });
  }
  const requestsExpired = await expireOldPasswordRequests();
  return { cleared: res.count, requestsExpired };
}
