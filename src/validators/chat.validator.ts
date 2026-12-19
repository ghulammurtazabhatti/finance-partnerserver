import { z } from 'zod';

import { CHAT_MODES } from '../models/ChatMessage';
import { UNITS } from '../models/Product';
import { isDateKey } from '../utils/dates';

// Which chat the user is in. Old app versions send nothing: home.
export const modeSchema = z.enum(CHAT_MODES).default('home');

export const chatSchema = z.object({
  mode: modeSchema,
  message: z.string().trim().min(1, 'Write a message').max(3000, 'The message is too long (3000 characters at most)'),
});

// Changes made on a photo card. No body means no change.
export const confirmSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80, 'Name is too long').optional(),
    amount: z.number().int('Amount must be whole rupees').min(1, 'Amount must be more than 0').max(100_000_000).optional(),
    date: z.string().refine(isDateKey, 'Use a date like 2026-12-09').optional(),
    // A card with many rows: what was unticked or changed
    rows: z
      .array(
        z.object({
          index: z.number().int().min(0).max(49),
          include: z.boolean(),
          name: z.string().trim().min(1, 'Name is required').max(60, 'Name is too long').optional(),
          unit: z.enum(UNITS).optional(),
          amount: z.number().int('Amount must be whole rupees').min(1, 'Amount must be more than 0').max(100_000_000).optional(),
          qty: z.number().positive('Quantity must be more than 0').max(100_000).optional(),
        }),
      )
      .max(50)
      .optional(),
  })
  .optional();

export const historyQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), mode: modeSchema });
