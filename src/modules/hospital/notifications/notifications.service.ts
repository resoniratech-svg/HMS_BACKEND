import { Prisma } from '@prisma/client';
import { prisma } from '../../../db/prisma';
import { sendMail } from '../../../utils/mailer';
import { logger } from '../../../utils/logger';

export async function createNotification(
  hospitalId: string,
  userId: string,
  data: {
    type: string;
    title: string;
    body?: string | null;
    link?: string | null;
    data?: Record<string, unknown>;
  },
) {
  const notification = await prisma.notification.create({
    data: {
      hospitalId,
      userId,
      type: data.type,
      title: data.title,
      body: data.body ?? null,
      link: data.link ?? null,
      data: (data.data ?? {}) as Prisma.InputJsonValue,
    },
  });

  // Check user preferences for email dispatch
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, profile: true },
  });

  const profile = (user?.profile as any) || {};
  const prefs = profile.notification_prefs || { email: true };

  if (user?.email && prefs.email) {
    sendMail({
      to: user.email,
      subject: `[HMS Alert] ${data.title}`,
      text: data.body || data.title,
      html: `<h3>${data.title}</h3><p>${data.body || ''}</p>`,
    }).catch((err) => {
      logger.warn({ err, userId }, 'Failed to dispatch notification email');
    });
  }

  return notification;
}

export async function getNotifications(
  hospitalId: string,
  userId: string,
  query: { unreadOnly?: boolean | string; limit?: number | string; offset?: number | string },
) {
  const isUnreadOnly = query.unreadOnly === true || query.unreadOnly === 'true';
  const limit = query.limit !== undefined ? Number(query.limit) : 50;
  const offset = query.offset !== undefined ? Number(query.offset) : 0;
  const where: Prisma.NotificationWhereInput = {
    hospitalId,
    userId,
    ...(isUnreadOnly ? { readAt: null } : {}),
  };

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: isNaN(limit) ? 50 : limit,
      skip: isNaN(offset) ? 0 : offset,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({
      where: { hospitalId, userId, readAt: null },
    }),
  ]);

  return { notifications, total, unreadCount };
}

export async function getUnreadCount(hospitalId: string, userId: string) {
  const count = await prisma.notification.count({
    where: { hospitalId, userId, readAt: null },
  });
  return { unreadCount: count };
}

export async function markAsRead(hospitalId: string, userId: string, id: string) {
  const notification = await prisma.notification.findFirstOrThrow({
    where: { id, hospitalId, userId },
  });

  if (notification.readAt) return notification;

  return prisma.notification.update({
    where: { id },
    data: { readAt: new Date() },
  });
}

export async function markAllAsRead(hospitalId: string, userId: string) {
  return prisma.notification.updateMany({
    where: { hospitalId, userId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function getNotificationPreferences(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { profile: true },
  });

  const profile = (user.profile as any) || {};
  return (
    profile.notification_prefs || {
      channels: {
        inApp: true,
        email: true,
        sms: false,
        whatsapp: false,
      },
      categories: {
        approvals: true,
        statutoryExpiries: true,
        housekeepingTurnaround: true,
        stockReorders: true,
      },
      inApp: true,
      email: true,
      sms: false,
      whatsapp: false,
    }
  );
}

export async function updateNotificationPreferences(
  userId: string,
  prefs: any,
) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { profile: true },
  });

  const profile = (user.profile as any) || {};
  const currentPrefs = profile.notification_prefs || {
    channels: {
      inApp: true,
      email: true,
      sms: false,
      whatsapp: false,
    },
    categories: {
      approvals: true,
      statutoryExpiries: true,
      housekeepingTurnaround: true,
      stockReorders: true,
    },
    inApp: true,
    email: true,
    sms: false,
    whatsapp: false,
  };

  const updatedPrefs = {
    ...currentPrefs,
    ...prefs,
    channels: {
      ...(currentPrefs.channels || {}),
      ...(prefs.channels || {}),
    },
    categories: {
      ...(currentPrefs.categories || {}),
      ...(prefs.categories || {}),
    },
  };
  const updatedProfile = { ...profile, notification_prefs: updatedPrefs };

  await prisma.user.update({
    where: { id: userId },
    data: { profile: updatedProfile as Prisma.InputJsonValue },
  });

  return updatedPrefs;
}
