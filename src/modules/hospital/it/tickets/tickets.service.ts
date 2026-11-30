import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { allocateNumber } from '../../../../utils/numbering';
import { getNextSequenceNumber } from '../../common/numbering';
import { createNotification } from '../../notifications/notifications.service';
import type {
  ItTicketCategory,
  ItTicketPriority,
  ItTicketStatus,
} from './tickets.schemas';

export interface ThreadMessage {
  by: string;
  at: string;
  text: string;
  visible_to_raiser: boolean;
  attachments?: string[];
}

export interface TicketTargetConfig {
  response_min: number;
  resolve_min: number;
}

export const DEFAULT_TICKET_TARGETS: Record<ItTicketPriority, TicketTargetConfig> = {
  urgent: { response_min: 15, resolve_min: 60 },
  high: { response_min: 30, resolve_min: 240 },
  normal: { response_min: 120, resolve_min: 720 },
  low: { response_min: 240, resolve_min: 1440 },
};

/**
 * Loads IT SLA targets and location configuration from hospital_settings.
 */
export async function getItTicketConfig(hospitalId: string) {
  const setting = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'it',
      },
    },
  });

  const itData = (setting?.value as Record<string, any>) || {};
  const targets: Record<ItTicketPriority, TicketTargetConfig> = {
    ...DEFAULT_TICKET_TARGETS,
    ...(itData.ticket_targets || {}),
  };
  const patientCareLocationIds: string[] = Array.isArray(itData.patient_care_location_ids)
    ? itData.patient_care_location_ids
    : [];
  const autoCloseDays: number = typeof itData.auto_close_days === 'number' ? itData.auto_close_days : 3;

  return { targets, patientCareLocationIds, autoCloseDays };
}

/**
 * Derives priority based on hospital patient-care locations.
 */
export async function derivePriority(
  hospitalId: string,
  locationId?: string | null,
  deviceId?: string | null,
  requestedPriority?: ItTicketPriority,
): Promise<ItTicketPriority> {
  if (requestedPriority) {
    return requestedPriority;
  }

  const { patientCareLocationIds } = await getItTicketConfig(hospitalId);

  // If directly tied to a patient care location (ICU, Emergency, OT, Pharmacy, etc.)
  if (locationId && patientCareLocationIds.includes(locationId)) {
    return 'urgent';
  }

  // If tied to a device located in a patient care location
  if (deviceId) {
    const device = await prisma.device.findUnique({
      where: { id: deviceId },
      select: { locationId: true },
    });
    if (device?.locationId && patientCareLocationIds.includes(device.locationId)) {
      return 'urgent';
    }
  }

  return 'normal';
}

/**
 * Creates an IT ticket (used both by IT staff and staff self-service).
 */
