import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { prisma } from '../../db/prisma';
import {
  hashPassword,
  verifyPassword,
  generateTempPassword,
  generateRefreshToken,
  hashRefreshToken,
} from '../../utils/crypto';
import { audit } from '../../utils/audit';
import { createPasswordRequest } from '../password-requests/password-requests.service';
import { getSecuritySettings as loadSecurity, passwordProblem } from '../../utils/platformSettings';
import { sendTemplatedEmail } from '../../utils/mailer';
import { logger } from '../../utils/logger';
import type { LoginInput, ForgotPasswordInput, ChangePasswordInput, UpdateProfileInput } from './auth.schemas';

// ─── Helpers ─────────────────────────────────────────────────────────────────
// Lifetimes come from the Security settings card (defaults: env ACCESS_TOKEN_TTL / REFRESH_TOKEN_TTL_DAYS)
async function generateAccessToken(userId: string, role: string, hospitalId: string | null): Promise<string> {
  const { access_token_ttl_minutes } = await loadSecurity();
  return jwt.sign({ sub: userId, role, hospitalId }, env.JWT_ACCESS_SECRET, { expiresIn: access_token_ttl_minutes * 60 });
}

async function issueRefreshToken(
  userId: string,
  rememberMe: boolean,
  ip?: string,
  userAgent?: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateRefreshToken();
  const hash = hashRefreshToken(token);
  // "Remember me" keeps the session 30 days instead of the normal refresh lifetime (spec 3.1)
  const days = rememberMe ? 30 : (await loadSecurity()).refresh_token_ttl_days;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({
    data: { userId, tokenHash: hash, expiresAt, ip: ip ?? null, userAgent: userAgent ?? null },
  });
  return { token, expiresAt };
}

function findUserByEmailOrMobile(emailOrMobile: string) {
  const isEmail = emailOrMobile.includes('@');
  return prisma.user.findFirst({
    where: isEmail
      ? { email: { equals: emailOrMobile, mode: 'insensitive' } }
      : { mobile: emailOrMobile },
  });
}

async function getSecuritySettings() {
  const v = await loadSecurity();
  return {
    maxFailed: v.max_failed_logins,
    lockMinutes: v.lock_minutes,
    tempPasswordExpiryMinutes: v.temp_password_expiry_minutes,
  };
}

// Hospital admins of a suspended or terminated hospital cannot sign in (spec 5.4)
async function assertHospitalAllowsLogin(hospitalId: string | null): Promise<void> {
  if (!hospitalId) return;
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { status: true } });
  if (hospital && (hospital.status === 'suspended' || hospital.status === 'terminated')) {
    throw Object.assign(
      new Error(hospital.status === 'suspended' ? 'This hospital is suspended. Please contact support.' : 'This hospital account has been closed.'),
      { status: 403, code: hospital.status === 'suspended' ? 'HOSPITAL_SUSPENDED' : 'HOSPITAL_TERMINATED' },
    );
  }
}

// For an unknown mobile number, a stable look-alike masked address so the response
// does not reveal that the account does not exist
function decoyEmail(seed: string): string {
  const letters = 'abcdefghijklmnoprstuvwy';
  const digest = crypto.createHash('sha256').update(seed).digest();
  const local = Array.from(digest.subarray(0, 6 + (digest[6] % 5)), (b) => letters[b % letters.length]).join('');
  return `${local}@gmail.com`;
}

function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!user || !domain) return '••••@••••';
  return `${user.charAt(0)}${'•'.repeat(Math.max(1, user.length - 1))}@${domain}`;
}

