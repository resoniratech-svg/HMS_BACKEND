import { randomUUID } from 'crypto';
import path from 'path';
import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { allocateNumber } from '../../utils/numbering';
import { sendTemplatedEmail } from '../../utils/mailer';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { SLA_HOURS } from '../../config/constants';
import { resolveUnlockedRoles } from '../../utils/moduleDependencies';
import { createNotification } from '../hospital/notifications/notifications.service';
import type {
  CreateTicketInput, UpdateTicketInput, AddMessageInput,
  AccessRequestInput, AccessDecisionInput, TicketFilterInput,
} from './support.schemas';

export interface TicketMessage {
  id: string; author_id: string | null; author_name: string;
  kind: 'reply' | 'internal'; text: string;
  attachments: unknown[]; created_at: string;
}

const OPEN_STATUSES = ['open', 'in_progress', 'waiting_on_hospital'];

function ticketNotFound(): Error {
  return Object.assign(new Error('Ticket not found'), { status: 404, code: 'NOT_FOUND' });
}

// Builds an internal note recorded by the system (access events, SLA breaches)
export function systemNote(text: string): TicketMessage {
  return {
    id: randomUUID(), author_id: null, author_name: 'System',
    kind: 'internal', text, attachments: [], created_at: new Date().toISOString(),
  };
}

export function withNote(messages: unknown, note: TicketMessage): object {
  const list = Array.isArray(messages) ? (messages as TicketMessage[]) : [];
  return [...list, note] as unknown as object;
}

// ─── Tickets ─────────────────────────────────────────────────────────────────
export async function listTickets(query: TicketFilterInput) {
  const { skip, take, page, limit } = parsePagination(query);
  const now = new Date();
  const where: Record<string, unknown> = {};

  if (query.search) {
    where.OR = [
      { ticketNo: { contains: query.search, mode: 'insensitive' } },
      { subject: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.hospitalId) where.hospitalId = query.hospitalId;
  if (query.status) where.status = query.status;
  if (query.priority) where.priority = query.priority;
  if (query.assignedTo) where.assignedTo = query.assignedTo;
  const slaBreached = String(query.slaBreached ?? '').toLowerCase();
  if (slaBreached === 'true') {
    where.slaDueAt = { lt: now };
    where.status = { in: OPEN_STATUSES };
  }
  if (query.dateFrom || query.dateTo) {
    where.createdAt = {
      ...(query.dateFrom && { gte: new Date(query.dateFrom) }),
      ...(query.dateTo && { lte: new Date(query.dateTo) }),
    };
  }

  const [tickets, total] = await Promise.all([
    prisma.supportTicket.findMany({
      where, skip, take, orderBy: { createdAt: 'desc' },
      include: {
        hospital: { select: { name: true, code: true } },
        assignee: { select: { name: true } },
      },
    }),
    prisma.supportTicket.count({ where }),
  ]);

  return paginatedResponse(
    tickets.map((t) => ({ ...t, slaBreached: OPEN_STATUSES.includes(t.status) && t.slaDueAt < now })),
    total, page, limit,
  );
}

export async function createTicket(data: CreateTicketInput, actorId: string, attachmentFiles: Express.Multer.File[] = []) {
  const hospital = await prisma.hospital.findUnique({ where: { id: data.hospitalId }, select: { id: true } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });
  const slaDueAt = new Date(Date.now() + (SLA_HOURS[data.priority] ?? 24) * 3600000);
  const attachments = attachmentFiles.map((f) => ({
    filename: f.originalname,
    url: `/uploads/tickets/${path.basename(f.path)}`,
    size: f.size,
  }));

  const ticket = await prisma.$transaction(async (tx) => tx.supportTicket.create({
    data: {
      ticketNo: await allocateNumber(tx, 'ticket'),
      hospitalId: data.hospitalId,
      subject: data.subject,
      description: data.description,
      category: data.category,
      priority: data.priority,
      raisedByName: data.raisedByName,
      raisedByContact: data.raisedByContact,
      attachments,
      slaDueAt,
      createdBy: actorId,
    },
    include: { hospital: true },
  }));

  await audit({ userId: actorId, hospitalId: data.hospitalId, action: 'ticket.create', module: 'support', entityId: ticket.id, newValues: { ticketNo: ticket.ticketNo, subject: data.subject } });
  return ticket;
}

export async function getTicket(id: string) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      hospital: {
        include: {
          plan: { select: { roleUserCaps: true, accessFeatures: true } },
        },
      },
      assignee: { select: { name: true, email: true } },
    },
  });
  if (!ticket) throw ticketNotFound();
  const unlockedRoles = resolveUnlockedRoles(ticket.hospital.enabledModules);
  return {
    ...ticket,
    slaBreached: OPEN_STATUSES.includes(ticket.status) && ticket.slaDueAt < new Date(),
    hospitalContext: {
      enabledModules: ticket.hospital.enabledModules,
      limits: ticket.hospital.limits,
      config: ticket.hospital.config,
      unlockedRoles,
      roleUserCaps: (ticket.hospital.plan?.roleUserCaps as Record<string, number>) ?? {},
      accessFeatures: (ticket.hospital.plan?.accessFeatures as string[]) ?? [],
    },
  };
}