export async function createTicket(
  hospitalId: string,
  actorId: string,
  input: {
    category: ItTicketCategory;
    title?: string;
    subject?: string;
    description: string;
    priority?: ItTicketPriority;
    deviceId?: string;
    locationId?: string;
    raisedBy?: string;
    assignedUserId?: string;
    attachments?: string[];
  },
  isSelfService: boolean = false,
) {
  const { targets } = await getItTicketConfig(hospitalId);

  // Resolve raiser
  const raisedBy = isSelfService ? actorId : (input.raisedBy || actorId);

  // Resolve priority (patient care locations get urgent by default)
  const priority = await derivePriority(
    hospitalId,
    input.locationId,
    input.deviceId,
    input.priority,
  );

  const target = targets[priority] || DEFAULT_TICKET_TARGETS[priority];
  const now = new Date();
  const responseDueAt = new Date(now.getTime() + target.response_min * 60 * 1000);
  const dueAt = new Date(now.getTime() + target.resolve_min * 60 * 1000);

  const title = input.title || input.subject || `${input.category.toUpperCase()} issue: ${input.description.slice(0, 60)}`;
  let taskNo = await getNextSequenceNumber(hospitalId, 'it_ticket');
  while (await prisma.task.findUnique({ where: { hospitalId_taskNo: { hospitalId, taskNo } } })) {
    taskNo = await getNextSequenceNumber(hospitalId, 'it_ticket');
  }

  const initialThread: ThreadMessage[] = [
    {
      by: raisedBy,
      at: now.toISOString(),
      text: input.description,
      visible_to_raiser: true,
      attachments: input.attachments || [],
    },
  ];

  const status: ItTicketStatus = input.assignedUserId ? 'assigned' : 'pending';

  const task = await prisma.task.create({
    data: {
      hospitalId,
      taskNo,
      taskType: 'it_ticket',
      title,
      comment: input.description,
      details: {
        description: input.description,
        attachments: input.attachments || [],
      },
      category: input.category,
      priority,
      status,
      raisedBy,
      deviceId: input.deviceId || null,
      locationId: input.locationId || null,
      assignedUserId: input.assignedUserId || null,
      startedAt: input.assignedUserId ? now : null,
      thread: initialThread as unknown as Prisma.InputJsonValue,
      responseDueAt,
      dueAt,
      createdBy: actorId,
    },
    include: {
      device: {
        select: {
          id: true,
          assetTag: true,
          name: true,
          status: true,
          deviceType: true,
        },
      },
      location: {
        select: {
          id: true,
          code: true,
          name: true,
          locationType: true,
        },
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.create',
    module: 'it',
    entityId: task.id,
    newValues: {
      taskNo: task.taskNo,
      category: task.category,
      priority: task.priority,
      raisedBy: task.raisedBy,
    },
  });

  // If urgent, trigger high-priority alerts
  if (priority === 'urgent') {
    // Notify all active IT admins / helpdesk
    const itUsers = await prisma.user.findMany({
      where: {
        hospitalId,
        status: 'active',
        subRole: { in: ['it_admin', 'it_helpdesk'] },
      },
      select: { id: true },
    });

    for (const itUser of itUsers) {
      await createNotification(hospitalId, itUser.id, {
        type: 'IT_URGENT_TICKET',
        title: `URGENT IT Ticket: ${task.taskNo}`,
        body: `${task.title} in critical patient-care area. Response target: ${target.response_min}m.`,
        data: { ticketId: task.id, taskNo: task.taskNo },
      }).catch(() => {});
    }
  }

  return task;
}

/**
 * Lists tickets for the IT queue with full metadata, search, and analytical counters.
 */
export async function listTickets(
  hospitalId: string,
  filter: {
    status?: string;
    priority?: string;
    category?: string;
    assigned?: string;
    location?: string;
    deviceId?: string;
    q?: string;
    page?: number;
    limit?: number;
  },
) {
  const page = Math.max(1, Number(filter.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(filter.limit) || 25));
  const skip = (page - 1) * limit;

  const where: Prisma.TaskWhereInput = {
    hospitalId,
    taskType: 'it_ticket',
  };

  if (filter.status) {
    const statuses = filter.status.split(',').map((s) => s.trim());
    where.status = statuses.length === 1 ? statuses[0] : { in: statuses };
  }

  if (filter.priority) {
    const priorities = filter.priority.split(',').map((p) => p.trim());
    where.priority = priorities.length === 1 ? priorities[0] : { in: priorities };
  }

  if (filter.category) {
    const categories = filter.category.split(',').map((c) => c.trim());
    where.category = categories.length === 1 ? categories[0] : { in: categories };
  }

  if (filter.assigned) {
    where.assignedUserId = filter.assigned;
  }

  if (filter.location) {
    where.locationId = filter.location;
  }

  if (filter.deviceId) {
    where.deviceId = filter.deviceId;
  }

  if (filter.q) {
    const query = filter.q.trim();
    where.OR = [
      { taskNo: { contains: query, mode: 'insensitive' } },
      { title: { contains: query, mode: 'insensitive' } },
      { comment: { contains: query, mode: 'insensitive' } },
    ];
  }

  const [total, tickets, openCount, urgentCount, breachCount] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { responseDueAt: 'asc' },
        { createdAt: 'desc' },
      ],
      include: {
        device: {
          select: {
            id: true,
            assetTag: true,
            name: true,
            status: true,
            deviceType: true,
          },
        },
        location: {
          select: {
            id: true,
            code: true,
            name: true,
            locationType: true,
          },
        },
      },
    }),
    prisma.task.count({
      where: {
        hospitalId,
        taskType: 'it_ticket',
        status: { in: ['pending', 'assigned', 'in_progress', 'waiting_user', 'waiting_vendor', 'waiting_platform'] },
      },
    }),
    prisma.task.count({
      where: {
        hospitalId,
        taskType: 'it_ticket',
        priority: 'urgent',
        status: { in: ['pending', 'assigned', 'in_progress', 'waiting_user', 'waiting_vendor', 'waiting_platform'] },
      },
    }),
    prisma.task.count({
      where: {
        hospitalId,
        taskType: 'it_ticket',
        status: { in: ['pending', 'assigned'] },
        responseDueAt: { lt: new Date() },
      },
    }),
  ]);

  // Enrich with user names (assigned user and raised by)
  const userIds = new Set<string>();
  for (const t of tickets) {
    if (t.assignedUserId) userIds.add(t.assignedUserId);
    if (t.raisedBy) userIds.add(t.raisedBy);
  }

  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(userIds) } },
    select: { id: true, name: true, employeeCode: true, role: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  const data = tickets.map((t) => ({
    id: t.id,
    taskNo: t.taskNo,
    title: t.title,
    description: t.comment,
    category: t.category,
    priority: t.priority,
    status: t.status,
    raisedBy: t.raisedBy ? userMap.get(t.raisedBy) || { id: t.raisedBy } : null,
    assignedTo: t.assignedUserId ? userMap.get(t.assignedUserId) || { id: t.assignedUserId } : null,
    device: t.device,
    location: (t as any).location || null,
    locationId: t.locationId,
    platformTicketId: t.platformTicketId,
    responseDueAt: t.responseDueAt,
    dueAt: t.dueAt,
    resolvedAt: t.resolvedAt,
    autoCloseAt: t.autoCloseAt,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    threadCount: Array.isArray(t.thread) ? t.thread.length : 0,
  }));

  return {
    tickets: data,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      openCount,
      urgentCount,
      breachCount,
    },
  };
}

