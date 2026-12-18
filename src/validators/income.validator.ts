import { z } from 'zod';

import { dateParamSchema } from './day.validator';

const name = z.string().trim().min(1, 'Name is required').max(60, 'Name is too long');
const rupees = z.number().int('Amount must be whole rupees').max(1_000_000_000, 'Amount is too big');

export const createSourceSchema = z.object({
  name,
  kind: z.enum(['fixed', 'side']),
  amount: rupees.min(0).optional(),
  askNightly: z.boolean().optional(),
});

export const updateSourceSchema = z
  .object({ name: name.optional(), amount: rupees.min(0).optional(), askNightly: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const createEntrySchema = z.object({
  sourceId: z.string().min(1),
  date: dateParamSchema,
  amount: rupees.min(1, 'Amount must be more than 0'),
  note: z.string().trim().max(120, 'Note is too long').optional(),
});

export const noIncomeSchema = z.object({ sourceId: z.string().min(1) });
