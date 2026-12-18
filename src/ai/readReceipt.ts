// Reads a photo of a bill with Gemini. The photo stays in memory and is never stored or logged.
import { z } from 'zod';

import { isDateKey } from '../utils/dates';
import { logger } from '../utils/logger';
import { generateFromImage } from './geminiClient';
import { receiptInstructions } from './instructions';

const KINDS = ['receipt', 'utility_bill', 'other', 'unreadable'] as const;
const BILL_TYPES = ['electricity', 'gas', 'water', 'internet', 'phone'] as const;
const CONFIDENCE = ['high', 'medium', 'low'] as const;
export const MAX_ITEMS = 15;

const nullable = (type: string, extra: object = {}) => ({ type: [type, 'null'], ...extra });

export const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: KINDS },
    merchant: nullable('string'),
    date: nullable('string'),
    total: nullable('integer'),
    currency: nullable('string'),
    items: {
      type: 'array',
      items: { type: 'object', properties: { name: { type: 'string' }, amount: { type: 'integer' } }, required: ['name', 'amount'] },
    },
    billType: nullable('string', { enum: [...BILL_TYPES, null] }),
    dueDate: nullable('string'),
    confidence: { type: 'string', enum: CONFIDENCE },
  },
  required: ['kind', 'merchant', 'date', 'total', 'currency', 'items', 'billType', 'dueDate', 'confidence'],
};

// Printed words become plain, short text
const clean = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 60);
const words = z.string().nullish().transform((v) => (v ? clean(v) || null : null));
const day = z.string().nullish().transform((v) => (v && isDateKey(v) ? v : null));
const money = z.number().min(0).max(100_000_000).transform(Math.round);

export const receiptSchema = z.object({
  kind: z.enum(KINDS),
  merchant: words,
  date: day,
  total: money.nullish().transform((v) => v ?? null),
  currency: words,
  items: z
    .array(z.object({ name: z.string().transform(clean), amount: money }))
    .catch([])
    .transform((list) => list.slice(0, MAX_ITEMS)),
  billType: z.enum(BILL_TYPES).nullable().catch(null),
  dueDate: day,
  confidence: z.enum(CONFIDENCE).catch('low'),
});

export type Receipt = z.infer<typeof receiptSchema>;

// null = the answer was not usable. A Gemini error (no key, no quota, time out) is thrown.
export async function readReceipt(image: Buffer, mimeType: string): Promise<Receipt | null> {
  const result = await generateFromImage(receiptInstructions(), image, mimeType, RECEIPT_SCHEMA);
  // Numbers only: never the photo or what is written on it
  logger.info({ promptTokens: result.promptTokens, outputTokens: result.outputTokens }, 'ai photo usage');
  try {
    return receiptSchema.parse(JSON.parse(result.text));
  } catch {
    return null;
  }
}