/**
 * Lists tickets for the authenticated staff member's self-service portal.
 * Filters strictly by raisedBy and strips internal notes from the thread.
 */
export async function listSelfServiceTickets(
  hospitalId: string,
  userId: string,
  filter: { page?: number; limit?: number; status?: string },
) {
  const page = Math.max(1, Number(filter.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(filter.limit) || 25));
  const skip = (page - 1) * limit;

  const where: Prisma.TaskWhereInput = {
    hospitalId,
    taskType: 'it_ticket',
    raisedBy: userId,
  };

  if (filter.status) {
    const statuses = filter.status.split(',').map((s) => s.trim());
    where.status = statuses.length === 1 ? statuses[0] : { in: statuses };
  }

  const [total, tickets] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        device: {
          select: {
            id: true,
            assetTag: true,
            name: true,
            status: true,
          },
        },
        location: {
          select: {
            id: true,
            code: true,
            name: true,
            locationType: true,
          },
        },
      },
    }),
  ]);

  const sanitizedTickets = tickets.map((t) => {
    const thread = (Array.isArray(t.thread) ? (t.thread as any[]) : []).filter(
      (m) => m.visible_to_raiser !== false,
    );

    return {
      id: t.id,
      taskNo: t.taskNo,
      title: t.title,
      description: t.comment,
      category: t.category,
      priority: t.priority,
      status: t.status,
      device: t.device,
      location: (t as any).location || null,
      locationId: t.locationId,
      resolvedAt: t.resolvedAt,
      resolution: t.resolution,
      autoCloseAt: t.autoCloseAt,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      thread,
    };
  });

  return {
    tickets: sanitizedTickets,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Gets ticket details by ID. Hides internal thread notes if accessed by staff self-service.
 */
export async function getTicketById(
  hospitalId: string,
  ticketId: string,
  viewerUserId?: string,
  isSelfService: boolean = false,
) {
  const ticket = await prisma.task.findFirst({
    where: {
      id: ticketId,
      hospitalId,
      taskType: 'it_ticket',
    },
    include: {
      device: true,
      location: true,
      platformTicket: {
        select: {
          id: true,
          ticketNo: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
        },
      },
    },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (isSelfService && ticket.raisedBy !== viewerUserId) {
    const isItStaff = viewerUserId ? await prisma.user.findFirst({ where: { id: viewerUserId, role: 'it' } }) : null;
    if (!isItStaff) {
      throw Object.assign(new Error('Access denied to this ticket'), { status: 403, code: 'FORBIDDEN' });
    }
  }

  let thread = Array.isArray(ticket.thread) ? (ticket.thread as any[]) : [];
  if (isSelfService) {
    thread = thread.filter((m) => m.visible_to_raiser !== false);
  }

  // Populate users for assignedTo and raisedBy
  let assignedTo = null;
  let raisedBy = null;

  if (ticket.assignedUserId) {
    assignedTo = await prisma.user.findUnique({
      where: { id: ticket.assignedUserId },
      select: { id: true, name: true, employeeCode: true, role: true, email: true },
    });
  }

  if (ticket.raisedBy) {
    raisedBy = await prisma.user.findUnique({
      where: { id: ticket.raisedBy },
      select: { id: true, name: true, employeeCode: true, role: true, department: true },
    });
  }

  return {
    ...ticket,
    thread,
    assignedTo,
    raisedBy,
  };
}

/**
 * Assigns ticket to an IT user and updates status if previously pending.
 */
export async function assignTicket(
  hospitalId: string,
  ticketId: string,
  assigneeUserId: string,
  actorId: string,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const assignee = await prisma.user.findFirst({
    where: { id: assigneeUserId, hospitalId, status: 'active' },
    select: { id: true, name: true, employeeCode: true, role: true },
  });

  if (!assignee) {
    throw Object.assign(new Error('Assigned user not found or inactive'), { status: 404, code: 'USER_NOT_FOUND' });
  }

  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  thread.push({
    by: actorId,
    at: new Date().toISOString(),
    text: `Assigned ticket to ${assignee.name} (${assignee.employeeCode || assignee.role})`,
    visible_to_raiser: false,
  });

  const nextStatus = ticket.status === 'pending' ? 'assigned' : ticket.status;

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      assignedUserId: assignee.id,
      status: nextStatus,
      startedAt: ticket.startedAt || new Date(),
      thread: thread as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.assign',
    module: 'it',
    entityId: ticketId,
    oldValues: { assignedUserId: ticket.assignedUserId, status: ticket.status },
    newValues: { assignedUserId: assignee.id, status: nextStatus },
  });

  await createNotification(hospitalId, assignee.id, {
    type: 'IT_TICKET_ASSIGNED',
    title: `Assigned IT Ticket: ${ticket.taskNo}`,
    body: `${ticket.title} (Priority: ${ticket.priority})`,
    data: { ticketId: ticket.id, taskNo: ticket.taskNo },
  }).catch(() => {});

  return updated;
}

/**
 * Appends a comment to the ticket thread.
 */
export async function addComment(
  hospitalId: string,
  ticketId: string,
  text: string,
  actorId: string,
  visibleToRaiser: boolean = true,
  attachments: string[] = [],
  isSelfService: boolean = false,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (isSelfService && ticket.raisedBy !== actorId) {
    const isItStaff = actorId ? await prisma.user.findFirst({ where: { id: actorId, role: 'it' } }) : null;
    if (!isItStaff) {
      throw Object.assign(new Error('Access denied to this ticket'), { status: 403, code: 'FORBIDDEN' });
    }
  }

  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  const now = new Date();

  thread.push({
    by: actorId,
    at: now.toISOString(),
    text,
    visible_to_raiser: isSelfService ? true : visibleToRaiser,
    attachments,
  });

  let nextStatus = ticket.status;
  // If user replies when status is waiting_user, advance to in_progress
  if (isSelfService && ticket.status === 'waiting_user') {
    nextStatus = 'in_progress';
  }

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      thread: thread as unknown as Prisma.InputJsonValue,
      status: nextStatus,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: isSelfService ? 'it_ticket.self_service_comment' : 'it_ticket.comment',
    module: 'it',
    entityId: ticketId,
    newValues: { text, visibleToRaiser: isSelfService ? true : visibleToRaiser },
  });

  // Notifications
  if (isSelfService) {
    // Notify assignee if assigned
    if (ticket.assignedUserId) {
      await createNotification(hospitalId, ticket.assignedUserId, {
        type: 'IT_TICKET_USER_REPLY',
        title: `Reply on Ticket ${ticket.taskNo}`,
        body: text.slice(0, 100),
        data: { ticketId: ticket.id },
      }).catch(() => {});
    }
  } else if (visibleToRaiser && ticket.raisedBy) {
    // Notify raiser of IT response
    await createNotification(hospitalId, ticket.raisedBy, {
      type: 'IT_TICKET_UPDATE',
      title: `Update on IT Ticket ${ticket.taskNo}`,
      body: text.slice(0, 100),
      data: { ticketId: ticket.id },
    }).catch(() => {});
  }

  return updated;
}

