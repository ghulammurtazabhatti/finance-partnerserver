import { z } from 'zod';

import { BUSINESS_TYPES } from '../models/Business';
import { EXPENSE_CATEGORIES } from '../models/BusinessExpense';
import { UNITS } from '../models/Product';
import { dateParamSchema } from './day.validator';

const name = z.string().trim().min(1, 'Name is required').max(60, 'Name is too long');
const note = z.string().trim().max(120, 'Note is too long').optional();
const rupees = z.number().int('Amount must be whole rupees').max(1_000_000_000, 'Amount is too big');
const amount = rupees.min(1, 'Amount must be more than 0');
const hasChange = (v: object) => Object.keys(v).length > 0;

export const setupSchema = z.object({ name, type: z.enum(BUSINESS_TYPES), openingInvestment: rupees.min(0) });
export const updateBusinessSchema = setupSchema.partial().refine(hasChange, 'Nothing to change');

export const productSchema = z.object({ name, unit: z.enum(UNITS), price: amount.optional() });
export const updateProductSchema = productSchema.pick({ name: true, unit: true }).partial().refine(hasChange, 'Nothing to change');
export const listTextSchema = z.object({ text: z.string().trim().min(1, 'Write the list').max(3000, 'The list is too long') });
export const rateSchema = z.object({ price: amount, from: dateParamSchema.optional() });

export const saleSchema = z.object({
  date: dateParamSchema.optional(),
  productId: z.string().min(1).optional(),
  qty: z.number().positive('Quantity must be more than 0').max(100_000, 'Quantity is too big').optional(),
  total: amount.optional(),
  note,
});

export const expenseSchema = z.object({
  date: dateParamSchema.optional(),
  name,
  category: z.enum(EXPENSE_CATEGORIES),
  amount,
});
export const updateExpenseSchema = expenseSchema.partial().refine(hasChange, 'Nothing to change');

export const transferSchema = z.object({ date: dateParamSchema.optional(), amount, note });
