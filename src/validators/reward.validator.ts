import { z } from 'zod';

const rupees = z.number().int('Amount must be whole rupees').max(1_000_000_000, 'Amount is too big');

export const rewardSettingsSchema = z
  .object({
    monthlySavingGoal: rupees.min(1, 'Saving goal must be more than 0').optional(),
    reward: z
      .object({ name: z.string().trim().min(1, 'Name is required').max(80, 'Name is too long'), budget: rupees.min(0) })
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