// ─── Login ───────────────────────────────────────────────────────────────────
export async function login(
  input: LoginInput,
  ip?: string,
  userAgent?: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  mustChangePassword: boolean;
  user: { id: string; name: string; email: string; role: string };
}> {
  const { maxFailed, lockMinutes } = await getSecuritySettings();

  const user = await findUserByEmailOrMobile(input.emailOrMobile);

  if (!user || user.status !== 'active') {
    await audit({ action: 'auth.login_failed', module: 'auth', ip, userAgent }, true);
    throw Object.assign(new Error('Invalid credentials'), { status: 401, code: 'INVALID_CREDENTIALS' });
  }

  // Lockout check
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    await audit({ userId: user.id, userRole: user.role, action: 'auth.login_locked', module: 'auth', ip, userAgent }, true);
    throw Object.assign(new Error(`Account locked. Try again in ${minutesLeft} minutes`), { status: 401, code: 'ACCOUNT_LOCKED' });
  }

  // Check passwords
  const matchesMain = await verifyPassword(input.password, user.passwordHash);
  let usingTempPassword = false;

  if (!matchesMain) {
    // Check temporary password
    if (
      user.tempPasswordHash &&
      user.tempPasswordExpiresAt &&
      user.tempPasswordExpiresAt > new Date()
    ) {
      const matchesTemp = await verifyPassword(input.password, user.tempPasswordHash);
      if (matchesTemp) {
        usingTempPassword = true;
      }
    }

    if (!usingTempPassword) {
      const newCount = user.failedLoginCount + 1;
      const updates: Record<string, unknown> = { failedLoginCount: newCount };
      if (newCount >= maxFailed) {
        updates.lockedUntil = new Date(Date.now() + lockMinutes * 60 * 1000);
        updates.failedLoginCount = 0;
        await prisma.user.update({ where: { id: user.id }, data: updates });
        await audit({
          userId: user.id, userRole: user.role,
          action: 'auth.account_locked', module: 'auth', ip, userAgent,
          newValues: { reason: 'too_many_failed_logins' },
        }, true);
        throw Object.assign(new Error(`Account locked for ${lockMinutes} minutes after too many failed attempts`), { status: 401, code: 'ACCOUNT_LOCKED' });
      }
      await prisma.user.update({ where: { id: user.id }, data: updates });
      await audit({ userId: user.id, userRole: user.role, action: 'auth.login_failed', module: 'auth', ip, userAgent }, true);
      throw Object.assign(new Error('Invalid credentials'), { status: 401, code: 'INVALID_CREDENTIALS' });
    }
  }

  await assertHospitalAllowsLogin(user.hospitalId);

  // Success — reset failed count, handle temp password
  const updateData: Record<string, unknown> = {
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: new Date(),
  };

  if (usingTempPassword) {
    // The temporary password is used once: it becomes the current password (the old one
    // stops working) and the user must change it before doing anything else (spec 3.3)
    updateData.mustChangePassword = true;
    updateData.passwordHash = user.tempPasswordHash;
    updateData.tempPasswordHash = null;
    updateData.tempPasswordExpiresAt = null;
  }

  await prisma.user.update({ where: { id: user.id }, data: updateData });
  if (usingTempPassword) {
    await audit({ userId: user.id, userRole: user.role, action: 'auth.temp_password_used', module: 'auth', ip, userAgent }, true);
  }

  const { token: refreshToken, expiresAt: refreshExpiresAt } = await issueRefreshToken(
    user.id,
    input.rememberMe,
    ip,
    userAgent,
  );
  const accessToken = await generateAccessToken(user.id, user.role, user.hospitalId);

  await audit({
    userId: user.id, userRole: user.role, action: 'auth.login_success',
    module: 'auth', ip, userAgent,
  }, true);

  return {
    accessToken,
    refreshToken,
    refreshExpiresAt,
    mustChangePassword: usingTempPassword || user.mustChangePassword,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
}

// ─── Refresh token ────────────────────────────────────────────────────────────
export async function refreshAccessToken(
  rawToken: string,
  ip?: string,
): Promise<{ accessToken: string; newRefreshToken: string; expiresAt: Date }> {
  const hash = hashRefreshToken(rawToken);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });

  if (!stored || stored.revokedAt) {
    // Token reuse — revoke all sessions
    if (stored) {
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId },
        data: { revokedAt: new Date() },
      });
      await audit({ userId: stored.userId, action: 'auth.refresh_token_reuse_detected', module: 'auth', ip }, true);
    }
    throw Object.assign(new Error('Invalid refresh token'), { status: 401, code: 'INVALID_TOKEN' });
  }

  if (stored.expiresAt < new Date()) {
    throw Object.assign(new Error('Refresh token expired'), { status: 401, code: 'TOKEN_EXPIRED' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: stored.userId } });
  if (user.status !== 'active') {
    throw Object.assign(new Error('Account is not active'), { status: 401, code: 'INVALID_TOKEN' });
  }
  await assertHospitalAllowsLogin(user.hospitalId);

  // Rotate: revoke old, issue new
  const newRawToken = generateRefreshToken();
  const newHash = hashRefreshToken(newRawToken);
  const newExpiresAt = new Date(stored.expiresAt.getTime()); // same expiry as original session

  const [newToken] = await prisma.$transaction([
    prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: newHash, expiresAt: newExpiresAt, ip: ip ?? null },
    }),
    prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    }),
  ]);

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { replacedBy: newToken.id },
  });

  const accessToken = await generateAccessToken(user.id, user.role, user.hospitalId);

  return { accessToken, newRefreshToken: newRawToken, expiresAt: newExpiresAt };
}

// ─── Logout ──────────────────────────────────────────────────────────────────
export async function logout(rawToken: string, userId: string, ip?: string): Promise<void> {
  const hash = hashRefreshToken(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hash, userId },
    data: { revokedAt: new Date() },
  });
  await audit({ userId, action: 'auth.logout', module: 'auth', ip }, false);
}

export async function logoutAll(userId: string, ip?: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await audit({ userId, action: 'auth.logout_all', module: 'auth', ip }, false);
}

