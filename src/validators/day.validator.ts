import { z } from 'zod';

import { isDateKey } from '../utils/dates';

export const dateParamSchema = z
  .string()
  .refine((v) => v === 'today' || isDateKey(v), 'Date must be YYYY-MM-DD');

export const monthParamSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM');

export const skipSchema = z.object({ itemId: z.string().min(1) });

export const extraSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Name is too long'),
  amount: z.number().int('Amount must be whole rupees').min(1, 'Amount must be more than 0').max(100_000_000),
});
