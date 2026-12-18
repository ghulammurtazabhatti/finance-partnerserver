// The actions of the business chat. setup_business also works in the home chat.
import { z } from 'zod';

import { BUSINESS_TYPES } from '../models/Business';
import { EXPENSE_CATEGORIES } from '../models/BusinessExpense';
import { UNITS } from '../models/Product';
import { date, declare, name, rupees } from './declare';

const unit = { type: 'string', enum: [...UNITS] };
const quantity = {
  type: 'number',
  description: 'How much was sold, in the unit of the product. Half is 0.5, 250 gram of a kg product is 0.25.',
};

export const SETUP_BUSINESS = declare('setup_business', 'The user wants to add their own small business to the app.', {
  name,
  type: { type: 'string', enum: [...BUSINESS_TYPES] },
  openingInvestment: { ...rupees, description: 'Money put into the business at the start' },
});

export const BUSINESS_DECLARATIONS = [
  declare(
    'set_product_rate',
    'Set or change the selling price of a product. A new product is added.',
    { productName: name, unit, price: { ...rupees, description: 'Price of one unit' } },
    ['productName', 'price'],
  ),
  declare(
    'add_sale',
    'The business sold something. Send qty for a product, or total when only the money is said.',
    { productName: name, qty: quantity, total: { ...rupees, description: 'Only when the user gave money, not a quantity' }, date },
    ['date'],
  ),
  declare('add_business_expense', 'Money the business spent. Buying goods to sell is category stock.', {
    name,
    category: { type: 'string', enum: [...EXPENSE_CATEGORIES] },
    amount: rupees,
    date,
  }),
  declare('transfer_to_home', 'The owner took business money home.', { amount: rupees }),
  declare('show_business_today', 'Read the sales of today.'),
];

const text = z.string().trim().min(1).max(60);
const positive = z.number().int().min(1).max(1_000_000_000);

export const businessToolArgs = {
  setup_business: z.object({ name: text, type: z.enum(BUSINESS_TYPES), openingInvestment: z.number().int().min(0).max(1_000_000_000) }),
  set_product_rate: z.object({ productName: text, unit: z.enum(UNITS).optional(), price: positive }),
  add_sale: z.object({
    productName: z.string().trim().max(60).optional(),
    qty: z.number().positive().max(100_000).optional(),
    total: positive.optional(),
    date: z.string().min(1).default('today'),
  }),
  add_business_expense: z.object({ name: text, category: z.enum(EXPENSE_CATEGORIES), amount: positive, date: z.string().min(1) }),
  transfer_to_home: z.object({ amount: positive }),
  show_business_today: z.object({}),
};
