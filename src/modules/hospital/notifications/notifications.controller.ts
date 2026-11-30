import { Request, Response, NextFunction } from 'express';
import * as notificationsService from './notifications.service';

export async function getNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const result = await notificationsService.getNotifications(hospitalId, userId, req.query as any);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getUnreadCount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const result = await notificationsService.getUnreadCount(hospitalId, userId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function markAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const notification = await notificationsService.markAsRead(hospitalId, userId, req.params.id as string);
    res.json({ success: true, data: notification });
  } catch (err) {
    next(err);
  }
}

export async function markAllAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const result = await notificationsService.markAllAsRead(hospitalId, userId);
    res.json({ success: true, data: { updatedCount: result.count } });
  } catch (err) {
    next(err);
  }
}

export async function getPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser!.sub;
    const prefs = await notificationsService.getNotificationPreferences(userId);
    res.json({ success: true, data: prefs });
  } catch (err) {
    next(err);
  }
}

export async function updatePreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser!.sub;
    const prefs = await notificationsService.updateNotificationPreferences(userId, req.body);
    res.json({ success: true, data: prefs });
  } catch (err) {
    next(err);
  }
}
