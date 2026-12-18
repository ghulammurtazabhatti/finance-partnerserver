import { z } from 'zod';

import { isDateKey } from '../utils/dates';

export const chatSchema = z.object({
  message: z.string().trim().min(1, 'Write a message').max(500, 'The message is too long (500 characters at most)'),
});

// Changes made on a photo card. No body means no change.
export const confirmSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80, 'Name is too long').optional(),
    amount: z.number().int('Amount must be whole rupees').min(1, 'Amount must be more than 0').max(100_000_000).optional(),
    date: z.string().refine(isDateKey, 'Use a date like 2026-12-09').optional(),
  })
  .optional();

export const historyQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });
