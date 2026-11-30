import { Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { PASSWORD_REQUEST_TTL_HOURS } from '../../config/constants';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { generateTempPassword, hashPassword } from '../../utils/crypto';
import { sendTemplatedEmail } from '../../utils/mailer';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { getSecuritySettings, portalUrl } from '../../utils/platformSettings';
import { logger } from '../../utils/logger';
import type { PasswordRequestFilterInput, RejectPasswordRequestInput } from './password-requests.schemas';

/*
 * Hospital admin forgot-password approval (owner's rule, on top of spec 3.3):
 *   admin clicks "Forgot password" → a pending request appears on the Super Admin dashboard
 *   → super admin approves (temporary password generated, emailed, and shown once on screen)
 *     or rejects with a reason (admin is emailed)
 *   → admin logs in with the temporary password and must set a new one.
 */

const requestInclude = {
  user: { select: { id: true, name: true, email: true, mobile: true, status: true, lastLoginAt: true } },
  hospital: { select: { id: true, code: true, name: true, status: true } },
} as const;

function notFound(): Error {
  return Object.assign(new Error('Password request not found'), { status: 404, code: 'NOT_FOUND' });
}

// Called from forgot-password. One pending request per admin: asking again just keeps the existing one.
export async function createPasswordRequest(
  user: { id: string; name: string; email: string; role: string; hospitalId: string | null },
  ip?: string,
  userAgent?: string,
): Promise<void> {
  const pending = await prisma.passwordResetRequest.findFirst({ where: { userId: user.id, status: 'pending' } });
  if (pending) return;

  let request;
  try {
    request = await prisma.passwordResetRequest.create({
      data: { userId: user.id, hospitalId: user.hospitalId!, requestIp: ip ?? null, requestUserAgent: userAgent ?? null },
      include: { hospital: { select: { name: true, code: true } } },
    });
  } catch (err) {
    // Two requests at the same moment: the unique index keeps just one
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
    throw err;
  }

  await audit({
    userId: user.id, userRole: user.role, hospitalId: user.hospitalId, ip, userAgent,
    action: 'auth.password_reset_requested', module: 'auth', entityId: request.id,
    newValues: { approval: 'pending' },
  }, true);

  // Let the super admins know (self-mailing)
  const superAdmins = await prisma.user.findMany({ where: { role: 'super_admin', status: 'active', hospitalId: null }, select: { email: true } });
  for (const sa of superAdmins) {
    await sendTemplatedEmail('PASSWORD_RESET_REQUESTED', sa.email, {
      admin_name: user.name,
      admin_email: user.email,
      hospital_name: request.hospital.name,
      hospital_code: request.hospital.code,
      requested_at: request.createdAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
      review_url: `${env.APP_BASE_URL}/password-requests`,
    }).catch((err: unknown) => logger.error({ err }, 'Failed to notify super admin of password request'));
  }
}

export async function listPasswordRequests(query: PasswordRequestFilterInput) {
  const { skip, take, page, limit } = parsePagination(query as unknown as Record<string, unknown>);
  const where: Prisma.PasswordResetRequestWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.hospitalId) where.hospitalId = query.hospitalId;
  if (query.search) {
    where.OR = [
      { user: { name: { contains: query.search, mode: 'insensitive' } } },
      { user: { email: { contains: query.search, mode: 'insensitive' } } },
      { user: { mobile: { contains: query.search } } },
      { hospital: { name: { contains: query.search, mode: 'insensitive' } } },
      { hospital: { code: { contains: query.search, mode: 'insensitive' } } },
    ];
  }
  const [rows, total] = await Promise.all([
    prisma.passwordResetRequest.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: requestInclude }),
    prisma.passwordResetRequest.count({ where }),
  ]);
  return paginatedResponse(rows, total, page, limit);
}

export async function getPasswordRequest(id: string) {
  const row = await prisma.passwordResetRequest.findUnique({ where: { id }, include: requestInclude });
  if (!row) throw notFound();
  return row;
}

