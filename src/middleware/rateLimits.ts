import { Request } from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env';

const limited = (message: string) => ({ success: false, code: 'RATE_LIMITED', message });
// Off under Jest, and in development when DISABLE_RATE_LIMITS=true (e.g. a full Postman run)
const skipInTests = () => env.NODE_ENV === 'test' || (env.NODE_ENV !== 'production' && env.DISABLE_RATE_LIMITS === 'true');

function clientIpKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? '0.0.0.0');
}

// Account key for login / forgot password: the email or mobile typed in the form
function accountKey(req: Request): string {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const id = typeof body.emailOrMobile === 'string' ? body.emailOrMobile.trim().toLowerCase() : '';
  return id ? `acct:${id}` : `ip:${clientIpKey(req)}`;
}

// General API: 300 req/min per user (falls back to IP for anonymous calls) — spec 15.4
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: (req) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as { sub?: string };
        if (payload.sub) return `user:${payload.sub}`;
      } catch {
        // invalid token — authenticate() will reject it; rate limit by IP
      }
    }
    return `ip:${clientIpKey(req)}`;
  },
  message: limited('Too many requests, please try again later'),
});

// Login: 10 per 15 min per IP — spec 15.4
export const loginIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: clientIpKey,
  message: limited('Too many login attempts from this IP'),
});

// Login: 5 per 15 min per account — spec 15.4
export const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: accountKey,
  message: limited('Too many login attempts for this account'),
});

// Forgot password: 3 per hour per IP — spec 15.4
export const forgotPasswordIpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: clientIpKey,
  message: limited('Too many password reset requests'),
});

// Forgot password: 3 per hour per account — spec 15.4
export const forgotPasswordAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: accountKey,
  message: limited('Too many password reset requests'),
});
