import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    userType: z.enum(['salaried', 'business']),
    salary: z.number().int('Salary must be whole rupees').min(0).max(1_000_000_000),
    onboardingDone: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field');

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const deleteAccountSchema = z.object({ password: z.string().min(1, 'Write your password').max(200) });
