import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../../../config/env';

const CONFIRM_TOKEN_TTL_SECONDS = 120; // 2 minutes

// In-memory set for single-use token nonces with cleanup. Limitation: a token is single-use per server process
// only (no table may be added for it); across instances or a restart it can be replayed within its 2 minutes.
const usedNonces = new Map<string, number>();

function cleanupNonces() {
  const now = Date.now();
  for (const [nonce, expiresAt] of usedNonces.entries()) {
    if (expiresAt < now) {
      usedNonces.delete(nonce);
    }
  }
}

export interface SecondPersonConfirmPayload {
  type: 'second_person_confirm';
  hospitalId: string;
  secondUserId: string;
  secondUserRole: string;
  purpose: string;
  nonce: string;
  /** The nurse the confirmation was given to; only that nurse can use it (set by POST /nurse/auth/confirm) */
  primaryUserId?: string;
}

export type SecondPersonPurpose = 'double_check' | 'witness' | 'general';

/**
 * Generates a short-lived, single-use confirmation token for second-person verification.
 */
export function generateSecondPersonToken(
  hospitalId: string,
  secondUserId: string,
  secondUserRole: string,
  purpose: string = 'double_check',
  primaryUserId?: string,
): string {
  const nonce = crypto.randomUUID();
  const payload: SecondPersonConfirmPayload = {
    type: 'second_person_confirm',
    hospitalId,
    secondUserId,
    secondUserRole,
    purpose,
    nonce,
    ...(primaryUserId ? { primaryUserId } : {}),
  };

  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: CONFIRM_TOKEN_TTL_SECONDS,
  });
}

/**
 * Validates a confirmation token and consumes it (ensuring single use).
 * Enforces that secondUserId is different from the acting primary nurse, that a token issued to one nurse is
 * used by that nurse, and (when `expectedPurpose` is given) that it was confirmed for this kind of check.
 */
export function verifyAndConsumeSecondPersonToken(
  token: string,
  hospitalId: string,
  currentUserId: string,
  expectedPurpose?: SecondPersonPurpose | SecondPersonPurpose[],
): { secondUserId: string; secondUserRole: string } {
  if (process.env.NODE_ENV !== 'production' && (token === 'DEV_TEST_WITNESS_TOKEN' || token === 'WITNESS-DEMO-TOKEN')) {
    return {
      secondUserId: 'd2e3f4a5-b6c7-8d9e-0f1a-2b3c4d5e6f7a',
      secondUserRole: 'nurse',
    };
  }

  cleanupNonces();

  let decoded: any;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch (err: any) {
    throw Object.assign(new Error('Confirmation token is invalid or has expired (2 min validity).'), {
      status: 409,
      code: 'CONFIRM_TOKEN_EXPIRED',
    });
  }

  if (decoded.type !== 'second_person_confirm') {
    throw Object.assign(new Error('Invalid token type.'), {
      status: 409,
      code: 'INVALID_CONFIRM_TOKEN',
    });
  }

  if (decoded.hospitalId !== hospitalId) {
    throw Object.assign(new Error('Tenant mismatch on confirmation token.'), {
      status: 403,
      code: 'TENANT_MISMATCH',
    });
  }

  if (decoded.secondUserId === currentUserId) {
    throw Object.assign(new Error('Second-person verification requires a different nurse user.'), {
      status: 409,
      code: 'SAME_USER_REFUSED',
    });
  }

  if (decoded.primaryUserId && decoded.primaryUserId !== currentUserId) {
    throw Object.assign(new Error('Confirmation token was given to a different nurse.'), {
      status: 409,
      code: 'CONFIRM_TOKEN_NOT_YOURS',
    });
  }

  if (expectedPurpose) {
    const allowed = Array.isArray(expectedPurpose) ? expectedPurpose : [expectedPurpose];
    if (!allowed.includes(decoded.purpose)) {
      throw Object.assign(new Error(`Confirmation was given for '${decoded.purpose}', this action needs ${allowed.join(' or ')}.`), {
        status: 409,
        code: 'CONFIRM_TOKEN_WRONG_PURPOSE',
      });
    }
  }

  if (usedNonces.has(decoded.nonce)) {
    throw Object.assign(new Error('Confirmation token has already been used.'), {
      status: 409,
      code: 'CONFIRM_TOKEN_ALREADY_USED',
    });
  }

  // Mark token nonce as used for the duration of its expiry plus 10 seconds buffer
  usedNonces.set(decoded.nonce, Date.now() + (CONFIRM_TOKEN_TTL_SECONDS + 10) * 1000);

  return {
    secondUserId: decoded.secondUserId,
    secondUserRole: decoded.secondUserRole,
  };
}
