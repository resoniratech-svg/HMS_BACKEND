import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { hashPassword, generateTempPassword } from '../../utils/crypto';
import { sendTemplatedEmail, isSmtpConfigured } from '../../utils/mailer';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { env } from '../../config/env';
import { getSecuritySettings } from '../../utils/platformSettings';
import type { CreateUserInput, UpdateUserInput, UserFilterInput } from './users.schemas';

const SAFE_SELECT = {
  id: true, name: true, email: true, mobile: true, role: true,
  status: true, lastLoginAt: true, createdAt: true, mustChangePassword: true,
  failedLoginCount: true, lockedUntil: true,
};

async function assertNotLastSuperAdmin(userId: string, field: 'status' | 'role', newValue: string): Promise<void> {
  if (field === 'status' && newValue === 'inactive') {
    const activeAdmins = await prisma.user.count({
      where: { role: 'super_admin', status: 'active', hospitalId: null, id: { not: userId } },
    });
    if (activeAdmins === 0) {
      throw Object.assign(
        new Error('Cannot deactivate the last active super_admin'),
        { status: 422, code: 'LAST_SUPER_ADMIN' }
      );
    }
  }
  if (field === 'role' && newValue !== 'super_admin') {
    const otherSuperAdmins = await prisma.user.count({
      where: { role: 'super_admin', status: 'active', hospitalId: null, id: { not: userId } },
    });
    if (otherSuperAdmins === 0) {
      throw Object.assign(
        new Error('Cannot change the role of the last active super_admin'),
        { status: 422, code: 'LAST_SUPER_ADMIN' }
      );
    }
  }
}

function notFound(): Error {
  return Object.assign(new Error('User not found'), { status: 404, code: 'NOT_FOUND' });
}

// Platform users only (hospital_id = null, spec 12)
async function findPlatformUser(id: string) {
  const user = await prisma.user.findFirst({ where: { id, hospitalId: null } });
  if (!user) throw notFound();
  return user;
}

// Status shown in the list: locked (failed logins) takes precedence over active
function withDisplayStatus<T extends { status: string; lockedUntil: Date | null; passwordHash?: unknown }>(u: T) {
  const locked = u.status === 'active' && !!u.lockedUntil && u.lockedUntil > new Date();
  return { ...u, displayStatus: locked ? 'locked' : u.status };
}

export async function listUsers(query: UserFilterInput) {
  const { skip, take, page, limit } = parsePagination(query as Record<string, unknown>);
  const where: Record<string, unknown> = { hospitalId: null };

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { mobile: { contains: query.search } },
    ];
  }
  if (query.role) where.role = query.role;
  if (query.status === 'locked') {
    where.status = 'active';
    where.lockedUntil = { gt: new Date() };
  } else if (query.status) {
    where.status = query.status;
    // "active" excludes users who are currently locked
    if (query.status === 'active') where.AND = [{ OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }] }];
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, select: SAFE_SELECT }),
    prisma.user.count({ where }),
  ]);

  return paginatedResponse(users.map(withDisplayStatus), total, page, limit);
}

export async function getUser(id: string) {
  const user = await prisma.user.findFirst({ where: { id, hospitalId: null }, select: SAFE_SELECT });
  if (!user) throw notFound();
  return withDisplayStatus(user);
}

export async function createUser(data: CreateUserInput, actorId: string) {
  const smtpReady = await isSmtpConfigured();
  if (!smtpReady) throw Object.assign(new Error('SMTP must be configured before creating platform users'), { status: 422, code: 'SMTP_NOT_CONFIGURED' });

  const emailExists = await prisma.user.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' } } });
  if (emailExists) throw Object.assign(new Error('Email already in use'), { status: 409, code: 'CONFLICT' });

  const mobileExists = await prisma.user.findFirst({ where: { mobile: data.mobile } });
  if (mobileExists) throw Object.assign(new Error('Mobile already in use'), { status: 409, code: 'CONFLICT' });

  const tempPassword = generateTempPassword();
  const hash = await hashPassword(tempPassword);

  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      role: data.role,
      status: data.status,
      passwordHash: hash,
      mustChangePassword: true,
      hospitalId: null,
      createdBy: actorId,
      updatedBy: actorId,
    },
    select: SAFE_SELECT,
  });

  const emailSent = await sendTemplatedEmail('PLATFORM_USER_WELCOME', data.email, {
    name: data.name,
    email: data.email,
    temp_password: tempPassword,
    login_url: `${env.APP_BASE_URL}/login`,
  });

  await audit({ userId: actorId, action: 'user.create', module: 'users', entityId: user.id, newValues: { name: data.name, email: data.email, role: data.role, status: data.status, emailSent } });
  // emailSent false: the login email failed; use "Reset password" to send a new one
  return { ...withDisplayStatus(user), emailSent };
}

