import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  console.error('SERVER ERROR:', err);
  // Upload errors (multer limits, rejected file types) and malformed JSON are the client's fault
  const e = err as Error & { status?: number; statusCode?: number; code?: string; type?: string };
  if (e.name === 'MulterError') {
    res.status(400).json({ success: false, code: e.code ?? 'UPLOAD_ERROR', message: e.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : e.message });
    return;
  }
  if (e.type === 'entity.too.large') {
    res.status(413).json({ success: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is larger than 1 MB' });
    return;
  }
  if (e.type === 'entity.parse.failed') {
    res.status(400).json({ success: false, code: 'INVALID_JSON', message: 'Request body is not valid JSON' });
    return;
  }
  if (e.name === 'ZodError') {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: e.message,
    });
    return;
  }
  const httpStatus = e.status ?? e.statusCode;
  if (httpStatus && httpStatus >= 400 && httpStatus < 500) {
    res.status(httpStatus).json({
      success: false,
      code: e.code ?? 'BAD_REQUEST',
      message: e.message,
      ...((e as any).details ?? {}),
    });
    return;
  }

  logger.error({ err, url: req.url, method: req.method }, 'Unhandled error');

  // Prisma errors
  const errCode = (err as any).code;
  if (errCode === 'P2002' || errCode === 'P2025' || err.constructor.name === 'PrismaClientKnownRequestError') {
    const prismaErr = err as unknown as { code: string; meta?: Record<string, unknown> };
    if (prismaErr.code === 'P2002') {
      res.status(409).json({
        success: false,
        code: 'CONFLICT',
        message: 'A record with this value already exists',
        details: prismaErr.meta,
      });
      return;
    }
    if (prismaErr.code === 'P2025') {
      res.status(404).json({
        success: false,
        code: 'NOT_FOUND',
        message: 'Record not found',
      });
      return;
    }
    if (prismaErr.code === 'P2003') {
      res.status(400).json({
        success: false,
        code: 'FOREIGN_KEY_VIOLATION',
        message: 'Referenced entity not found or invalid foreign key',
        details: prismaErr.meta,
      });
      return;
    }
  }

  res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  });
}

export function notFound(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: `Route ${req.method} ${req.path} not found`,
  });
}
