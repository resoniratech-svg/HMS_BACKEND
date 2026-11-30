import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { DEFAULT_BILLING, DEFAULT_PLATFORM, DEFAULT_SECURITY } from '../config/constants';

// Reads a settings card merged over its defaults, so code never sees a missing field
async function read<T extends object>(key: string, defaults: T): Promise<T> {
  const row = await prisma.platformSetting.findUnique({ where: { key } });
  const stored = (row?.value ?? {}) as Partial<T>;
  const merged = { ...defaults } as Record<string, unknown>;
  for (const [k, v] of Object.entries(stored)) if (k in defaults && v !== null && v !== undefined) merged[k] = v;
  return merged as T;
}

export type SecuritySettings = typeof DEFAULT_SECURITY;
export type BillingSettings = typeof DEFAULT_BILLING;
export type PlatformSettings = typeof DEFAULT_PLATFORM;

export function getSecuritySettings(): Promise<SecuritySettings> {
  // Token lifetimes default to the env values (spec 15.5) until changed on the Security card
  const ttlMinutes = Number(/^(\d+)m$/.exec(env.ACCESS_TOKEN_TTL)?.[1] ?? DEFAULT_SECURITY.access_token_ttl_minutes);
  return read('security', { ...DEFAULT_SECURITY, access_token_ttl_minutes: ttlMinutes, refresh_token_ttl_days: env.REFRESH_TOKEN_TTL_DAYS });
}

export function getBillingSettings(): Promise<BillingSettings> {
  return read('billing', DEFAULT_BILLING);
}

export function getPlatformSettings(): Promise<PlatformSettings> {
  return read('platform', { ...DEFAULT_PLATFORM, portal_base_domain: env.PORTAL_BASE_DOMAIN });
}

export async function portalUrl(subdomain: string): Promise<string> {
  const { portal_base_domain } = await getPlatformSettings();
  return `https://${subdomain}.${portal_base_domain}`;
}

export async function supportContact(): Promise<string> {
  const p = await getPlatformSettings();
  return [p.support_email, p.support_phone].filter(Boolean).join(' / ') || 'support';
}

/** Password rules from the Security card (spec 11.2); returns the first rule broken, or null */
export function passwordProblem(password: string, s: SecuritySettings): string | null {
  if (password.length < s.password_min_length) return `Password must be at least ${s.password_min_length} characters`;
  if (s.password_require_upper && !/[A-Z]/.test(password)) return 'Password must contain an uppercase letter';
  if (s.password_require_lower && !/[a-z]/.test(password)) return 'Password must contain a lowercase letter';
  if (s.password_require_number && !/[0-9]/.test(password)) return 'Password must contain a number';
  if (s.password_require_symbol && !/[^A-Za-z0-9]/.test(password)) return 'Password must contain a symbol';
  return null;
}
