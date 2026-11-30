import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/env';

const BCRYPT_ROUNDS = 12;

// ─── Password hashing ────────────────────────────────────────────────────────
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// ─── Temporary password generation ───────────────────────────────────────────
// 10 characters from letters + digits + symbols (spec section 15.4)
const TEMP_PASSWORD_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%&*';

export function generateTempPassword(): string {
  const chars = TEMP_PASSWORD_CHARS;
  let result = '';
  // Ensure at least one of each required character class
  result += chars[crypto.randomInt(0, 26)]; // uppercase
  result += chars[crypto.randomInt(26, 52)]; // lowercase
  result += chars[crypto.randomInt(52, 60)]; // digit
  result += chars[crypto.randomInt(60, chars.length)]; // symbol
  for (let i = 4; i < 10; i++) {
    result += chars[crypto.randomInt(0, chars.length)];
  }
  // Fisher–Yates shuffle so the guaranteed characters are not always at the front
  const chars2 = result.split('');
  for (let i = chars2.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars2[i], chars2[j]] = [chars2[j], chars2[i]];
  }
  return chars2.join('');
}

// ─── Refresh token ───────────────────────────────────────────────────────────
export function generateRefreshToken(): string {
  return crypto.randomBytes(64).toString('hex');
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ─── AES-256-GCM encryption for platform_settings secrets ───────────────────
// Key must be 32 bytes, base64 encoded in env
function getEncryptionKey(): Buffer {
  return Buffer.from(env.SETTINGS_ENCRYPTION_KEY, 'base64');
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: iv:tag:ciphertext (all hex)
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(encrypted: string): string {
  const key = getEncryptionKey();
  const [ivHex, tagHex, dataHex] = encrypted.split(':');
  if (!ivHex || !tagHex || !dataHex) throw new Error('Invalid encrypted format');
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const data = Buffer.from(dataHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(data).toString('utf8') + decipher.final('utf8');
}

export function isEncrypted(value: string): boolean {
  return /^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/.test(value);
}

// Secrets are never echoed back, not even partially (spec 11)
export function maskSecret(_value: string): string {
  return '••••••••';
}