/**
 * Updates ticket status with an optional status note recorded in thread.
 */
export async function updateStatus(
  hospitalId: string,
  ticketId: string,
  status: ItTicketStatus,
  actorId: string,
  note?: string,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  const now = new Date();

  thread.push({
    by: actorId,
    at: now.toISOString(),
    text: note ? `Status changed to ${status}: ${note}` : `Status changed to ${status}`,
    visible_to_raiser: ['in_progress', 'waiting_user', 'resolved', 'closed'].includes(status),
  });

  const updates: Prisma.TaskUpdateInput = {
    status,
    thread: thread as unknown as Prisma.InputJsonValue,
  };

  if (status === 'closed') {
    updates.completedAt = now;
  } else if (status === 'resolved' && !ticket.resolvedAt) {
    const { autoCloseDays } = await getItTicketConfig(hospitalId);
    updates.resolvedAt = now;
    updates.autoCloseAt = new Date(now.getTime() + autoCloseDays * 24 * 60 * 60 * 1000);
  } else if (status === 'reopened') {
    updates.resolvedAt = null;
    updates.autoCloseAt = null;
    updates.completedAt = null;
  }

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: updates,
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.status_change',
    module: 'it',
    entityId: ticketId,
    oldValues: { status: ticket.status },
    newValues: { status, note },
  });

  return updated;
}

