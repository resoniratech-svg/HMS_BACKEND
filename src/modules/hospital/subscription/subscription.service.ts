import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../db/prisma';
import { resolveHospitalPackage } from '../../../utils/packageEntitlements';
import { allocateNumber } from '../../../utils/numbering';
import { generateInvoicePdf } from '../../../utils/pdf';
import { audit } from '../../../utils/audit';

export async function getPackageInfo(hospitalId: string) {
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    include: { plan: true },
  });

  const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);

  const [activeUsersCount, activeBedsCount, activeBranchesCount, usersByRole] = await Promise.all([
    prisma.user.count({ where: { hospitalId, status: 'active' } }),
    prisma.location.count({ where: { hospitalId, locationType: 'bed', status: 'active' } }),
    prisma.location.count({ where: { hospitalId, locationType: 'branch', status: 'active' } }),
    prisma.user.groupBy({
      by: ['role'],
      where: { hospitalId, status: 'active' },
      _count: { id: true },
    }),
  ]);

  const roleCaps = pkg.roleUserCaps || {};
  const roleBreakdown = usersByRole.map((r) => ({
    role: r.role,
    count: r._count.id,
    cap: roleCaps[r.role] ?? null,
  }));

  return {
    hospital: {
      id: hospital.id,
      code: hospital.code,
      name: hospital.name,
      status: hospital.status,
      planName: hospital.plan.name,
      planCode: hospital.plan.code,
    },
    package: {
      enabledModules: hospital.enabledModules,
      accessFeatures: pkg.accessFeatures,
      limits: {
        users: {
          max: pkg.unlimitedUsers ? 'unlimited' : pkg.maxUsers,
          used: activeUsersCount,
          available: pkg.unlimitedUsers ? 'unlimited' : Math.max(0, pkg.maxUsers - activeUsersCount),
        },
        beds: {
          max: pkg.maxBeds,
          used: activeBedsCount,
          available: Math.max(0, pkg.maxBeds - activeBedsCount),
        },
        branches: {
          max: pkg.maxBranches,
          used: activeBranchesCount,
          available: Math.max(0, pkg.maxBranches - activeBranchesCount),
        },
      },
      roleBreakdown,
    },
  };
}

export async function getInvoices(hospitalId: string) {
  const invoices = await prisma.invoice.findMany({
    where: { hospitalId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      invoiceNo: true,
      periodFrom: true,
      periodTo: true,
      issueDate: true,
      dueDate: true,
      amount: true,
      taxableAmount: true,
      total: true,
      status: true,
      paidAt: true,
      createdAt: true,
    },
  });

  return invoices;
}

export async function getInvoicePdf(hospitalId: string, invoiceId: string): Promise<Buffer> {
  const invoice = await prisma.invoice.findFirstOrThrow({
    where: { id: invoiceId, hospitalId },
  });

  return generateInvoicePdf(invoice.id);
}

export async function createUpgradeRequest(
  hospitalId: string,
  data: {
    requestedPlanId?: string;
    notes?: string;
    modules?: string[];
    extraUsers?: number;
    extraBeds?: number;
  },
  actorId: string,
) {
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { name: true, code: true },
  });

  const now = new Date();
  const slaDueAt = new Date(now.getTime() + 24 * 3600 * 1000); // 24 hr SLA

  const descriptionLines = [
    `Hospital ${hospital.name} (${hospital.code}) requested a package upgrade.`,
    data.requestedPlanId ? `Requested Plan ID: ${data.requestedPlanId}` : null,
    data.modules?.length ? `Requested Additional Modules: ${data.modules.join(', ')}` : null,
    data.extraUsers ? `Requested Extra User Seats: ${data.extraUsers}` : null,
    data.extraBeds ? `Requested Extra Beds: ${data.extraBeds}` : null,
    data.notes ? `Admin Notes: ${data.notes}` : null,
  ].filter(Boolean);

  const ticket = await prisma.$transaction(async (tx) => {
    const ticketNo = await allocateNumber(tx, 'ticket');
    return tx.supportTicket.create({
      data: {
        ticketNo,
        hospitalId,
        subject: `Subscription Upgrade Request - ${hospital.name}`,
        description: descriptionLines.join('\n'),
        category: 'billing',
        priority: 'medium',
        status: 'open',
        slaDueAt,
        createdBy: actorId,
      },
    });
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.subscription.upgrade_requested',
    module: 'subscription',
    entityId: ticket.id,
    newValues: { ticketNo: ticket.ticketNo },
  });

  return ticket;
}

export async function getSupportTickets(hospitalId: string) {
  return prisma.supportTicket.findMany({
    where: { hospitalId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      ticketNo: true,
      subject: true,
      category: true,
      priority: true,
      status: true,
      slaDueAt: true,
      resolvedAt: true,
      closedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function getSupportTicket(hospitalId: string, id: string) {
  return prisma.supportTicket.findFirstOrThrow({
    where: { id, hospitalId },
  });
}

export async function createSupportTicket(
  hospitalId: string,
  data: {
    subject: string;
    description: string;
    category: string;
    priority: string;
  },
  actorId: string,
) {
  const now = new Date();
  const slaHours = (data.priority === 'critical' || data.priority === 'urgent') ? 4 : data.priority === 'high' ? 8 : 24;
  const slaDueAt = new Date(now.getTime() + slaHours * 3600 * 1000);

  const user = await prisma.user.findUnique({
    where: { id: actorId },
    select: { name: true, email: true, mobile: true },
  });

  const ticket = await prisma.$transaction(async (tx) => {
    const ticketNo = await allocateNumber(tx, 'ticket');
    return tx.supportTicket.create({
      data: {
        ticketNo,
        hospitalId,
        subject: data.subject,
        description: data.description,
        category: data.category,
        priority: data.priority,
        status: 'open',
        raisedByName: user?.name,
        raisedByContact: user?.email || user?.mobile,
        slaDueAt,
        createdBy: actorId,
      },
    });
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.support.ticket_created',
    module: 'support',
    entityId: ticket.id,
    newValues: { ticketNo: ticket.ticketNo, subject: ticket.subject },
  });

  return ticket;
}

export async function addTicketMessage(
  hospitalId: string,
  id: string,
  text: string,
  actorId: string,
) {
  const ticket = await prisma.supportTicket.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const user = await prisma.user.findUnique({
    where: { id: actorId },
    select: { name: true },
  });

  const currentMessages = Array.isArray(ticket.messages) ? ticket.messages : [];
  const newMsg = {
    id: randomUUID(),
    author_id: actorId,
    author_name: user?.name || 'Hospital Staff',
    kind: 'reply',
    text,
    created_at: new Date().toISOString(),
  };

  const updated = await prisma.supportTicket.update({
    where: { id },
    data: {
      messages: [...currentMessages, newMsg] as Prisma.InputJsonValue,
      status: ticket.status === 'waiting_on_hospital' ? 'in_progress' : undefined,
    },
  });

  return { message: newMsg, ticket: updated };
}

export async function getAnnouncements() {
  const setting = await prisma.platformSetting.findUnique({
    where: { key: 'announcements' },
  });

  if (setting && setting.value) {
    return setting.value;
  }

  return [
    {
      id: 'ann-1',
      title: 'Platform Maintenance Notice',
      message: 'Scheduled database optimization window every Sunday 02:00-02:30 AM IST.',
      level: 'info',
      publishedAt: new Date().toISOString(),
    },
  ];
}
