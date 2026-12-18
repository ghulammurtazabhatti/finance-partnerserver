import { z } from 'zod';

export const withdrawSchema = z.object({
  goalId: z.string().min(1).optional(),
  amount: z.number().int('Amount must be whole rupees').min(1, 'Amount must be more than 0').max(1_000_000_000),
  reason: z.string().trim().min(1, 'Write what it is for').max(120, 'The reason is too long'),
});
