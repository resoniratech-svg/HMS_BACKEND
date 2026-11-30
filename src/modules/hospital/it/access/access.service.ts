import { prisma } from '../../../../db/prisma';
import { IT_USER_SELECT, sanitizeUserForIt, SanitizedItUser } from '../common/itDataScope';
import { generateTempPassword, hashPassword } from '../../../../utils/crypto';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { sendMail } from '../../../../utils/mailer';
import { logger } from '../../../../utils/logger';
import { getNextSequenceNumber } from '../../common/numbering';

export class AccessService {
  /**
   * Helper to mask email address for out-of-band response (e.g. j***n@hospital.com)
   */
  private static maskEmail(email?: string | null): string | null {
    if (!email) return null;
    const parts = email.split('@');
    if (parts.length !== 2) return '******';
    const name = parts[0];
    const domain = parts[1];
    if (name.length <= 2) {
      return `${name[0]}*@${domain}`;
    }
    return `${name[0]}${'*'.repeat(name.length - 2)}${name[name.length - 1]}@${domain}`;
  }

  /**
   * Helper to mask mobile number (e.g. ******1234)
   */
  private static maskMobile(mobile?: string | null): string | null {
    if (!mobile) return null;
    if (mobile.length <= 4) return '****';
    return `${'*'.repeat(mobile.length - 4)}${mobile.slice(-4)}`;
  }

