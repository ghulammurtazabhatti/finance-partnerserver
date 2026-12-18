import { z } from 'zod';

const name = z.string().trim().min(1, 'Name is required').max(80, 'Name is too long');
const rupees = z.number().int('Amount must be whole rupees').max(1_000_000_000, 'Amount is too big');

export const createGoalSchema = z.object({
  name,
  target: rupees.min(1, 'Target must be more than 0'),
  startSaved: rupees.min(0).optional(),
});

export const updateGoalSchema = z
  .object({
    name: name.optional(),
    target: rupees.min(1).optional(),
    startSaved: rupees.min(0).optional(),
    order: z.number().int().min(0).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
