import { Request, Response, NextFunction } from 'express';
import { IntegrationsService } from './integrations.service';
import {
  FilterIntegrationEventsSchema,
  RotateKeySchema,
  UpdateAllowedIpsSchema,
  RaisePlatformTicketSchema,
} from './integrations.schemas';

export class IntegrationsController {
  static async getHealth(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const data = await IntegrationsService.getIntegrationsHealth(hospitalId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const filters = FilterIntegrationEventsSchema.parse(req.query);
      const integration = (req.params.integration as string) || (req.query.integration as string) || 'all';
      const data = await IntegrationsService.getIntegrationEvents(
        hospitalId,
        integration,
        filters,
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getEventById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const data = await IntegrationsService.getIntegrationEventById(hospitalId, req.params.id as string);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async retryEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const data = await IntegrationsService.retryIntegrationEvent(hospitalId, req.params.id as string, actorId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async getKeys(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const filterIntegration = (req.params.integration as string) || (req.query.integration as string);
      const data = await IntegrationsService.getInterfaceKeys(hospitalId, filterIntegration);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async rotateKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = RotateKeySchema.parse(req.body);
      const integration = req.params.integration as string;
      const source = (req.params.source as string) || (req.body?.source as string) || 'default';

      const data = await IntegrationsService.rotateKey(
        hospitalId,
        integration,
        source,
        body.overlap_minutes,
        actorId,
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async revokePreviousKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const integration = req.params.integration as string;
      const source = (req.params.source as string) || (req.body?.source as string) || 'default';

      const data = await IntegrationsService.revokePreviousKey(
        hospitalId,
        integration,
        source,
        actorId,
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async updateAllowedIps(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UpdateAllowedIpsSchema.parse(req.body);
      const integration = req.params.integration as string;
      const source = (req.params.source as string) || (req.body?.source as string) || 'default';

      const data = await IntegrationsService.updateAllowedIps(
        hospitalId,
        integration,
        source,
        body.allowed_ips,
        actorId,
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async escalatePlatformTicket(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = RaisePlatformTicketSchema.parse(req.body);
      const integration = req.params.integration as string;

      const data = await IntegrationsService.escalatePlatformTicket(hospitalId, integration, body, actorId);
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  }
}
