import { z } from 'zod';

export const queryNotificationsSchema = z.object({
  unreadOnly: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
  limit: z.coerce.number().min(1).max(100).default(50),
  offset: z.coerce.number().min(0).default(0),
});

export const updateNotificationPrefsSchema = z
  .object({
    channels: z
      .object({
        inApp: z.boolean().optional(),
        email: z.boolean().optional(),
        sms: z.boolean().optional(),
        whatsapp: z.boolean().optional(),
      })
      .optional(),
    categories: z.record(z.string(), z.boolean()).optional(),
    inApp: z.boolean().optional(),
    email: z.boolean().optional(),
    sms: z.boolean().optional(),
    whatsapp: z.boolean().optional(),
  })
  .transform((data) => {
    const ch = data.channels || {};
    return {
      channels: {
        inApp: ch.inApp ?? data.inApp ?? true,
        email: ch.email ?? data.email ?? true,
        sms: ch.sms ?? data.sms ?? false,
        whatsapp: ch.whatsapp ?? data.whatsapp ?? false,
      },
      categories: data.categories || {},
      inApp: ch.inApp ?? data.inApp ?? true,
      email: ch.email ?? data.email ?? true,
      sms: ch.sms ?? data.sms ?? false,
      whatsapp: ch.whatsapp ?? data.whatsapp ?? false,
    };
  });