/**
 * Updates IT ticket attributes (category, priority, title, description, locationId, deviceId).
 */
export async function updateTicket(
  hospitalId: string,
  ticketId: string,
  input: {
    title?: string;
    subject?: string;
    description?: string;
    category?: ItTicketCategory;
    priority?: ItTicketPriority;
    locationId?: string | null;
    deviceId?: string | null;
  },
  actorId: string,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const updates: Prisma.TaskUncheckedUpdateInput = {};
  const changedFields: string[] = [];

  const newTitle = input.title || input.subject;
  if (newTitle && newTitle !== ticket.title) {
    updates.title = newTitle;
    changedFields.push('title');
  }

  if (input.description && input.description !== ticket.comment) {
    updates.comment = input.description;
    const currentDetails = (ticket.details as Record<string, any>) || {};
    updates.details = { ...currentDetails, description: input.description };
    changedFields.push('description');
  }

  if (input.category && input.category !== ticket.category) {
    updates.category = input.category;
    changedFields.push(`category (${ticket.category} -> ${input.category})`);
  }

  if (input.priority && input.priority !== ticket.priority) {
    updates.priority = input.priority;
    changedFields.push(`priority (${ticket.priority} -> ${input.priority})`);

    // Recalculate SLA targets if ticket is still in pending/assigned state
    if (['pending', 'assigned'].includes(ticket.status)) {
      const { targets } = await getItTicketConfig(hospitalId);
      const target = targets[input.priority] || DEFAULT_TICKET_TARGETS[input.priority];
      const baseTime = ticket.createdAt || new Date();
      updates.responseDueAt = new Date(baseTime.getTime() + target.response_min * 60 * 1000);
      updates.dueAt = new Date(baseTime.getTime() + target.resolve_min * 60 * 1000);
    }
  }

  if (input.locationId !== undefined && input.locationId !== ticket.locationId) {
    updates.locationId = input.locationId;
    changedFields.push('locationId');
  }

  if (input.deviceId !== undefined && input.deviceId !== ticket.deviceId) {
    updates.deviceId = input.deviceId;
    changedFields.push('deviceId');
  }

  if (changedFields.length > 0) {
    const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
    thread.push({
      by: actorId,
      at: new Date().toISOString(),
      text: `Ticket updated: ${changedFields.join(', ')}`,
      visible_to_raiser: false,
    });
    updates.thread = thread as unknown as Prisma.InputJsonValue;
  }

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: updates,
    include: {
      device: {
        select: {
          id: true,
          assetTag: true,
          name: true,
          status: true,
          deviceType: true,
        },
      },
      location: {
        select: {
          id: true,
          code: true,
          name: true,
          locationType: true,
        },
      },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.update',
    module: 'it',
    entityId: ticketId,
    oldValues: {
      title: ticket.title,
      category: ticket.category,
      priority: ticket.priority,
      locationId: ticket.locationId,
      deviceId: ticket.deviceId,
    },
    newValues: { ...input },
  });

  return updated;
}

/**
 * Links a device to the ticket with option to mark it down.
 */
export async function linkDevice(
  hospitalId: string,
  ticketId: string,
  deviceId: string,
  markDown: boolean = false,
  actorId: string,
) {
  const [ticket, device] = await Promise.all([
    prisma.task.findFirst({ where: { id: ticketId, hospitalId, taskType: 'it_ticket' } }),
    prisma.device.findFirst({ where: { id: deviceId, hospitalId } }),
  ]);

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }
  if (!device) {
    throw Object.assign(new Error('Device not found'), { status: 404, code: 'DEVICE_NOT_FOUND' });
  }

  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  const now = new Date();

  thread.push({
    by: actorId,
    at: now.toISOString(),
    text: `Linked device ${device.assetTag} (${device.name})${markDown ? ' and marked device down' : ''}`,
    visible_to_raiser: false,
  });

  await prisma.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: ticketId },
      data: {
        deviceId,
        thread: thread as unknown as Prisma.InputJsonValue,
      },
    });

    if (markDown && device.status !== 'down') {
      const history = Array.isArray(device.history) ? [...(device.history as any[])] : [];
      history.push({
        at: now.toISOString(),
        by: actorId,
        change: 'status',
        from: device.status,
        to: 'down',
        reason: `Linked to IT Ticket ${ticket.taskNo}: ${ticket.title}`,
      });

      await tx.device.update({
        where: { id: deviceId },
        data: {
          status: 'down',
          statusReason: `Reported down via ticket ${ticket.taskNo}`,
          history: history as unknown as Prisma.InputJsonValue,
        },
      });
    }
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.link_device',
    module: 'it',
    entityId: ticketId,
    newValues: { deviceId, markDown },
  });

  return { success: true, deviceId, markDown };
}

/**
 * Escalates IT ticket to platform support, creating a linked support_tickets entry.
 */
export async function escalateToPlatform(
  hospitalId: string,
  ticketId: string,
  input: {
    summary: string;
    description?: string;
    priority?: ItTicketPriority;
  },
  actorId: string,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
    include: { hospital: true },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  // Priority mapping to platform support_tickets: 'low' | 'medium' | 'high' | 'critical'
  const reqPriority = input.priority || ticket.priority;
  const mappedPriority =
    reqPriority === 'urgent' ? 'critical' : reqPriority === 'normal' ? 'medium' : reqPriority;

  const now = new Date();
  const slaHours = mappedPriority === 'critical' ? 4 : mappedPriority === 'high' ? 8 : 24;
  const slaDueAt = new Date(now.getTime() + slaHours * 60 * 60 * 1000);

  const result = await prisma.$transaction(async (tx) => {
    const ticketNo = await allocateNumber(tx, 'ticket');

    const supportCategory =
      ticket.category === 'integration'
        ? 'integrations'
        : ticket.category === 'printer'
        ? 'printing'
        : ticket.category === 'login'
        ? 'login'
        : 'bug';

    const supportTicket = await tx.supportTicket.create({
      data: {
        ticketNo,
        hospitalId,
        subject: `[Hospital Escalation] ${input.summary}`,
        description: `${input.description || input.summary}\n\n---\nLinked IT Ticket: ${ticket.taskNo} (${ticket.title})`,
        category: supportCategory,
        priority: mappedPriority,
        status: 'open',
        slaDueAt,
        hospitalTaskId: ticket.id,
        raisedByRole: 'it_admin',
        createdBy: actorId,
      },
    });

    const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
    thread.push({
      by: actorId,
      at: now.toISOString(),
      text: `Escalated to platform support ticket ${supportTicket.ticketNo}: ${input.summary}`,
      visible_to_raiser: true,
    });

    const updatedTask = await tx.task.update({
      where: { id: ticketId },
      data: {
        platformTicketId: supportTicket.id,
        status: 'waiting_platform',
        thread: thread as unknown as Prisma.InputJsonValue,
      },
    });

    return { supportTicket, updatedTask };
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.escalate_platform',
    module: 'it',
    entityId: ticketId,
    newValues: {
      platformTicketId: result.supportTicket.id,
      platformTicketNo: result.supportTicket.ticketNo,
      summary: input.summary,
    },
  });

  return {
    success: true,
    platformTicket: {
      id: result.supportTicket.id,
      ticketNo: result.supportTicket.ticketNo,
      status: result.supportTicket.status,
    },
    ticket: result.updatedTask,
  };
}

