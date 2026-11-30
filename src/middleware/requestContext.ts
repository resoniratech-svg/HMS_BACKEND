import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContext {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  userId?: string;
  userRole?: string;
  hospitalId?: string | null;
}

// Lets audit() read the caller's IP, user agent and role without every service passing them
const storage = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      context: RequestContext;
      rawBody?: Buffer;
    }
  }
}

// Attaches a request id, client IP and user agent so services can pass them to audit()
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers['x-request-id'];
  const requestId = typeof incoming === 'string' && incoming.length <= 100 ? incoming : crypto.randomUUID();
  req.context = {
    requestId,
    ip: req.ip ?? null,
    userAgent: req.headers['user-agent'] ?? null,
  };
  res.setHeader('X-Request-Id', requestId);
  storage.run(req.context, next);
}
