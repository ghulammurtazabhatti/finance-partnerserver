import { z } from 'zod';

export const chatSchema = z.object({
  message: z.string().trim().min(1, 'Write a message').max(500, 'The message is too long (500 characters at most)'),
});

export const historyQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });
