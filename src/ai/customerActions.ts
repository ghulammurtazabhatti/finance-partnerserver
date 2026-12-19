// Chat changes about customers. Phone numbers were put back before they reach this file.
import { z } from 'zod';

import type { PaymentType } from '../models/Customer';
import { addCustomer, addExtraDelivery, getCustomer, listCustomers, setDayQty, skipDay } from '../services/customerService';
import { businessToday, requireBusiness } from '../services/businessService';
import { listProducts } from '../services/salesService';
import { rs } from '../utils/money';
import { normalizePhone } from '../utils/phone';
import type { Proposal } from './actions';
import type { BatchItem } from './batch';
import { findByName } from './businessActions';
import { resolveDay } from './dates';
import { matchByName } from './match';
import { type ArgsOf, toolArgs } from './tools';

type Order = { productId: string; qty: number; name: string; unit: string };

export type CustomerActionData =
  | { type: 'add_customer'; name: string; phone: string; startDate: string; dueDay: number; paymentType: PaymentType; regular: Order[] }
  | { type: 'customer_skip'; customerId: string; name: string; date: string; productId?: string }
  | { type: 'customer_extra'; customerId: string; name: string; date: string; productId: string; qty: number };

const BAD_DATE = 'I can only use today or a past day. Which day do you mean?';
const onDay = (date: string, today: string) => (date === today ? 'today' : `on ${date}`);
const orderText = (o: Order) => `${o.qty} ${o.unit} ${o.name}`;

const CASH_WORD = /\b(cash|naqad|naqd|nakad|nagad)\b|نقد|کیش/i;

// A monthly customer is the normal case. The AI may say "cash" only when the user did.
export function withoutUnsaidCash(args: unknown, message: string): unknown {
  if (CASH_WORD.test(message)) return args;
  const clean = (c: unknown) =>
    (c as { paymentType?: string } | null)?.paymentType === 'cash' ? { ...(c as object), paymentType: undefined } : c;
  const items = (args as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) ? { items: items.map(clean) } : clean(args);
}

export async function proposeCustomers(userId: string, wanted: unknown[]) {
  const business = await requireBusiness(userId);
  const today = businessToday(business);
  const [{ customers }, { products }] = await Promise.all([listCustomers(userId, { active: 'all' }), listProducts(userId)]);
  const items: BatchItem[] = [];
  const summaries: string[] = [];
  const asks: string[] = [];
  const phones = new Set<string>();

  for (const raw of wanted) {
    const parsed = toolArgs.add_customer.safeParse(raw);
    if (!parsed.success) {
      asks.push('I did not get the name and phone number. Please send them again.');
      continue;
    }
    const args = parsed.data;
    const phone = normalizePhone(args.phone);
    if (!phone) {
      asks.push(`The phone number of ${args.name} is not right. Write it like 0300-1234567.`);
      continue;
    }
    const startDate = resolveDay(args.startDate, today);
    if (!startDate) {
      asks.push(BAD_DATE);
      continue;
    }
    const regular: Order[] = [];
    let unknown = '';
    for (const order of args.regular ?? []) {
      const found = findByName(order.productName?.trim() ?? '', products);
      if (found && !('ask' in found)) regular.push({ productId: found.id, qty: order.qty, name: found.name, unit: found.unit });
      else unknown = found?.ask ?? `I could not find "${order.productName}" in your products. Add its rate first.`;
    }
    if (unknown) {
      asks.push(unknown);
      continue;
    }

    const paymentType = args.paymentType ?? 'monthly';
    const dueDay = args.dueDay ?? 5;
    const daily = regular.map(orderText).join(', ');
    const details = [daily && `${daily} daily`, paymentType === 'cash' ? 'pays cash' : `pays on day ${dueDay}`, startDate !== today && `since ${startDate}`]
      .filter(Boolean)
      .join(', ');
    const old = customers.find((c) => c.phone === phone);
    const warning = old ? `${old.name} already has this number` : phones.has(phone) ? 'This number is twice in this list' : undefined;
    phones.add(phone);
    items.push({
      data: { type: 'add_customer', name: args.name, phone, startDate, dueDay, paymentType, regular },
      row: { text: `${args.name}: ${phone}, ${details}`, name: args.name, checked: !warning, warning, edit: ['name'] },
    });
    summaries.push(`New customer ${args.name}, ${phone}, ${details}. Add?`);
  }
  return { items, summaries, ask: asks[0] ?? '' };
}

