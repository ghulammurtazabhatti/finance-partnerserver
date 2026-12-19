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

const list = (properties: object, required: string[]) => ({
  type: 'array',
  items: { type: 'object', properties, required, additionalProperties: false },
});

const customer = {
  name,
  phone: { type: 'string', description: 'Exactly as written in the message, for example [PHONE_1]' },
  startDate: date,
  dueDay: { type: 'integer', description: 'Day of the month the customer pays, 1 to 28' },
  paymentType: { type: 'string', enum: ['monthly', 'cash'], description: 'cash only when the customer pays each time' },
  regular: {
    ...list({ productName: name, qty: { type: 'number', description: 'Every day' } }, ['qty']),
    description: 'What the customer takes every day ("roz")',
  },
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
  declare('add_products', 'A list of products with their prices. Use it for two or more products. Send ALL of them.', {
    items: list({ name, unit, price: { ...rupees, description: 'Leave out if the user gave none' } }, ['name']),
  }),
  declare('add_sales', 'Two or more sales in one message. Send ALL of them.', {
    items: list({ productName: name, qty: quantity, total: rupees, date }, ['date']),
  }),
  declare('add_business_expenses', 'Two or more business expenses in one message. Send ALL of them.', {
    items: list({ name, category: { type: 'string', enum: [...EXPENSE_CATEGORIES] }, amount: rupees, date }, ['name', 'category', 'amount', 'date']),
  }),
  declare('add_customer', 'One new customer.', customer, ['name', 'phone']),
  declare('add_customers', 'Two or more new customers in one message. Send ALL of them.', {
    items: list(customer, ['name', 'phone']),
  }),
  declare(
    'customer_skip_day',
    'A customer did not take their daily order on a day.',
    { customerName: name, productName: name, date },
    ['customerName', 'date'],
  ),
  declare(
    'customer_extra',
    'A customer took something extra on a day.',
    { customerName: name, productName: name, qty: quantity, date },
    ['customerName', 'qty', 'date'],
  ),
  declare('show_customers', 'Read how many customers there are and who owes what.'),
  declare('show_customer', 'Read one customer: since when, daily order, this month and what they owe.', { customerName: name }),
  declare('transfer_to_home', 'The owner took business money home.', { amount: rupees }),
  declare('show_business_today', 'Read the sales of today.'),
];

const text = z.string().trim().min(1).max(60);
const positive = z.number().int().min(1).max(1_000_000_000);

const newCustomer = z.object({
  name: text,
  phone: z.string().trim().min(1).max(30),
  startDate: z.string().min(1).default('today'),
  dueDay: z.number().int().min(1).max(28).optional().catch(undefined),
  paymentType: z.enum(['monthly', 'cash']).optional().catch(undefined),
  regular: z.array(z.object({ productName: z.string().max(60).optional(), qty: z.number().positive().max(100_000) })).max(10).optional(),
});

export const businessToolArgs = {
  add_customer: newCustomer,
  // Each item is checked like a single one
  add_customers: z.object({ items: z.array(z.record(z.string(), z.unknown())).min(1) }),
  customer_skip_day: z.object({ customerName: text, productName: z.string().max(60).optional(), date: z.string().min(1).default('today') }),
  customer_extra: z.object({
    customerName: text,
    productName: z.string().max(60).optional(),
    qty: z.number().positive().max(100_000),
    date: z.string().min(1).default('today'),
  }),
  show_customers: z.object({}),
  show_customer: z.object({ customerName: text }),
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
  add_products: z.object({
    items: z.array(z.object({ name: text, unit: z.enum(UNITS).optional(), price: positive.optional() })).min(1),
  }),
  // Each item is checked like a single one
  add_sales: z.object({ items: z.array(z.record(z.string(), z.unknown())).min(1) }),
  add_business_expenses: z.object({ items: z.array(z.record(z.string(), z.unknown())).min(1) }),
  show_business_today: z.object({}),
};
