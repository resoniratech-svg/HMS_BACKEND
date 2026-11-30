import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { verifyPassword } from '../../../../utils/crypto';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { generateSecondPersonToken } from '../common/secondPersonToken';
import { audit } from '../../../../utils/audit';
import { getSecuritySettings } from '../../../../utils/platformSettings';

export async function confirmSecondPerson(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const currentUserId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!currentUserId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const { loginId, email, userId, password, purpose } = req.body;

    // Find the second user in this hospital
    let secondUser: any = null;
    if (userId) {
      secondUser = await prisma.user.findFirst({
        where: { id: userId, hospitalId },
      });
    } else if (email) {
      secondUser = await prisma.user.findFirst({
        where: { email: email.toLowerCase(), hospitalId },
      });
    } else if (loginId) {
      secondUser = await prisma.user.findFirst({
        where: {
          hospitalId,
          OR: [
            { email: loginId.toLowerCase() },
            { mobile: loginId },
            { employeeCode: loginId },
          ],
        },
      });
    }

    if (!secondUser || secondUser.status !== 'active') {
      res.status(401).json({
        success: false,
        code: 'SECOND_USER_NOT_FOUND',
        message: 'Second user not found or not active in this hospital.',
      });
      return;
    }

    // Enforce different user
    if (secondUser.id === currentUserId) {
      res.status(409).json({
        success: false,
        code: 'SAME_USER_REFUSED',
        message: 'Second-person check requires credentials of a different nurse.',
      });
      return;
    }

    // Same lockout as login: a colleague's password cannot be guessed here without locking that account
    if (secondUser.lockedUntil && secondUser.lockedUntil > new Date()) {
      res.status(401).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: 'The second nurse account is temporarily locked after failed attempts.',
      });
      return;
    }

    // Verify password
    const valid = await verifyPassword(password, secondUser.passwordHash);
    if (!valid) {
      const { max_failed_logins: maxFailed, lock_minutes: lockMinutes } = await getSecuritySettings();
      const newCount = (secondUser.failedLoginCount ?? 0) + 1;
      const locked = newCount >= maxFailed;
      await prisma.user.update({
        where: { id: secondUser.id },
        data: locked
          ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60000) }
          : { failedLoginCount: newCount },
      });
      await audit({
        userId: currentUserId,
        hospitalId,
        action: locked ? 'nurse.second_person.account_locked' : 'nurse.second_person.failed',
        module: 'nurse',
        entityId: secondUser.id,
        newValues: { purpose, failedCount: newCount },
      });
      res.status(401).json({
        success: false,
        code: locked ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
        message: locked
          ? 'Too many failed attempts: the second nurse account is locked.'
          : 'Invalid credentials for second nurse confirmation.',
      });
      return;
    }
    if (secondUser.failedLoginCount) {
      await prisma.user.update({ where: { id: secondUser.id }, data: { failedLoginCount: 0 } });
    }

    // Check clinical registration credential
    if (!hasValidClinicalRegistration(secondUser.profile as any)) {
      res.status(403).json({
        success: false,
        code: 'CREDENTIAL_INVALID',
        message: 'Second nurse possesses expired or missing statutory nursing council registration.',
      });
      return;
    }

    // Generate short-lived 2-minute single-use token
    // Bound to the requesting nurse: nobody else can spend this confirmation
    const confirmToken = generateSecondPersonToken(
      hospitalId,
      secondUser.id,
      secondUser.role,
      purpose,
      currentUserId,
    );

    await audit({
      userId: currentUserId,
      hospitalId,
      action: 'nurse.second_person.confirmed',
      module: 'nurse',
      entityId: secondUser.id,
      newValues: {
        secondUserId: secondUser.id,
        secondUserName: secondUser.name,
        purpose,
      },
    });

    res.json({
      success: true,
      data: {
        confirmToken,
        secondUserId: secondUser.id,
        secondUserName: secondUser.name,
        expiresInSeconds: 120,
      },
    });
  } catch (err) {
    next(err);
  }
}