/**
 * Resolves IT ticket with resolution note and sets autoCloseAt timer.
 */
export async function resolveTicket(
  hospitalId: string,
  ticketId: string,
  resolution: string,
  actorId: string,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const { autoCloseDays } = await getItTicketConfig(hospitalId);
  const now = new Date();
  const autoCloseAt = new Date(now.getTime() + autoCloseDays * 24 * 60 * 60 * 1000);

  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  thread.push({
    by: actorId,
    at: now.toISOString(),
    text: `Resolved: ${resolution}`,
    visible_to_raiser: true,
  });

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      status: 'resolved',
      resolvedAt: now,
      resolution,
      autoCloseAt,
      thread: thread as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.resolve',
    module: 'it',
    entityId: ticketId,
    newValues: { resolution, autoCloseAt },
  });

  if (ticket.raisedBy) {
    await createNotification(hospitalId, ticket.raisedBy, {
      type: 'IT_TICKET_RESOLVED',
      title: `IT Ticket ${ticket.taskNo} has been resolved`,
      body: `Resolution: ${resolution}. Please confirm or it will auto-close in ${autoCloseDays} days.`,
      data: { ticketId: ticket.id, taskNo: ticket.taskNo },
    }).catch(() => {});
  }

  return updated;
}

/**
 * Closes an IT ticket (by IT staff).
 */
export async function closeTicket(hospitalId: string, ticketId: string, actorId: string) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const now = new Date();
  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  thread.push({
    by: actorId,
    at: now.toISOString(),
    text: 'Ticket closed by IT staff.',
    visible_to_raiser: true,
  });

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      status: 'closed',
      completedAt: now,
      thread: thread as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.close',
    module: 'it',
    entityId: ticketId,
    oldValues: { status: ticket.status },
    newValues: { status: 'closed' },
  });

  return updated;
}

/**
 * Confirms resolution and closes ticket from the raiser's self-service portal.
 */
export async function confirmResolved(hospitalId: string, ticketId: string, userId: string) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (ticket.raisedBy !== userId) {
    const isItStaff = userId ? await prisma.user.findFirst({ where: { id: userId, role: 'it' } }) : null;
    if (!isItStaff) {
      throw Object.assign(new Error('Only the ticket raiser can confirm resolution'), {
        status: 403,
        code: 'FORBIDDEN',
      });
    }
  }

  const now = new Date();
  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  thread.push({
    by: userId,
    at: now.toISOString(),
    text: 'Raiser confirmed resolution. Ticket closed successfully.',
    visible_to_raiser: true,
  });

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      status: 'closed',
      completedAt: now,
      thread: thread as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'it_ticket.confirm_resolved',
    module: 'it',
    entityId: ticketId,
    oldValues: { status: ticket.status },
    newValues: { status: 'closed' },
  });

  if (ticket.assignedUserId) {
    await createNotification(hospitalId, ticket.assignedUserId, {
      type: 'IT_TICKET_CONFIRMED',
      title: `Ticket ${ticket.taskNo} confirmed and closed`,
      body: 'Staff member confirmed resolution.',
      data: { ticketId: ticket.id },
    }).catch(() => {});
  }

  return updated;
}

