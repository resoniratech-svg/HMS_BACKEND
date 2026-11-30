import { Request } from 'express';

export function hospitalOf(req: Request): string {
  return (req as any).hospitalId || (req as any).hospitalUser?.hospitalId || (req as any).user?.hospitalId;
}

export function actorOf(req: Request): string {
  return (req as any).hospitalUser?.sub || (req as any).user?.id || (req as any).actorId;
}

export * from './hrDataScope';