export async function updateUser(id: string, data: UpdateUserInput, actorId: string) {
  const user = await findPlatformUser(id);
  if (actorId === id && ((data.role && data.role !== user.role) || data.status === 'inactive')) {
    throw Object.assign(new Error('Cannot change your own role or deactivate yourself'), { status: 422, code: 'SELF_MODIFY' });
  }

  if (data.status === 'inactive' && user.role === 'super_admin') await assertNotLastSuperAdmin(id, 'status', 'inactive');
  if (data.role && data.role !== 'super_admin' && user.role === 'super_admin') await assertNotLastSuperAdmin(id, 'role', data.role);

  if (data.email && data.email.toLowerCase() !== user.email.toLowerCase()) {
    const emailExists = await prisma.user.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' }, id: { not: id } } });
    if (emailExists) throw Object.assign(new Error('Email already in use'), { status: 409, code: 'CONFLICT' });
  }
  if (data.mobile && data.mobile !== user.mobile) {
    const mobileExists = await prisma.user.findFirst({ where: { mobile: data.mobile, id: { not: id } } });
    if (mobileExists) throw Object.assign(new Error('Mobile already in use'), { status: 409, code: 'CONFLICT' });
  }

  const deactivating = data.status === 'inactive' && user.status !== 'inactive';
  const [updated] = await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { ...data, updatedBy: actorId }, select: SAFE_SELECT }),
    // A deactivated user is signed out everywhere
    ...(deactivating ? [prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })] : []),
  ]);

  await audit({
    userId: actorId, action: 'user.update', module: 'users', entityId: id,
    oldValues: Object.fromEntries(Object.keys(data).map((k) => [k, (user as Record<string, unknown>)[k]])),
    newValues: data,
  });
  return withDisplayStatus(updated);
}

// Same as forgot password (spec 12): a temporary password by email; the old password keeps
// working until the temporary one is used. All sessions are signed out.
export async function resetPassword(id: string, actorId: string) {
  const user = await findPlatformUser(id);
  if (user.status !== 'active') throw Object.assign(new Error('Activate this user before resetting the password'), { status: 409, code: 'INVALID_STATUS' });

  const { temp_password_expiry_minutes: minutes } = await getSecuritySettings();
  const tempPassword = generateTempPassword();
  const hash = await hashPassword(tempPassword);
  const expiry = new Date(Date.now() + minutes * 60 * 1000);

  await prisma.$transaction([
    prisma.user.update({
      where: { id },
      data: { tempPasswordHash: hash, tempPasswordExpiresAt: expiry, updatedBy: actorId },
    }),
    prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);

  const emailSent = await sendTemplatedEmail('TEMP_PASSWORD', user.email, {
    name: user.name,
    temp_password: tempPassword,
    expiry_time: `${minutes} minutes (${expiry.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST)`,
    login_url: `${env.APP_BASE_URL}/login`,
  });

  await audit({ userId: actorId, action: 'user.reset_password', module: 'users', entityId: id, newValues: { emailSent } }, true);
  return { emailSent };
}

export async function unlockUser(id: string, actorId: string) {
  const user = await findPlatformUser(id);

  await prisma.user.update({
    where: { id },
    data: { failedLoginCount: 0, lockedUntil: null, updatedBy: actorId },
  });

  await audit({ userId: actorId, action: 'user.unlock', module: 'users', entityId: id, oldValues: { failedLoginCount: user.failedLoginCount, lockedUntil: user.lockedUntil?.toISOString() ?? null } });
}

export async function updateUserStatus(id: string, status: 'active' | 'inactive', actorId: string) {
  if (actorId === id && status === 'inactive') {
    throw Object.assign(new Error('Cannot deactivate yourself'), { status: 422, code: 'SELF_MODIFY' });
  }
  const user = await findPlatformUser(id);
  if (user.status === status) return { id, status };
  if (status === 'inactive' && user.role === 'super_admin') await assertNotLastSuperAdmin(id, 'status', status);

  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { status, updatedBy: actorId } }),
    ...(status === 'inactive' ? [prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })] : []),
  ]);
  await audit({ userId: actorId, action: `user.${status}`, module: 'users', entityId: id, oldValues: { status: user.status }, newValues: { status } });
  return { id, status };
}

export async function logoutAllUserSessions(id: string, actorId: string) {
  await findPlatformUser(id);
  await prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit({ userId: actorId, action: 'user.logout_all_sessions', module: 'users', entityId: id });
}