/**
 * Cancels a ticket by the raiser (or IT staff) if pending or assigned.
 */
export async function cancelTicket(
  hospitalId: string,
  ticketId: string,
  userId: string,
  reason?: string,
  isSelfService: boolean = true,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (isSelfService && ticket.raisedBy !== userId) {
    const isItStaff = userId ? await prisma.user.findFirst({ where: { id: userId, role: 'it' } }) : null;
    if (!isItStaff) {
      throw Object.assign(new Error('Only the ticket raiser can cancel this ticket'), {
        status: 403,
        code: 'FORBIDDEN',
      });
    }
  }

  if (['closed', 'cancelled'].includes(ticket.status)) {
    return ticket;
  }

  const now = new Date();
  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  thread.push({
    by: userId,
    at: now.toISOString(),
    text: reason ? `Ticket cancelled: ${reason}` : 'Ticket cancelled by user.',
    visible_to_raiser: true,
  });

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      status: 'cancelled',
      completedAt: now,
      thread: thread as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'it_ticket.cancel',
    module: 'it',
    entityId: ticketId,
    oldValues: { status: ticket.status },
    newValues: { status: 'cancelled', reason },
  });

  if (ticket.assignedUserId) {
    await createNotification(hospitalId, ticket.assignedUserId, {
      type: 'IT_TICKET_CANCELLED',
      title: `Ticket ${ticket.taskNo} cancelled`,
      body: reason ? `Raiser cancelled ticket: ${reason}` : 'Raiser cancelled this ticket.',
      data: { ticketId: ticket.id },
    }).catch(() => {});
  }

  return updated;
}

/**
 * Reopens an IT ticket with a required reason.
 */
export async function reopenTicket(
  hospitalId: string,
  ticketId: string,
  reason: string,
  actorId: string,
) {
  const ticket = await prisma.task.findFirst({
    where: { id: ticketId, hospitalId, taskType: 'it_ticket' },
  });

  if (!ticket) {
    throw Object.assign(new Error('IT Ticket not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const now = new Date();
  const thread = Array.isArray(ticket.thread) ? [...(ticket.thread as any[])] : [];
  thread.push({
    by: actorId,
    at: now.toISOString(),
    text: `Ticket reopened: ${reason}`,
    visible_to_raiser: true,
  });

  const updated = await prisma.task.update({
    where: { id: ticketId },
    data: {
      status: 'reopened',
      resolvedAt: null,
      autoCloseAt: null,
      completedAt: null,
      thread: thread as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'it_ticket.reopen',
    module: 'it',
    entityId: ticketId,
    oldValues: { status: ticket.status },
    newValues: { status: 'reopened', reason },
  });

  if (ticket.assignedUserId) {
    await createNotification(hospitalId, ticket.assignedUserId, {
      type: 'IT_TICKET_REOPENED',
      title: `Ticket ${ticket.taskNo} REOPENED`,
      body: `Reason: ${reason}`,
      data: { ticketId: ticket.id },
    }).catch(() => {});
  }

  return updated;
}

/**
 * Auto-closes tickets in resolved status whose autoCloseAt has elapsed.
 * Scheduled job: Daily 06:00.
 */
export async function autoCloseResolvedTickets(hospitalId?: string) {
  const now = new Date();
  const where: Prisma.TaskWhereInput = {
    taskType: 'it_ticket',
    status: 'resolved',
    autoCloseAt: { lte: now },
  };

  if (hospitalId) {
    where.hospitalId = hospitalId;
  }

  const expiredTickets = await prisma.task.findMany({
    where,
    take: 500,
  });

  let closedCount = 0;
  for (const t of expiredTickets) {
    const thread = Array.isArray(t.thread) ? [...(t.thread as any[])] : [];
    thread.push({
      by: 'system',
      at: now.toISOString(),
      text: 'Auto-closed after resolution grace period elapsed without raiser dispute.',
      visible_to_raiser: true,
    });

    await prisma.task.update({
      where: { id: t.id },
      data: {
        status: 'closed',
        completedAt: now,
        thread: thread as unknown as Prisma.InputJsonValue,
      },
    });

    closedCount++;
  }

  return { closedCount };
}
