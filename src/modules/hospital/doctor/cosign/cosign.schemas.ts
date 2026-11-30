import { z } from 'zod';

export const CosignActionSchema = z
  .object({
    action: z.enum(['cosign', 'return']),
    comment: z.string().optional().nullable(),
  })
  .refine(
    (data) => {
      if (data.action === 'return' && (!data.comment || data.comment.trim() === '')) {
        return false;
      }
      return true;
    },
    {
      message: 'Comment is required when returning a note for corrections',
      path: ['comment'],
    },
  );

export type CosignActionInput = z.input<typeof CosignActionSchema>;