export async function addMessage(id: string, data: AddMessageInput, actorId: string, authorName: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, include: { hospital: true } });
  if (!ticket) throw ticketNotFound();

  const messages = (ticket.messages as unknown as TicketMessage[]) ?? [];
  const newMsg: TicketMessage = {
    id: randomUUID(), author_id: actorId, author_name: authorName,
    kind: data.kind, text: data.text, attachments: [], created_at: new Date().toISOString(),
  };
  messages.push(newMsg);

  await prisma.supportTicket.update({
    where: { id },
    data: { messages: messages as unknown as object, updatedAt: new Date() },
  });

  // Email hospital on reply (not internal note)
  if (data.kind === 'reply') {
    await sendTemplatedEmail('TICKET_UPDATE', ticket.hospital.email, {
      ticket_no: ticket.ticketNo,
      subject: ticket.subject,
      status: ticket.status,
      message: data.text,
    });

    if (ticket.hospitalTaskId || ticket.id) {
      try {
        const linkedTask = ticket.hospitalTaskId
          ? await prisma.task.findUnique({ where: { id: ticket.hospitalTaskId } })
          : await prisma.task.findFirst({ where: { platformTicketId: ticket.id } });
        if (linkedTask) {
          const thread = Array.isArray(linkedTask.thread) ? [...(linkedTask.thread as any[])] : [];
          thread.push({
            by: authorName || 'platform_support',
            at: new Date().toISOString(),
            text: `[Platform Support] ${data.text}`,
            visible_to_raiser: true,
          });
          await prisma.task.update({
            where: { id: linkedTask.id },
            data: { thread },
          });
        }
      } catch {
        // non-blocking
      }
    }
  }

  await audit({ userId: actorId, hospitalId: ticket.hospitalId, action: `ticket.message_${data.kind}`, module: 'support', entityId: id });
  return newMsg;
}

export async function updateTicket(id: string, data: UpdateTicketInput, actorId: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, include: { hospital: true } });
  if (!ticket) throw ticketNotFound();

  const updates: Record<string, unknown> = {};
  if (data.assignedTo !== undefined) {
    if (data.assignedTo) {
      const assignee = await prisma.user.findUnique({ where: { id: data.assignedTo }, select: { role: true, status: true } });
      if (!assignee || assignee.status !== 'active' || !['super_admin', 'support_engineer'].includes(assignee.role)) {
        throw Object.assign(new Error('Tickets can only be assigned to an active super admin or support engineer'), { status: 400, code: 'INVALID_ASSIGNEE' });
      }
    }
    updates.assignedTo = data.assignedTo;
  }
  if (data.priority && data.priority !== ticket.priority) {
    updates.priority = data.priority;
    // SLA is measured from creation using the new priority's hours
    updates.slaDueAt = new Date(ticket.createdAt.getTime() + (SLA_HOURS[data.priority] ?? 24) * 3600000);
  }
  const statusChanged = data.status !== undefined && data.status !== ticket.status;
  if (statusChanged) {
    updates.status = data.status;
    if (data.status === 'resolved') updates.resolvedAt = new Date();
    if (data.status === 'closed') updates.closedAt = new Date();
  }

  const updated = await prisma.supportTicket.update({ where: { id }, data: updates });

  if (statusChanged) {
    await sendTemplatedEmail('TICKET_UPDATE', ticket.hospital.email, {
      ticket_no: ticket.ticketNo,
      subject: ticket.subject,
      status: String(data.status),
      message: `Your ticket status is now ${String(data.status).replace(/_/g, ' ')}.`,
    });

    if (ticket.hospitalTaskId || ticket.id) {
      try {
        const linkedTask = ticket.hospitalTaskId
          ? await prisma.task.findUnique({ where: { id: ticket.hospitalTaskId } })
          : await prisma.task.findFirst({ where: { platformTicketId: ticket.id } });
        if (linkedTask) {
          const thread = Array.isArray(linkedTask.thread) ? [...(linkedTask.thread as any[])] : [];
          thread.push({
            by: 'platform_support',
            at: new Date().toISOString(),
            text: `Platform support ticket ${ticket.ticketNo} status changed to ${String(data.status)}`,
            visible_to_raiser: true,
          });
          let nextTaskStatus = linkedTask.status;
          if (data.status === 'resolved' || data.status === 'closed') {
            if (linkedTask.status === 'waiting_platform') {
              nextTaskStatus = 'in_progress';
            }
          }
          await prisma.task.update({
            where: { id: linkedTask.id },
            data: { thread, status: nextTaskStatus },
          });
          if (linkedTask.assignedUserId) {
            await createNotification(ticket.hospitalId, linkedTask.assignedUserId, {
              type: 'IT_PLATFORM_TICKET_UPDATE',
              title: `Platform ticket ${ticket.ticketNo} updated`,
              body: `Platform ticket status changed to ${data.status} for IT Ticket ${linkedTask.taskNo}`,
            }).catch(() => {});
          }
        }
      } catch {
        // non-blocking
      }
    }
  }

  await audit({
    userId: actorId, hospitalId: ticket.hospitalId, action: 'ticket.update', module: 'support', entityId: id,
    oldValues: { assignedTo: ticket.assignedTo, priority: ticket.priority, status: ticket.status },
    newValues: data,
  });
  return updated;
}

