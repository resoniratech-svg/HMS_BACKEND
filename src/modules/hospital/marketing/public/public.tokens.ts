import crypto from 'crypto';
import { env } from '../../../../config/env';

const SECRET = env.JWT_ACCESS_SECRET || 'hms_marketing_secret_key_2026';

export interface FeedbackTokenPayload {
  feedbackId: string;
  hospitalId: string;
  timestamp: number;
}

export function generateFeedbackToken(feedbackId: string, hospitalId: string): string {
  const timestamp = Date.now();
  const payload = `${feedbackId}:${hospitalId}:${timestamp}`;
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyFeedbackToken(token: string): FeedbackTokenPayload | null {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 4) return null;

    const [feedbackId, hospitalId, timestampStr, sig] = parts;
    const payload = `${feedbackId}:${hospitalId}:${timestampStr}`;
    const expectedSig = crypto.createHmac('sha256', SECRET).update(payload).digest('hex');

    if (sig !== expectedSig) return null;

    const timestamp = parseInt(timestampStr, 10);
    // Token validity: 30 days
    if (Date.now() - timestamp > 30 * 24 * 60 * 60 * 1000) {
      return null;
    }

    return { feedbackId, hospitalId, timestamp };
  } catch {
    return null;
  }
}

export function generateOptOutToken(patientId: string, hospitalId: string, mobile?: string): string {
  const payload = `${patientId}:${hospitalId}:${mobile ?? ''}`;
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function verifyOptOutToken(token: string): { patientId: string; hospitalId: string; mobile?: string } | null {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 4) return null;

    const [patientId, hospitalId, mobile, sig] = parts;
    const payload = `${patientId}:${hospitalId}:${mobile}`;
    const expectedSig = crypto.createHmac('sha256', SECRET).update(payload).digest('hex');

    if (sig !== expectedSig) return null;

    return {
      patientId,
      hospitalId,
      mobile: mobile || undefined,
    };
  } catch {
    return null;
  }
}
