import { z } from 'zod';

const rupees = z.number().int('Amount must be whole rupees').max(1_000_000_000, 'Amount is too big');

export const closeMonthSchema = z.object({
  amount: rupees.min(1, 'Amount must be more than 0'),
  splits: z.array(z.object({ goalId: z.string().min(1), amount: rupees.min(0) })).min(1).max(100),
});
