import { Request, Response, NextFunction } from 'express';
import { AccessService } from './access.service';
import {
  FilterUsersSchema,
  UserActionReasonSchema,
  LoginHistoryQuerySchema,
  AccessRequestSchema,
  ListAccessRequestsSchema,
  SecurityWatchQuerySchema,
} from './access.schemas';

export class AccessController {
  static async listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const filters = FilterUsersSchema.parse(req.query);
      const data = await AccessService.listUsers(hospitalId, filters);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getUserSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const data = await AccessService.getUserSummary(hospitalId, req.params.id as string);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getLoginHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const query = LoginHistoryQuerySchema.parse(req.query);
      const data = await AccessService.getLoginHistory(hospitalId, req.params.id as string, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async unlockUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UserActionReasonSchema.parse(req.body);
      const data = await AccessService.unlockUser(hospitalId, req.params.id as string, body.reason, actorId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async lockUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UserActionReasonSchema.parse(req.body);
      const data = await AccessService.lockUser(hospitalId, req.params.id as string, body.reason, actorId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UserActionReasonSchema.parse(req.body);
      const data = await AccessService.resetPassword(hospitalId, req.params.id as string, body.reason, actorId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async logoutAllSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UserActionReasonSchema.parse(req.body);
      const data = await AccessService.logoutAllSessions(hospitalId, req.params.id as string, body.reason, actorId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async createAccessRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = AccessRequestSchema.parse(req.body);
      const targetUserId = (req.params.id as string) || body.target_user_id;
      const data = await AccessService.createAccessRequest(hospitalId, targetUserId, body, actorId);
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  }

  static async listAccessRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const query = ListAccessRequestsSchema.parse(req.query);
      const data = await AccessService.listAccessRequests(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getSecurityWatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const query = SecurityWatchQuerySchema.parse(req.query);
      const data = await AccessService.getSecurityWatch(hospitalId, query.window);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}
