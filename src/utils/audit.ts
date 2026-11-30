import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { logger } from './logger';
import { currentContext } from '../middleware/requestContext';

export interface AuditOptions {
  userId?: string | null;
  userRole?: string | null;
  hospitalId?: string | null;
  action: string;          // e.g. 'auth.login_success', 'hospital.create'
  module: string;          // e.g. 'auth', 'hospitals'
  entityId?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Write an audit log row (spec 13). Role, IP and user agent default to the current
 * request's values. With failhard (security events) a failed write throws so the
 * action fails; other events are retried once and then logged.
 * Secret fields in old/new values are always redacted.
 */
export async function audit(options: AuditOptions, failhard = false): Promise<void> {
  const ctx = currentContext();
  const isSystemUser = !options.userId || options.userId === 'system';
  const effectiveUserId = isSystemUser ? null : options.userId;
  const sameUser = !effectiveUserId || effectiveUserId === ctx?.userId;
  let userRole = options.userRole ?? (sameUser ? ctx?.userRole : undefined) ?? null;
  // Jobs run outside a request and have no user: record them as 'system' (spec 15.1)
  if (isSystemUser) userRole = options.userRole ?? 'system';
  if (!userRole && effectiveUserId) {
    const u = await prisma.user.findUnique({ where: { id: effectiveUserId }, select: { role: true } }).catch(() => null);
    userRole = u?.role ?? null;
  }
  const data = {
    userId: effectiveUserId,
    userRole,
    hospitalId: options.hospitalId ?? null,
    action: options.action,
    module: options.module,
    entityId: options.entityId ?? null,
    oldValues: (options.oldValues ? sanitizeForAudit(options.oldValues) : undefined) as Prisma.InputJsonValue | undefined,
    newValues: (options.newValues ? sanitizeForAudit(options.newValues) : undefined) as Prisma.InputJsonValue | undefined,
    ip: options.ip ?? ctx?.ip ?? null,
    userAgent: options.userAgent ?? ctx?.userAgent ?? null,
  };

  // Security events must be written or the action fails; others get one retry
  const attempts = failhard ? 1 : 2;
  for (let i = 1; i <= attempts; i++) {
    try {
      await prisma.auditLog.create({ data });
      return;
    } catch (err) {
      logger.error({ err, action: options.action, attempt: i }, 'Failed to write audit log');
      if (failhard) throw err;
    }
  }
}

/**
 * Sanitize an object for audit logging — strip secret fields
 */
const AUDIT_REDACT_KEYS = new Set([
  'password', 'passwordHash', 'password_hash',
  'tempPasswordHash', 'temp_password_hash',
  'tokenHash', 'token_hash',
  'key_secret', 'webhook_secret', 'client_secret',
  'access_token', 'api_key', 'temp_password', 'tempPassword',
  'currentPassword', 'newPassword', 'confirmPassword',
]);

export function sanitizeForAudit(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (AUDIT_REDACT_KEYS.has(key)) {
      result[key] = '••••';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = sanitizeForAudit(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}