// ─── Forgot password ──────────────────────────────────────────────────────────
export async function forgotPassword(
  input: ForgotPasswordInput,
  ip?: string,
  userAgent?: string,
): Promise<{ maskedEmail: string }> {
  const { tempPasswordExpiryMinutes } = await getSecuritySettings();

  const user = await findUserByEmailOrMobile(input.emailOrMobile);

  // Always return generic message — anti-enumeration
  if (!user || user.status !== 'active') {
    return { maskedEmail: maskEmail(input.emailOrMobile.includes('@') ? input.emailOrMobile : decoyEmail(input.emailOrMobile)) };
  }

  // Hospital admins: the request waits for a super admin to approve it (owner's rule);
  // platform staff and super admins get the temporary password straight away
  if (user.role === 'hospital_admin' && user.hospitalId) {
    await createPasswordRequest(user, ip, userAgent);
    return { maskedEmail: maskEmail(user.email) };
  }

  const tempPassword = generateTempPassword();
  const hash = await hashPassword(tempPassword);
  const expiry = new Date(Date.now() + tempPasswordExpiryMinutes * 60 * 1000);

  await prisma.user.update({
    where: { id: user.id },
    data: { tempPasswordHash: hash, tempPasswordExpiresAt: expiry },
  });

  const expiryTimeStr = expiry.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const sent = await sendTemplatedEmail('TEMP_PASSWORD', user.email, {
    name: user.name,
    temp_password: tempPassword,
    expiry_time: `${tempPasswordExpiryMinutes} minutes (${expiryTimeStr} IST)`,
    login_url: `${env.APP_BASE_URL}/login`,
  });

  if (!sent) {
    // Alert Super Admins through the audit log (email itself is failing); caller still gets the generic message
    logger.error({ userId: user.id }, 'Failed to send temp password email');
    await audit({ userId: user.id, userRole: user.role, action: 'auth.password_reset_email_failed', module: 'auth', ip }, false);
  }

  await audit({
    userId: user.id, userRole: user.role,
    action: 'auth.password_reset_requested', module: 'auth', ip,
  }, false);

  return { maskedEmail: maskEmail(user.email) };
}

// ─── Change password ──────────────────────────────────────────────────────────
export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  ip?: string,
  userAgent?: string,
  currentRefreshToken?: string,
): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  // Verify current password (main or temp)
  const matchesMain = await verifyPassword(input.currentPassword, user.passwordHash);
  let matchesTemp = false;
  if (!matchesMain && user.tempPasswordHash && user.tempPasswordExpiresAt && user.tempPasswordExpiresAt > new Date()) {
    matchesTemp = await verifyPassword(input.currentPassword, user.tempPasswordHash);
  }

  if (!matchesMain && !matchesTemp) {
    throw Object.assign(new Error('Current password is incorrect'), { status: 400, code: 'INVALID_CURRENT_PASSWORD' });
  }

  // New password must not equal the last password
  const sameAsLast = await verifyPassword(input.newPassword, user.passwordHash);
  if (sameAsLast) {
    throw Object.assign(new Error('New password must differ from the current password'), { status: 400, code: 'PASSWORD_SAME_AS_LAST' });
  }

  const problem = passwordProblem(input.newPassword, await loadSecurity());
  if (problem) throw Object.assign(new Error(problem), { status: 400, code: 'WEAK_PASSWORD' });

  const newHash = await hashPassword(input.newPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: newHash,
        tempPasswordHash: null,
        tempPasswordExpiresAt: null,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });
    // Revoke all other sessions; the one making this request stays signed in (spec 3.4)
    const keepHash = currentRefreshToken ? hashRefreshToken(currentRefreshToken) : undefined;
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(keepHash && { tokenHash: { not: keepHash } }) },
      data: { revokedAt: new Date() },
    });
  });

  await sendTemplatedEmail('PASSWORD_CHANGED', user.email, {
    name: user.name,
    time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    ip: ip ?? 'unknown',
  });

  await audit({
    userId, userRole: user.role,
    action: 'auth.password_changed', module: 'auth', ip, userAgent,
  }, true);
}

// ─── Profile ──────────────────────────────────────────────────────────────────
export async function getProfile(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true, name: true, email: true, mobile: true, role: true,
      status: true, lastLoginAt: true, mustChangePassword: true,
      hospitalId: true, createdAt: true,
    },
  });
}

export async function updateProfile(userId: string, input: UpdateProfileInput, actorId: string): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const oldValues = { name: user.name, mobile: user.mobile };

  if (input.mobile) {
    const existing = await prisma.user.findFirst({ where: { mobile: input.mobile, id: { not: userId } } });
    if (existing) throw Object.assign(new Error('Mobile number already in use'), { status: 409, code: 'CONFLICT' });
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      name: input.name ?? user.name,
      mobile: input.mobile ?? user.mobile,
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId, userRole: user.role,
    action: 'auth.profile_updated', module: 'auth',
    entityId: userId, oldValues, newValues: input,
  });
}
