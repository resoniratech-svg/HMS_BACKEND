import crypto from 'crypto';
import { prisma } from '../../../db/prisma';

export interface KeyVerificationResult {
  valid: boolean;
  hospitalId?: string;
  sourceCode?: string;
  code?: string;
  message?: string;
}

export interface KeyRotationResult {
  plainKey: string;
  keyLast4: string;
  previousValidUntil: Date;
  rotatedAt: Date;
}

function timingSafeHashCompare(plainInput: string, storedHash: string): boolean {
  try {
    const inputHash = crypto.createHash('sha256').update(plainInput).digest('hex');
    const inputBuf = Buffer.from(inputHash, 'utf8');
    const storedBuf = Buffer.from(storedHash, 'utf8');
    if (inputBuf.length !== storedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(inputBuf, storedBuf);
  } catch {
    return false;
  }
}

/**
 * Shared Interface Keys Service (Rule C3, G5, PART T5)
 *
 * Verifies machine/interface keys for lab analysers, PACS brokers, and attendance devices.
 * Accepts active key or previous key within overlap grace period.
 * Enforces IP allow-list when configured.
 */
export async function verifyInterfaceKey(
  rawKey: string,
  section: 'lab_interfaces' | 'pacs' | 'hr',
  hospitalIdHint?: string,
  clientIp?: string,
): Promise<KeyVerificationResult> {
  if (!rawKey) {
    return { valid: false, code: 'KEY_REQUIRED', message: 'Interface key is required' };
  }

  const whereClause: any = { section };
  if (hospitalIdHint) {
    whereClause.hospitalId = hospitalIdHint;
  }

  const settings = await prisma.hospitalSetting.findMany({
    where: whereClause,
  });

  const now = new Date();

  for (const setting of settings) {
    const val = (setting.value as any) || {};

    // Keys can be stored in a root key entry or in sources map: val.keys or val.sources or val directly
    const keyEntries: Array<{ sourceCode?: string; entry: any }> = [];

    if (val.key_hash) {
      keyEntries.push({ sourceCode: val.source_code || 'default', entry: val });
    }

    if (val.sources && typeof val.sources === 'object') {
      for (const [sCode, sVal] of Object.entries(val.sources)) {
        if (sVal && typeof sVal === 'object' && (sVal as any).key_hash) {
          keyEntries.push({ sourceCode: sCode, entry: sVal });
        }
      }
    }

    // Also support legacy pacs format if present
    if (val.pacs_key_hash) {
      keyEntries.push({ sourceCode: 'pacs', entry: { key_hash: val.pacs_key_hash, allowed_ips: val.ip_allowlist } });
    }

    for (const { sourceCode, entry } of keyEntries) {
      let isMatch = false;

      // 1. Check current active key
      if (entry.key_hash && timingSafeHashCompare(rawKey, entry.key_hash)) {
        isMatch = true;
      }

      // 2. Check previous key within overlap window
      if (!isMatch && entry.previous_key_hash && entry.previous_valid_until) {
        const validUntil = new Date(entry.previous_valid_until);
        if (now <= validUntil && timingSafeHashCompare(rawKey, entry.previous_key_hash)) {
          isMatch = true;
        }
      }

      if (isMatch) {
        // Enforce IP whitelist if configured
        const allowedIps: string[] = entry.allowed_ips || entry.ip_allowlist || [];
        if (allowedIps.length > 0 && clientIp) {
          const isAllowed = allowedIps.includes(clientIp) || allowedIps.includes('0.0.0.0/0');
          if (!isAllowed) {
            return {
              valid: false,
              hospitalId: setting.hospitalId,
              sourceCode,
              code: 'IP_NOT_ALLOWED',
              message: `Client IP ${clientIp} is not authorized for this interface`,
            };
          }
        }

        return {
          valid: true,
          hospitalId: setting.hospitalId,
          sourceCode,
        };
      }
    }
  }

  return { valid: false, code: 'INVALID_KEY', message: 'Interface key verification failed' };
}

/**
 * Rotates an interface key (Rule G5, PART T5)
 * Returns plaintext key EXACTLY ONCE.
 */
export async function rotateInterfaceKey(
  hospitalId: string,
  section: 'lab_interfaces' | 'pacs' | 'hr',
  sourceCode: string = 'default',
  overlapMinutes: number = 1440, // Default 24 hours (PART T3/T4)
  rotatedBy?: string,
): Promise<KeyRotationResult> {
  const plainKey = `key_${crypto.randomBytes(32).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(plainKey).digest('hex');
  const keyLast4 = plainKey.slice(-4);
  const now = new Date();
  const previousValidUntil = new Date(now.getTime() + overlapMinutes * 60 * 1000);

  const existing = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section } },
  });

  const val = (existing?.value as any) || {};
  val.sources = val.sources || {};

  const currentEntry = val.sources[sourceCode] || (sourceCode === 'default' && val.key_hash ? val : {});
  const previousKeyHash = currentEntry.key_hash || null;

  const newEntry = {
    ...currentEntry,
    key_hash: keyHash,
    key_last4: keyLast4,
    created_at: now.toISOString(),
    previous_key_hash: previousKeyHash,
    previous_valid_until: previousKeyHash ? previousValidUntil.toISOString() : null,
    rotated_by: rotatedBy ?? null,
    rotated_at: now.toISOString(),
    allowed_ips: currentEntry.allowed_ips || [],
  };

  if (sourceCode === 'default') {
    Object.assign(val, newEntry);
  }
  val.sources[sourceCode] = newEntry;

  await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId, section } },
    create: {
      hospitalId,
      section,
      value: val,
      version: 1,
      updatedBy: rotatedBy,
    },
    update: {
      value: val,
      version: { increment: 1 },
      updatedBy: rotatedBy,
    },
  });

  return {
    plainKey,
    keyLast4,
    previousValidUntil,
    rotatedAt: now,
  };
}

/**
 * Updates allowed IP list for an interface key
 */
export async function updateInterfaceAllowedIps(
  hospitalId: string,
  section: 'lab_interfaces' | 'pacs' | 'hr',
  sourceCode: string = 'default',
  allowedIps: string[],
): Promise<void> {
  const existing = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section } },
  });

  const val = (existing?.value as any) || {};
  val.sources = val.sources || {};

  if (sourceCode === 'default' && val.key_hash) {
    val.allowed_ips = allowedIps;
  }

  if (val.sources[sourceCode]) {
    val.sources[sourceCode].allowed_ips = allowedIps;
  } else {
    val.sources[sourceCode] = { allowed_ips: allowedIps };
  }

  await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId, section } },
    create: {
      hospitalId,
      section,
      value: val,
      version: 1,
    },
    update: {
      value: val,
      version: { increment: 1 },
    },
  });
}

/**
 * Immediately revokes the secondary/previous interface key during an active overlap window
 * (e.g. if the previous key is suspected compromised, Rule G5).
 */
export async function revokePreviousInterfaceKey(
  hospitalId: string,
  section: 'lab_interfaces' | 'pacs' | 'hr',
  sourceCode: string = 'default',
  revokedBy?: string,
): Promise<{ success: boolean; message: string }> {
  const existing = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section } },
  });

  const val = (existing?.value as any) || {};
  val.sources = val.sources || {};

  const currentEntry = val.sources[sourceCode] || (sourceCode === 'default' && val.key_hash ? val : {});
  if (!currentEntry.previous_key_hash) {
    return {
      success: true,
      message: 'No active secondary grace-period key found to revoke. Primary key remains active.',
    };
  }

  currentEntry.previous_key_hash = null;
  currentEntry.previous_valid_until = null;
  currentEntry.revoked_secondary_at = new Date().toISOString();
  currentEntry.revoked_secondary_by = revokedBy ?? null;

  if (sourceCode === 'default') {
    Object.assign(val, currentEntry);
  }
  val.sources[sourceCode] = currentEntry;

  await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId, section } },
    create: {
      hospitalId,
      section,
      value: val,
      version: 1,
      updatedBy: revokedBy,
    },
    update: {
      value: val,
      version: { increment: 1 },
      updatedBy: revokedBy,
    },
  });

  return {
    success: true,
    message: 'Secondary key revoked immediately. Incoming requests with this key will be rejected.',
  };
}