export async function requestSupportAccess(id: string, data: AccessRequestInput, actorId: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id } });
  if (!ticket) throw ticketNotFound();
  if (ticket.accessStatus === 'approved' || ticket.accessStatus === 'requested') {
    throw Object.assign(new Error('This ticket already has an open or active access request'), { status: 409, code: 'CONFLICT' });
  }
  if (!OPEN_STATUSES.includes(ticket.status)) {
    throw Object.assign(new Error('Support access can only be requested on an open ticket'), { status: 409, code: 'INVALID_STATUS' });
  }

  await prisma.supportTicket.update({
    where: { id },
    data: {
      accessStatus: 'requested',
      accessReason: data.reason,
      accessHours: data.hours,
      accessRequestedBy: actorId,
      accessRequestedAt: new Date(),
      accessDecidedBy: null,
      accessDecidedAt: null,
      accessExpiresAt: null,
      messages: withNote(ticket.messages, systemNote(`Support access requested for ${data.hours} hour(s): ${data.reason}`)),
    },
  });

  await audit({ userId: actorId, hospitalId: ticket.hospitalId, action: 'ticket.access_requested', module: 'support', entityId: id, newValues: data });
}

// Hospital Admin approves or rejects (hospital-side endpoint, spec 10.2 / 10.4)
export async function decideSupportAccess(ticketId: string, data: AccessDecisionInput, actorId: string, actorHospitalId: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  // A hospital admin can only see their own hospital's tickets
  if (!ticket || ticket.hospitalId !== actorHospitalId) throw ticketNotFound();
  if (ticket.accessStatus !== 'requested') {
    throw Object.assign(new Error('There is no pending access request on this ticket'), { status: 409, code: 'INVALID_STATUS' });
  }

  const now = new Date();
  const approved = data.decision === 'approve';
  const expiresAt = approved ? new Date(now.getTime() + (ticket.accessHours ?? 1) * 3600000) : null;
  await prisma.supportTicket.update({
    where: { id: ticketId },
    data: {
      accessStatus: approved ? 'approved' : 'rejected',
      accessDecidedBy: actorId,
      accessDecidedAt: now,
      accessExpiresAt: expiresAt,
      messages: withNote(ticket.messages, systemNote(approved
        ? `Support access approved by the hospital until ${expiresAt!.toISOString()}`
        : `Support access rejected by the hospital${data.remarks ? `: ${data.remarks}` : ''}`)),
    },
  });

  await audit({
    userId: actorId, hospitalId: ticket.hospitalId, entityId: ticketId, module: 'support',
    action: approved ? 'ticket.access_approved' : 'ticket.access_rejected',
    newValues: { decision: data.decision, expiresAt: expiresAt?.toISOString() ?? null },
  });
  return { accessStatus: approved ? 'approved' : 'rejected', accessExpiresAt: expiresAt };
}

export async function revokeSupportAccess(id: string, actorId: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id } });
  if (!ticket) throw ticketNotFound();
  if (ticket.accessStatus !== 'approved' && ticket.accessStatus !== 'requested') {
    throw Object.assign(new Error('No active access to revoke'), { status: 409, code: 'INVALID_STATUS' });
  }

  await prisma.supportTicket.update({
    where: { id },
    data: {
      accessStatus: 'revoked',
      accessExpiresAt: ticket.accessStatus === 'approved' ? new Date() : ticket.accessExpiresAt,
      messages: withNote(ticket.messages, systemNote('Support access revoked')),
    },
  });

  await audit({ userId: actorId, hospitalId: ticket.hospitalId, action: 'ticket.access_revoked', module: 'support', entityId: id });
}