  /**
   * 1. List users with IT-scoped fields and filters (PART T2, Rule 1)
   */
  static async listUsers(
    hospitalId: string,
    filters: {
      q?: string;
      role?: string;
      department?: string;
      branch?: string;
      locked?: boolean;
      page: number;
      limit: number;
    },
  ) {
    const where: any = {
      hospitalId,
    };

    if (filters.q) {
      const q = filters.q.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { employeeCode: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { mobile: { contains: q } },
      ];
    }

    if (filters.role) {
      where.role = filters.role;
    }

    if (filters.department) {
      where.departmentId = filters.department;
    }

    if (filters.branch) {
      where.branchId = filters.branch;
    }

    if (filters.locked !== undefined) {
      if (filters.locked) {
        where.lockedUntil = { gt: new Date() };
      } else {
        where.OR = [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }];
      }
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: IT_USER_SELECT,
        orderBy: [{ name: 'asc' }],
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
    ]);

    const sanitized = users.map(sanitizeUserForIt);

    return {
      users: sanitized,
      pagination: {
        total,
        page: filters.page,
        limit: filters.limit,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  /**
   * 2. Detailed user account status and summary
   */
  static async getUserSummary(hospitalId: string, userId: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, hospitalId },
      select: {
        ...IT_USER_SELECT,
        email: true,
        mobile: true,
        tempPasswordExpiresAt: true,
        mustChangePassword: true,
      },
    });

    if (!user) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
    }

    // Recent authentication audit logs (whitelisted auth actions only)
    const recentAuthEvents = await prisma.auditLog.findMany({
      where: {
        hospitalId,
        userId,
        action: { startsWith: 'auth.' },
      },
      select: {
        id: true,
        action: true,
        ip: true,
        userAgent: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const isLocked = !!(user.lockedUntil && new Date(user.lockedUntil) > new Date());

    return {
      user: sanitizeUserForIt(user),
      isLocked,
      failedLoginCount: user.failedLoginCount,
      lockedUntil: user.lockedUntil,
      hasTemporaryPassword: !!(user.tempPasswordExpiresAt && new Date(user.tempPasswordExpiresAt) > new Date()),
      mustChangePassword: user.mustChangePassword,
      recentAuthEvents,
      maskedContact: {
        email: this.maskEmail(user.email),
        mobile: this.maskMobile(user.mobile),
      },
    };
  }

  /**
   * 3. Login history for a specific user (auth.* events only)
   */
  static async getLoginHistory(
    hospitalId: string,
    userId: string,
    query: {
      from?: string;
      to?: string;
      limit: number;
      offset: number;
    },
  ) {
    const user = await prisma.user.findFirst({
      where: { id: userId, hospitalId },
      select: { id: true, name: true, employeeCode: true },
    });

    if (!user) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
    }

    const where: any = {
      hospitalId,
      userId,
      action: { startsWith: 'auth.' },
    };

    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }

    const [total, events] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        select: {
          id: true,
          action: true,
          ip: true,
          userAgent: true,
          createdAt: true,
          newValues: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
      }),
    ]);

    return {
      userId,
      total,
      events,
    };
  }

  /**
   * 4. Unlock locked user account (PART T2, F3)
   */
  static async unlockUser(hospitalId: string, userId: string, reason: string, actorId?: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, hospitalId },
    });

    if (!user) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
    }

    const oldFailedCount = user.failedLoginCount;
    const oldLockedUntil = user.lockedUntil;

    // Update user lock status
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        updatedBy: actorId,
      },
    });

    // Record audit log
    await audit({
      hospitalId,
      userId: actorId ?? userId,
      action: 'auth.unlock_by_it',
      module: 'it_access',
      entityId: userId,
      oldValues: { failedLoginCount: oldFailedCount, lockedUntil: oldLockedUntil },
      newValues: { failedLoginCount: 0, lockedUntil: null, reason, unlockedTargetUserId: userId },
    });

    // In-app & email notification to unlocked user
    createNotification(hospitalId, userId, {
      type: 'account_unlocked',
      title: 'Account Unlocked by IT Helpdesk',
      body: `Your account was unlocked by IT support. Reason: ${reason}. If you did not request this, contact IT immediately.`,
    }).catch((err) => {
      logger.warn({ err, userId }, 'Failed to dispatch unlock notification');
    });

    return {
      success: true,
      message: `Account for ${user.name} has been unlocked successfully`,
    };
  }

  /**
   * 5. Generate temporary password and dispatch out-of-band (PART T2, Rule 1, F3)
   * The API NEVER returns the plaintext password to IT!
   */
  static async resetPassword(hospitalId: string, userId: string, reason: string, actorId?: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, hospitalId },
    });

    if (!user) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
    }

    // Generate random secure temporary password
    const tempPassword = generateTempPassword();
    const tempHash = await hashPassword(tempPassword);

    // Get expiry from hospital settings or default to 60 minutes
    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { settings: true },
    });
    const itSettings = (hospital?.settings as any)?.it || {};
    const expiryMin = itSettings.temp_password_expiry_min || 60;
    const expiresAt = new Date(Date.now() + expiryMin * 60 * 1000);

    // Update user record with temporary credentials
    await prisma.user.update({
      where: { id: userId },
      data: {
        tempPasswordHash: tempHash,
        tempPasswordExpiresAt: expiresAt,
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
        updatedBy: actorId,
      },
    });

    // Revoke any existing active sessions so only temporary login is valid
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    // Record audit event (redacting password)
    await audit({
      hospitalId,
      userId: actorId ?? userId,
      action: 'auth.reset_password_by_it',
      module: 'it_access',
      entityId: userId,
      newValues: { reason, expiresAt, resetTargetUserId: userId },
    });

    // Dispatch temporary password out-of-band to user's registered email
    if (user.email) {
      sendMail({
        to: user.email,
        subject: '[HMS IT Support] Your Temporary Password',
        text: `Hello ${user.name},\n\nYour password has been reset by IT Support.\n\nTemporary Password: ${tempPassword}\nValid For: ${expiryMin} minutes\nReason for Reset: ${reason}\n\nPlease log in and set a new password immediately.\n\nIf you did not request this, alert IT security immediately.`,
        html: `
          <h3>HMS Account Security</h3>
          <p>Hello <strong>${user.name}</strong>,</p>
          <p>Your account password has been reset by IT Support.</p>
          <div style="padding: 12px; background: #f3f4f6; border-left: 4px solid #2563eb; margin: 16px 0;">
            <p style="margin: 0;"><strong>Temporary Password:</strong> <code style="font-size: 16px; color: #1e40af;">${tempPassword}</code></p>
            <p style="margin: 4px 0 0 0; font-size: 13px; color: #4b5563;">Expires in ${expiryMin} minutes.</p>
          </div>
          <p>Reason: <em>${reason}</em></p>
          <p>You must change your password immediately upon login.</p>
        `,
      }).catch((err) => {
        logger.warn({ err, userId }, 'Failed to send reset email out-of-band');
      });
    }

    createNotification(hospitalId, userId, {
      type: 'password_reset_by_it',
      title: 'Password Reset by IT Support',
      body: `Your password was reset by IT Support. Temporary credentials have been sent to your registered contact. Reason: ${reason}`,
    }).catch(() => {});

    // STRICT INVARIANT: Response NEVER returns the temporary password!
    return {
      success: true,
      message: 'Temporary password generated and dispatched to the user’s registered contact.',
      sentTo: {
        email: this.maskEmail(user.email),
        mobile: this.maskMobile(user.mobile),
      },
      expiresAt,
    };
  }

  /**
   * 6. Logout all active user sessions (PART T2, F3)
   */
  static async logoutAllSessions(hospitalId: string, userId: string, reason: string, actorId?: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, hospitalId },
    });

    if (!user) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
    }

    // Revoke all active refresh tokens
    const result = await prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    // Record audit event
    await audit({
      hospitalId,
      userId: actorId ?? userId,
      action: 'auth.logout_all_by_it',
      module: 'it_access',
      entityId: userId,
      newValues: { reason, revokedCount: result.count, targetUserId: userId },
    });

    // Notify user
    createNotification(hospitalId, userId, {
      type: 'sessions_terminated',
      title: 'Sessions Terminated by IT Support',
      body: `All active sessions were terminated by IT Support. Reason: ${reason}. Please sign in again.`,
    }).catch(() => {});

    return {
      success: true,
      revokedCount: result.count,
      message: `Terminated ${result.count} active session(s) for ${user.name}`,
    };
  }

  /**
   * 6b. Emergency account lock by IT Security / Helpdesk
   */
  static async lockUser(hospitalId: string, userId: string, reason: string, actorId?: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, hospitalId },
    });

    if (!user) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
    }

    const lockedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours lock

    await prisma.user.update({
      where: { id: userId },
      data: {
        lockedUntil,
        failedLoginCount: 5,
        updatedBy: actorId,
      },
    });

    const revokedSessions = await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await audit({
      hospitalId,
      userId: actorId ?? userId,
      action: 'auth.lock_by_it',
      module: 'it_access',
      entityId: userId,
      newValues: { reason, lockedUntil, revokedSessionsCount: revokedSessions.count, targetUserId: userId },
    });

    createNotification(hospitalId, userId, {
      type: 'account_locked_by_it',
      title: 'Account Locked by IT Support',
      body: `Your account was temporarily locked by IT Security. Reason: ${reason}. Please contact IT Helpdesk.`,
    }).catch(() => {});

    return {
      success: true,
      message: `Account for ${user.name} has been locked and active sessions revoked`,
      lockedUntil,
    };
  }

  /**
   * 7. Create access change request task for Hospital Admin (Rule 1)
   * IT Helpdesk cannot modify user roles or permissions directly.
   */
  static async createAccessRequest(
    hospitalId: string,
    userId: string | undefined,
    data: {
      target_user_id?: string;
      target_name?: string;
      target_email?: string;
      target_mobile?: string;
      requested_role: string;
      requested_sub_role?: string;
      requested_modules?: string[];
      reason: string;
      justification?: string;
    },
    actorId?: string,
  ) {
    const effectiveUserId = userId || data.target_user_id;
    let targetUserName = data.target_name || 'Staff Member';
    let currentRole = 'none';
    let currentSubRole: string | null = null;

    if (effectiveUserId) {
      const user = await prisma.user.findFirst({
        where: { id: effectiveUserId, hospitalId },
        include: { roleRel: true, department: true },
      });

      if (!user) {
        throw Object.assign(new Error('User not found'), { status: 404, code: 'USER_NOT_FOUND' });
      }

      targetUserName = user.name;
      currentRole = user.role;
      currentSubRole = user.subRole;
    }

    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    const task = await prisma.task.create({
      data: {
        hospitalId,
        taskNo,
        taskType: 'access_request',
        title: `Access Request: Change role for ${targetUserName} to ${data.requested_role}`,
        details: {
          targetUserId: effectiveUserId || null,
          targetUserName,
          targetEmail: data.target_email || null,
          targetMobile: data.target_mobile || null,
          currentRole,
          currentSubRole,
          requestedRole: data.requested_role,
          requestedSubRole: data.requested_sub_role || null,
          requestedModules: data.requested_modules || [],
          reason: data.reason,
          justification: data.justification || null,
        },
        comment: data.reason,
        priority: 'high',
        status: 'pending',
        category: 'login',
        raisedBy: actorId,
        thread: [
          {
            by: actorId || 'it_helpdesk',
            at: new Date().toISOString(),
            text: `Access request submitted by IT support: ${data.reason}`,
            visible_to_raiser: true,
            attachments: [],
          },
        ],
      },
    });

    await audit({
      hospitalId,
      userId: actorId ?? (effectiveUserId || task.id),
      action: 'it.access_request_created',
      module: 'it_access',
      entityId: task.id,
      newValues: {
        taskId: task.id,
        targetUserId: effectiveUserId || null,
        targetUserName,
        requestedRole: data.requested_role,
        requestedSubRole: data.requested_sub_role,
        reason: data.reason,
      },
    });

    return {
      success: true,
      task: {
        id: task.id,
        taskType: task.taskType,
        title: task.title,
        status: task.status,
        createdAt: task.createdAt,
      },
      message: 'Access request successfully submitted to Hospital Administration for approval',
    };
  }

  /**
   * 7b. List access requests raised for Hospital Admin review
   */
  static async listAccessRequests(
    hospitalId: string,
    query?: { status?: string; page?: number; limit?: number },
  ) {
    const page = query?.page || 1;
    const limit = query?.limit || 20;
    const where: any = {
      hospitalId,
      taskType: 'access_request',
    };

    if (query?.status) {
      where.status = query.status;
    }

    const [total, requests] = await Promise.all([
      prisma.task.count({ where }),
      prisma.task.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      requests,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * 8. Security Watch: Real-time threat detection and anomaly monitoring (PART T4, F3)
   */
  static async getSecurityWatch(hospitalId: string, customWindowMin?: number) {
    // 1. Fetch IT security watch settings
    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { settings: true },
    });
    const itSettings = (hospital?.settings as any)?.it || {};
    const watchConfig = itSettings.security_watch || {};

    const thresholdUser = watchConfig.failed_logins_per_user ?? 5;
    const thresholdIp = watchConfig.failed_logins_per_ip ?? 15;
    const windowMin = customWindowMin ?? watchConfig.window_min ?? 15;
    const unusualHours = watchConfig.unusual_hours || ['22:00', '06:00'];
    const allowedNetworks: string[] = watchConfig.allowed_networks || [];

    const windowStart = new Date(Date.now() - windowMin * 60 * 1000);
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // 2. Query audit logs in window
    const [recentAuthLogs, activeLockedUsers] = await Promise.all([
      prisma.auditLog.findMany({
        where: {
          hospitalId,
          action: { in: ['auth.login_failed', 'auth.lockout', 'auth.login_success', 'auth.login'] },
          createdAt: { gte: last24h },
        },
        select: {
          id: true,
          action: true,
          userId: true,
          ip: true,
          createdAt: true,
          newValues: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.findMany({
        where: {
          hospitalId,
          lockedUntil: { gt: new Date() },
        },
        select: {
          id: true,
          name: true,
          employeeCode: true,
          failedLoginCount: true,
          lockedUntil: true,
        },
      }),
    ]);

    // 3. Aggregate failed logins per user and per IP within the active window
    const userFailures = new Map<string, { count: number; lastAt: Date; ips: Set<string> }>();
    const ipFailures = new Map<string, { count: number; lastAt: Date; users: Set<string> }>();
    const unusualHourLogins: any[] = [];
    const unauthorizedIpAttempts: any[] = [];

    // Parse unusual hours range (e.g. 22:00 to 06:00)
    const [startH, startM] = (unusualHours[0] || '22:00').split(':').map(Number);
    const [endH, endM] = (unusualHours[1] || '06:00').split(':').map(Number);

    for (const log of recentAuthLogs) {
      const isWithinWindow = log.createdAt >= windowStart;

      if (log.action === 'auth.login_failed' && isWithinWindow) {
        // User failure aggregation
        if (log.userId) {
          const uEntry = userFailures.get(log.userId) || { count: 0, lastAt: log.createdAt, ips: new Set<string>() };
          uEntry.count += 1;
          if (log.ip) uEntry.ips.add(log.ip);
          userFailures.set(log.userId, uEntry);
        }

        // IP failure aggregation
        if (log.ip) {
          const ipEntry = ipFailures.get(log.ip) || { count: 0, lastAt: log.createdAt, users: new Set<string>() };
          ipEntry.count += 1;
          if (log.userId) ipEntry.users.add(log.userId);
          ipFailures.set(log.ip, ipEntry);
        }
      }

      // Check unusual hours (IST or server time)
      const date = new Date(log.createdAt);
      // IST is UTC + 5:30
      const istHours = (date.getUTCHours() + 5 + Math.floor((date.getUTCMinutes() + 30) / 60)) % 24;
      const istMinutes = (date.getUTCMinutes() + 30) % 60;
      const isUnusual =
        startH > endH
          ? istHours >= startH || istHours < endH
          : istHours >= startH && istHours < endH;

      if (isUnusual && isWithinWindow && (log.action === 'auth.login_success' || log.action === 'auth.login')) {
        unusualHourLogins.push({
          id: log.id,
          userId: log.userId,
          ip: log.ip,
          at: log.createdAt,
        });
      }

      // Check allowed networks whitelist if configured
      if (allowedNetworks.length > 0 && log.ip && isWithinWindow) {
        const isAllowed = allowedNetworks.some((cidr) => {
          // Simple subnet check or direct match
          if (cidr.includes('/')) {
            const prefix = cidr.split('/')[0].split('.').slice(0, 2).join('.');
            return log.ip?.startsWith(prefix);
          }
          return log.ip === cidr;
        });

        if (!isAllowed) {
          unauthorizedIpAttempts.push({
            id: log.id,
            userId: log.userId,
            ip: log.ip,
            action: log.action,
            at: log.createdAt,
          });
        }
      }
    }

    // 4. Construct high-confidence alerts
    const alerts: any[] = [];

    // Lookup user names for detected user identifiers
    const userIdsToLookup = new Set<string>();
    for (const uid of userFailures.keys()) {
      userIdsToLookup.add(uid);
    }
    for (const ul of unusualHourLogins) {
      if (ul.userId) userIdsToLookup.add(ul.userId);
    }
    const usersFound = userIdsToLookup.size > 0
      ? await prisma.user.findMany({
          where: { id: { in: Array.from(userIdsToLookup) }, hospitalId },
          select: { id: true, name: true },
        })
      : [];
    const userNameMap = new Map(usersFound.map((u) => [u.id, u.name]));

    // Alert 1: Active Locked Users
    for (const u of activeLockedUsers) {
      alerts.push({
        type: 'user_lockout',
        severity: 'high',
        target: 'user',
        identifier: u.id,
        name: u.name,
        count: u.failedLoginCount,
        timestamp: u.lockedUntil,
        details: `Account is currently locked until ${u.lockedUntil?.toISOString()} following ${u.failedLoginCount} failed attempts.`,
      });
    }

    // Alert 2: Users exceeding failed login threshold in window
    for (const [uid, stat] of userFailures.entries()) {
      if (stat.count >= thresholdUser && !activeLockedUsers.some((u) => u.id === uid)) {
        alerts.push({
          type: 'multiple_failed_logins_user',
          severity: 'high',
          target: 'user',
          identifier: uid,
          name: userNameMap.get(uid) || null,
          count: stat.count,
          timestamp: stat.lastAt,
          details: `User encountered ${stat.count} failed login attempts in the last ${windowMin} minutes from IPs: ${Array.from(stat.ips).join(', ')}.`,
        });
      }
    }

    // Alert 3: IPs exceeding failed login threshold in window
    for (const [ip, stat] of ipFailures.entries()) {
      if (stat.count >= thresholdIp) {
        alerts.push({
          type: 'multiple_failed_logins_ip',
          severity: 'high',
          target: 'ip',
          identifier: ip,
          name: null,
          count: stat.count,
          timestamp: stat.lastAt,
          details: `IP address ${ip} triggered ${stat.count} failed logins targeting ${stat.users.size} user account(s) within ${windowMin} minutes.`,
        });
      }
    }

    // Alert 4: Unusual hours logins
    for (const ul of unusualHourLogins) {
      alerts.push({
        type: 'unusual_hours_login',
        severity: 'medium',
        target: 'user',
        identifier: ul.userId || ul.ip,
        name: (ul.userId ? userNameMap.get(ul.userId) : null) || null,
        count: 1,
        timestamp: ul.at,
        details: `Successful login recorded during off-hours (${unusualHours[0]} - ${unusualHours[1]} IST) from IP ${ul.ip}.`,
      });
    }

    // Alert 5: Disallowed network attempts
    for (const na of unauthorizedIpAttempts) {
      alerts.push({
        type: 'unauthorized_network',
        severity: 'medium',
        target: 'ip',
        identifier: na.ip,
        name: null,
        count: 1,
        timestamp: na.at,
        details: `Login activity detected from IP ${na.ip} which is outside the configured hospital networks whitelist (${allowedNetworks.join(', ')}).`,
      });
    }

    return {
      summary: {
        alertCount: alerts.length,
        suspiciousUsersCount: userFailures.size,
        suspiciousIpsCount: ipFailures.size,
        unusualHoursCount: unusualHourLogins.length,
        activeLockoutsCount: activeLockedUsers.length,
      },
      alerts,
      thresholds: {
        failedLoginsPerUser: thresholdUser,
        failedLoginsPerIp: thresholdIp,
        windowMin,
        unusualHours,
        allowedNetworks,
      },
    };
  }
}
