import { Request, Response } from 'express';
import * as ticketsService from './tickets.service';
import type { ItTicketPriority, ItTicketStatus } from './tickets.schemas';

export async function createTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const ticket = await ticketsService.createTicket(
    hospitalId,
    actorId,
    {
      category: req.body.category,
      title: req.body.title,
      subject: req.body.subject,
      description: req.body.description,
      priority: req.body.priority,
      deviceId: req.body.deviceId,
      locationId: req.body.locationId,
      raisedBy: req.body.raisedBy,
      assignedUserId: req.body.assignedUserId,
      attachments: req.body.attachments,
    },
    false,
  );

  res.status(201).json({ success: true, data: ticket });
}

export async function listTicketsHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const result = await ticketsService.listTickets(hospitalId, {
    status: req.query.status as string,
    priority: req.query.priority as string,
    category: req.query.category as string,
    assigned: req.query.assigned as string,
    location: req.query.location as string,
    deviceId: req.query.deviceId as string,
    q: req.query.q as string,
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });

  res.json({ success: true, ...result });
}

export async function getTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const ticket = await ticketsService.getTicketById(hospitalId, ticketId, undefined, false);
  res.json({ success: true, data: ticket });
}

export async function assignTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.assignTicket(
    hospitalId,
    ticketId,
    req.body.userId,
    actorId,
  );
  res.json({ success: true, data: updated });
}

export async function addCommentHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.addComment(
    hospitalId,
    ticketId,
    req.body.text,
    actorId,
    req.body.visibleToRaiser !== false,
    req.body.attachments || [],
    false,
  );
  res.json({ success: true, data: updated });
}

export async function updateStatusHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.updateStatus(
    hospitalId,
    ticketId,
    req.body.status as ItTicketStatus,
    actorId,
    req.body.note,
  );
  res.json({ success: true, data: updated });
}

export async function updateTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.updateTicket(
    hospitalId,
    ticketId,
    {
      title: req.body.title,
      subject: req.body.subject,
      description: req.body.description,
      category: req.body.category,
      priority: req.body.priority,
      locationId: req.body.locationId,
      deviceId: req.body.deviceId,
    },
    actorId,
  );
  res.json({ success: true, data: updated });
}

export async function linkDeviceHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const result = await ticketsService.linkDevice(
    hospitalId,
    ticketId,
    req.body.deviceId,
    req.body.markDown === true,
    actorId,
  );
  res.json({ success: true, data: result });
}

export async function escalatePlatformHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const result = await ticketsService.escalateToPlatform(
    hospitalId,
    ticketId,
    {
      summary: req.body.summary,
      description: req.body.description,
      priority: req.body.priority as ItTicketPriority,
    },
    actorId,
  );
  res.json({ success: true, data: result });
}

export async function resolveTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.resolveTicket(
    hospitalId,
    ticketId,
    req.body.resolution,
    actorId,
  );
  res.json({ success: true, data: updated });
}

export async function closeTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.closeTicket(hospitalId, ticketId, actorId);
  res.json({ success: true, data: updated });
}

export async function reopenTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.reopenTicket(hospitalId, ticketId, req.body.reason, actorId);
  res.json({ success: true, data: updated });
}

// ─────────────────────────────────────────────────────────────────────────────
// Staff Self-Service Handlers
// ─────────────────────────────────────────────────────────────────────────────

export async function createSelfServiceTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const userId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const ticket = await ticketsService.createTicket(
    hospitalId,
    userId,
    {
      category: req.body.category,
      title: req.body.title,
      subject: req.body.subject,
      description: req.body.description,
      deviceId: req.body.deviceId,
      locationId: req.body.locationId,
      attachments: req.body.attachments,
    },
    true,
  );

  res.status(201).json({ success: true, data: ticket });
}

export async function listSelfServiceTicketsHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const userId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const result = await ticketsService.listSelfServiceTickets(hospitalId, userId, {
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
    status: req.query.status as string,
  });

  res.json({ success: true, ...result });
}

export async function getSelfServiceTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const userId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const ticketId = req.params.id as string;
  const ticket = await ticketsService.getTicketById(hospitalId, ticketId, userId, true);
  res.json({ success: true, data: ticket });
}

export async function addSelfServiceCommentHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const userId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const ticketId = req.params.id as string;
  const updated = await ticketsService.addComment(
    hospitalId,
    ticketId,
    req.body.text,
    userId,
    true,
    req.body.attachments || [],
    true,
  );
  res.json({ success: true, data: updated });
}

export async function confirmResolvedHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const userId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const ticketId = req.params.id as string;
  const updated = await ticketsService.confirmResolved(hospitalId, ticketId, userId);
  res.json({ success: true, data: updated });
}

export async function cancelSelfServiceTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const userId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const ticketId = req.params.id as string;
  const updated = await ticketsService.cancelTicket(
    hospitalId,
    ticketId,
    userId,
    req.body.reason,
    true,
  );
  res.json({ success: true, data: updated });
}

export async function cancelTicketHandler(req: Request, res: Response): Promise<void> {
  const hospitalId = req.hospitalId!;
  const ticketId = req.params.id as string;
  const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;
  const updated = await ticketsService.cancelTicket(
    hospitalId,
    ticketId,
    actorId,
    req.body.reason,
    false,
  );
  res.json({ success: true, data: updated });
}

