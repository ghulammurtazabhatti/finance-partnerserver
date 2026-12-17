import { z } from 'zod';

const type = z.enum(['monthly', 'weekly', 'daily']);
const name = z.string().trim().min(1, 'Name is required').max(80, 'Name is too long');
const amount = z.number().int('Amount must be whole rupees').min(0).max(100_000_000);
const dueDay = z.number().int().min(1).max(31);
const weekday = z.number().int().min(0).max(6);

const itemFields = {
  name,
  amount,
  dueDay: dueDay.optional(),
  weekday: weekday.optional(),
  isCustom: z.boolean().optional(),
};

type TypeFields = { dueDay?: number; weekday?: number };

// dueDay is only for monthly items. weekday is only for weekly items.
export function fieldsMatchType(itemType: string, f: TypeFields): boolean {
  if (f.dueDay !== undefined && itemType !== 'monthly') return false;
  if (f.weekday !== undefined && itemType !== 'weekly') return false;
  return true;
}
const TYPE_MESSAGE = 'dueDay is only for monthly items, weekday only for weekly items';

export const createItemSchema = z
  .object({ type, ...itemFields })
  .refine((v) => fieldsMatchType(v.type, v), TYPE_MESSAGE);

export const bulkItemsSchema = z
  .object({ type, items: z.array(z.object(itemFields)).max(200, 'Too many items') })
  .refine((v) => v.items.every((i) => fieldsMatchType(v.type, i)), TYPE_MESSAGE);

export const updateItemSchema = z
  .object({ name, amount, active: z.boolean(), dueDay, weekday })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field');

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type BulkItemsInput = z.infer<typeof bulkItemsSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