// Claims a pending request atomically, so two super admins cannot both decide it
async function claimPending(id: string, status: 'approved' | 'rejected', actorId: string, rejectReason?: string) {
  const row = await prisma.passwordResetRequest.findUnique({ where: { id }, include: requestInclude });
  if (!row) throw notFound();
  if (row.status !== 'pending') {
    throw Object.assign(new Error(`This request is already ${row.status}`), { status: 409, code: 'INVALID_STATUS' });
  }
  const claimed = await prisma.passwordResetRequest.updateMany({
    where: { id, status: 'pending' },
    data: { status, decidedBy: actorId, decidedAt: new Date(), rejectReason: rejectReason ?? null },
  });
  if (claimed.count === 0) throw Object.assign(new Error('This request was just decided by someone else'), { status: 409, code: 'INVALID_STATUS' });
  return row;
}

/**
 * Approve: generates a temporary password, emails it to the admin's registered email and
 * returns it once so the super admin can pass it on if the email does not arrive. It is
 * never stored in plain text or logged. The old password keeps working until it is used.
 */
export async function approvePasswordRequest(id: string, actorId: string) {
  const row = await getPasswordRequest(id);
  if (row.status === 'pending' && row.user.status !== 'active') {
    throw Object.assign(new Error('This admin is deactivated. Activate the admin before approving.'), { status: 409, code: 'INVALID_STATUS' });
  }
  const request = await claimPending(id, 'approved', actorId);

  const { temp_password_expiry_minutes: minutes } = await getSecuritySettings();
  const tempPassword = generateTempPassword();
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000);
  await prisma.user.update({
    where: { id: request.userId },
    data: { tempPasswordHash: await hashPassword(tempPassword), tempPasswordExpiresAt: expiresAt, updatedBy: actorId },
  });

  const emailSent = await sendTemplatedEmail('TEMP_PASSWORD', request.user.email, {
    name: request.user.name,
    temp_password: tempPassword,
    expiry_time: `${minutes} minutes (${expiresAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST)`,
    login_url: await portalUrl((await prisma.hospital.findUniqueOrThrow({ where: { id: request.hospitalId }, select: { subdomain: true } })).subdomain),
  });
  await prisma.passwordResetRequest.update({ where: { id }, data: { emailSent } });

  await audit({
    userId: actorId, hospitalId: request.hospitalId, action: 'password_request.approved', module: 'password_requests',
    entityId: id, newValues: { adminId: request.userId, adminEmail: request.user.email, emailSent },
  }, true);

  return {
    id,
    status: 'approved' as const,
    admin: { name: request.user.name, email: request.user.email, mobile: request.user.mobile },
    // Shown once: not stored in plain text anywhere
    tempPassword,
    expiresAt,
    emailSent,
  };
}

export async function rejectPasswordRequest(id: string, data: RejectPasswordRequestInput, actorId: string) {
  const request = await claimPending(id, 'rejected', actorId, data.reason);

  const emailSent = await sendTemplatedEmail('PASSWORD_RESET_DECLINED', request.user.email, {
    name: request.user.name,
    reason: data.reason,
  });
  await prisma.passwordResetRequest.update({ where: { id }, data: { emailSent } });

  await audit({
    userId: actorId, hospitalId: request.hospitalId, action: 'password_request.rejected', module: 'password_requests',
    entityId: id, newValues: { adminId: request.userId, reason: data.reason, emailSent },
  });
  return { id, status: 'rejected' as const, emailSent };
}

// Used by the temp-password cleanup job: pending requests older than the TTL expire
export async function expireOldPasswordRequests(): Promise<number> {
  const cutoff = new Date(Date.now() - PASSWORD_REQUEST_TTL_HOURS * 3600000);
  const old = await prisma.passwordResetRequest.findMany({ where: { status: 'pending', createdAt: { lt: cutoff } }, select: { id: true, hospitalId: true } });
  let expired = 0;
  for (const r of old) {
    const res = await prisma.passwordResetRequest.updateMany({ where: { id: r.id, status: 'pending' }, data: { status: 'expired' } });
    if (res.count === 0) continue;
    expired++;
    await audit({ hospitalId: r.hospitalId, action: 'password_request.expired', module: 'password_requests', entityId: r.id });
  }
  return expired;
}

export async function pendingPasswordRequestCount(): Promise<number> {
  return prisma.passwordResetRequest.count({ where: { status: 'pending' } });
}