async function findCustomer(userId: string, query: string) {
  const { customers } = await listCustomers(userId);
  const match = matchByName(query, customers);
  if ('found' in match) return match.found;
  if ('many' in match) return { ask: `Which one do you mean: ${match.many.map((c) => c.name).join(' or ')}?` };
  return { ask: `I could not find a customer called "${query}".` };
}

export async function proposeSkip(userId: string, args: ArgsOf<'customer_skip_day'>): Promise<Proposal> {
  const today = businessToday(await requireBusiness(userId));
  const date = resolveDay(args.date, today);
  if (!date) return { ask: BAD_DATE };
  const customer = await findCustomer(userId, args.customerName);
  if ('ask' in customer) return customer;
  if (!customer.regular.length) return { ask: `${customer.name} has no daily order.` };
  // With one daily item the whole day is skipped
  const match = args.productName && customer.regular.length > 1 ? matchByName(args.productName, customer.regular) : null;
  const one = match && 'found' in match ? match.found : null;
  const what = one ? one.name : customer.regularText;
  return {
    data: { type: 'customer_skip', customerId: customer.id, name: customer.name, date, productId: one?.productId },
    summary: `${customer.name} did not take ${what} ${onDay(date, today)}. Save this?`,
  };
}

export async function proposeExtra(userId: string, args: ArgsOf<'customer_extra'>): Promise<Proposal> {
  const today = businessToday(await requireBusiness(userId));
  const date = resolveDay(args.date, today);
  if (!date) return { ask: BAD_DATE };
  const customer = await findCustomer(userId, args.customerName);
  if ('ask' in customer) return customer;
  const { products } = await listProducts(userId);
  const said = args.productName?.trim() ?? '';
  // No product named: the one they get daily
  const daily = !said && customer.regular.length === 1 ? products.find((p) => p.id === customer.regular[0].productId) : undefined;
  const found = daily ?? findByName(said, products);
  if (!found) return { ask: `I could not find "${said}" in your products.` };
  if ('ask' in found) return found;
  return {
    data: { type: 'customer_extra', customerId: customer.id, name: customer.name, date, productId: found.id, qty: args.qty },
    summary: `${args.qty} ${found.unit} ${found.name} extra for ${customer.name} ${onDay(date, today)}. Save this?`,
  };
}

export async function executeCustomer(userId: string, data: CustomerActionData): Promise<string> {
  switch (data.type) {
    case 'add_customer': {
      const { type, ...input } = data;
      await addCustomer(userId, input);
      return `${data.name} is added to your customers.`;
    }
    case 'customer_skip':
      if (data.productId) await setDayQty(userId, data.customerId, data.date, { productId: data.productId, qty: 0 });
      else await skipDay(userId, data.customerId, data.date);
      return `Saved for ${data.name}.`;
    case 'customer_extra':
      await addExtraDelivery(userId, data.customerId, data.date, { productId: data.productId, qty: data.qty });
      return `Saved for ${data.name}.`;
  }
}

// What the AI may read about customers. Never phone numbers or addresses.
export async function showCustomers(userId: string) {
  const list = await listCustomers(userId);
  return {
    customers: list.total,
    active: list.active,
    totalOwed: rs(list.totalOwed),
    list: list.customers.slice(0, 50).map((c) => ({ name: c.name, daily: c.regularText, owed: rs(c.owed) })),
  };
}

export async function showCustomer(userId: string, raw: unknown) {
  const args = z.object({ customerName: z.string().min(1) }).safeParse(raw);
  if (!args.success) return { error: 'Which customer?' };
  const found = await findCustomer(userId, args.data.customerName);
  if ('ask' in found) return { error: found.ask };
  const { customer } = await getCustomer(userId, found.id);
  return {
    name: customer.name,
    since: customer.startDate,
    active: customer.active,
    daily: customer.regularText || 'no daily order',
    paymentDay: customer.paymentType === 'cash' ? 'pays cash' : customer.dueDay,
    thisMonth: rs(customer.monthAmount),
    thisMonthQuantity: customer.monthQty.map((q) => `${q.qty} ${q.unit} ${q.name}`),
    owed: rs(customer.owed),
  };
}
