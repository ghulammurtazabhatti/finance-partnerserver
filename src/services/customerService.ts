// Customers of the business: who they are, their daily order and what they owe.
import { isValidObjectId, Types } from 'mongoose';

import { Customer, type CustomerDoc, type IRegular, type PaymentType } from '../models/Customer';
import { DeliveryChange } from '../models/DeliveryChange';
import { Product } from '../models/Product';
import { Sale } from '../models/Sale';
import { ApiError } from '../utils/ApiError';
import { addDays } from '../utils/dates';
import { groupBy } from '../utils/groupBy';
import { normalizePhone } from '../utils/phone';
import { businessDate, businessToday, requireBusiness } from './businessService';
import { loadDeliveries } from './deliveries';

export const BAD_PHONE = 'Write a Pakistani mobile number like 0300-1234567';
const OLDEST_DAYS = 730;

type Order = { productId: string; qty: number };
export type CustomerInput = {
  name: string;
  phone: string;
  address?: string;
  startDate?: string;
  paymentType?: PaymentType;
  dueDay?: number;
  regular?: Order[];
  notes?: string;
};

const round = (n: number) => Math.round(n * 1000) / 1000;

async function findCustomer(userId: string, id: string) {
  const customer = isValidObjectId(id) ? await Customer.findOne({ _id: id, userId }) : null;
  if (!customer) throw ApiError.notFound('Customer not found');
  return customer;
}

async function checkProducts(userId: string, orders: Order[]) {
  for (const order of orders) {
    const found = isValidObjectId(order.productId) && (await Product.exists({ _id: order.productId, userId, active: true }));
    if (!found) throw ApiError.notFound('Product not found');
  }
}

function startOf(business: { timezone: string }, date?: string) {
  const day = businessDate(business, date);
  if (day < addDays(businessToday(business), -OLDEST_DAYS)) throw ApiError.badRequest('The start date is too old');
  return day;
}

// The number in the standard form, and free in this business
export async function freePhone(businessId: unknown, text: string, exceptId?: string) {
  const phone = normalizePhone(text);
  if (!phone) throw ApiError.badRequest(BAD_PHONE);
  const other = await Customer.findOne({ businessId: businessId as string, phone });
  if (other && other.id !== exceptId) throw ApiError.conflict(`${other.name} already has this number`);
  return phone;
}

export async function addCustomer(userId: string, input: CustomerInput) {
  const business = await requireBusiness(userId);
  const phone = await freePhone(business._id, input.phone);
  const startDate = startOf(business, input.startDate);
  const paymentType = input.paymentType ?? 'monthly';
  await checkProducts(userId, input.regular ?? []);
  const customer = await Customer.create({
    ...input,
    userId,
    businessId: business._id,
    phone,
    startDate,
    paymentType,
    regular: (input.regular ?? []).map((o) => ({ ...o, from: startDate, credit: paymentType === 'monthly' })),
  });
  return { id: customer.id as string, name: customer.name };
}

// Saves what it can, and says why a row was left out
export async function addCustomers(userId: string, items: CustomerInput[]) {
  await requireBusiness(userId);
  const skipped: { name: string; reason: string }[] = [];
  let created = 0;
  for (const item of items) {
    try {
      await addCustomer(userId, item);
      created += 1;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      skipped.push({ name: item.name, reason: error.message });
    }
  }
  return { created, skipped };
}

const running = (customer: CustomerDoc) => customer.regular.filter((o) => !o.to && !o.paused);

// The current order stops yesterday; the new one counts from today
function replaceOrder(customer: CustomerDoc, orders: Order[], today: string, credit: boolean) {
  const from = customer.startDate > today ? customer.startDate : today;
  const old = customer.regular.filter((o) => o.from < from).map((o) => ({ ...plain(o), to: o.to ?? addDays(from, -1), paused: false }));
  customer.set('regular', [...old, ...orders.map((o) => ({ productId: o.productId, qty: o.qty, from, credit }))]);
}

const plain = (o: IRegular) => ({ productId: o.productId, qty: o.qty, from: o.from, to: o.to, credit: o.credit, paused: o.paused });

export async function updateCustomer(userId: string, id: string, changes: Partial<CustomerInput> & { active?: boolean }) {
  const business = await requireBusiness(userId);
  const customer = await findCustomer(userId, id);
  const today = businessToday(business);
  const { regular, phone, startDate, active, paymentType, ...rest } = changes;
  if (regular) await checkProducts(userId, regular);
  customer.set(rest);
  if (phone !== undefined) customer.phone = await freePhone(business._id, phone, customer.id);

  if (startDate !== undefined) {
    const next = startOf(business, startDate);
    // Orders that began with the customer begin with the new date
    for (const order of customer.regular) if (order.from === customer.startDate) order.from = next;
    customer.startDate = next;
  }

  const payChanged = paymentType !== undefined && paymentType !== customer.paymentType;
  if (paymentType) customer.paymentType = paymentType;
  const credit = customer.paymentType === 'monthly';

  if (active === false && customer.active) {
    for (const order of running(customer)) {
      order.to = addDays(today, -1);
      order.paused = true;
    }
    customer.active = false;
  } else if (active === true && !customer.active) {
    const paused = customer.regular.filter((o) => o.paused).map((o) => ({ productId: String(o.productId), qty: o.qty }));
    for (const order of customer.regular) order.paused = false;
    customer.active = true;
    replaceOrder(customer, regular ?? paused, today, credit);
  }

  if (regular && customer.active) replaceOrder(customer, regular, today, credit);
  else if (payChanged && customer.active) {
    replaceOrder(customer, running(customer).map((o) => ({ productId: String(o.productId), qty: o.qty })), today, credit);
  }
  await customer.save();
  return { id: customer.id as string };
}

export const removeCustomer = (userId: string, id: string) => updateCustomer(userId, id, { active: false });

// A day of one customer: skip it, change a quantity or add something extra
async function changeDay(userId: string, id: string, date: string) {
  const business = await requireBusiness(userId);
  const customer = await findCustomer(userId, id);
  const day = businessDate(business, date);
  if (day < customer.startDate) throw ApiError.badRequest(`${customer.name} was not a customer yet on that day`);
  const change =
    (await DeliveryChange.findOne({ userId, customerId: customer._id, date: day })) ??
    new DeliveryChange({ userId, businessId: business._id, customerId: customer._id, date: day });
  return { customer, change };
}

export async function skipDay(userId: string, id: string, date: string, skipped = true) {
  const { change } = await changeDay(userId, id, date);
  change.skipped = skipped;
  await change.save();
}

export async function addExtraDelivery(userId: string, id: string, date: string, order: Order) {
  await checkProducts(userId, [order]);
  const { customer, change } = await changeDay(userId, id, date);
  change.extra.push({ productId: new Types.ObjectId(order.productId), qty: order.qty, credit: customer.paymentType === 'monthly' });
  await change.save();
}

export async function clearExtra(userId: string, id: string, date: string) {
  const { change } = await changeDay(userId, id, date);
  change.set('extra', []);
  await change.save();
}

export async function setDayQty(userId: string, id: string, date: string, order: Order) {
  await checkProducts(userId, [order]);
  const { change } = await changeDay(userId, id, date);
  const others = change.qty.filter((q) => String(q.productId) !== order.productId).map((q) => ({ productId: q.productId, qty: q.qty }));
  change.set('qty', [...others, order]);
  await change.save();
}

type ListQuery = { search?: string; active?: 'all' | 'active'; sort?: 'name' | 'start' | 'owed' };

// Every customer with this month and what they owe. Bills and payments come later,
// so "owed" is everything bought on credit.
async function summaries(userId: string) {
  const business = await requireBusiness(userId);
  const today = businessToday(business);
  const month = today.slice(0, 7);
  const [data, sales] = await Promise.all([
    loadDeliveries(userId, business._id, today),
    Sale.find({ userId, businessId: business._id, customerId: { $ne: null } }).lean(),
  ]);
  const salesOf = groupBy(sales, (s) => String(s.customerId));

  const list = data.customers.map((c) => {
    const lines = [
      ...(data.byCustomer.get(String(c._id)) ?? []),
      ...(salesOf.get(String(c._id)) ?? []).map((s) => ({
        date: s.date, name: s.name ?? 'Sale', unit: s.unit ?? '', qty: s.qty ?? 0, total: s.total, credit: s.paymentType === 'credit',
      })),
    ];
    const inMonth = lines.filter((l) => l.date.startsWith(month));
    const qty = new Map<string, { name: string; unit: string; qty: number }>();
    for (const line of inMonth) {
      if (!line.qty) continue;
      const row = qty.get(line.name) ?? { name: line.name, unit: line.unit, qty: 0 };
      row.qty = round(row.qty + line.qty);
      qty.set(line.name, row);
    }
    const regular = c.regular
      .filter((o) => !o.to && !o.paused)
      .map((o) => {
        const product = data.products.get(String(o.productId));
        return { productId: String(o.productId), name: product?.name ?? 'Item', unit: product?.unit ?? '', qty: o.qty };
      });
    return {
      id: String(c._id),
      name: c.name,
      phone: c.phone,
      address: c.address ?? '',
      notes: c.notes ?? '',
      startDate: c.startDate,
      paymentType: c.paymentType,
      dueDay: c.dueDay,
      active: c.active,
      regular,
      regularText: regular.map((o) => `${o.qty} ${o.unit} ${o.name}`).join(', '),
      monthQty: [...qty.values()],
      monthAmount: inMonth.reduce((n, l) => n + l.total, 0),
      owed: lines.filter((l) => l.credit).reduce((n, l) => n + l.total, 0),
    };
  });
  return { business, today, month, list, data, salesOf };
}

export async function listCustomers(userId: string, { search = '', active = 'active', sort = 'name' }: ListQuery = {}) {
  const { list } = await summaries(userId);
  const wanted = search.trim().toLowerCase();
  const digits = wanted.replace(/\D/g, '').replace(/^(92|0)/, '');
  const shown = list
    .filter((c) => active === 'all' || c.active)
    .filter((c) => !wanted || c.name.toLowerCase().includes(wanted) || (digits.length >= 3 && c.phone.includes(digits)))
    .sort((a, b) =>
      sort === 'owed' ? b.owed - a.owed : sort === 'start' ? a.startDate.localeCompare(b.startDate) : a.name.localeCompare(b.name),
    );
  return {
    total: list.length,
    active: list.filter((c) => c.active).length,
    totalOwed: list.reduce((n, c) => n + c.owed, 0),
    customers: shown,
  };
}

export async function getCustomer(userId: string, id: string) {
  await findCustomer(userId, id);
  const { list, data, salesOf, today, month } = await summaries(userId);
  const customer = list.find((c) => c.id === id)!;
  const changes = await DeliveryChange.find({ userId, customerId: id, date: { $gte: `${month}-01`, $lte: today } }).lean();
  const skipped = new Set(changes.filter((c) => c.skipped).map((c) => c.date));

  const days = [];
  const first = customer.startDate > `${month}-01` ? customer.startDate : `${month}-01`;
  for (let date = today; date >= first; date = addDays(date, -1)) {
    const lines = [
      ...(data.byCustomer.get(id) ?? []).filter((d) => d.date === date).map((d) => ({ productId: d.productId, name: d.name, unit: d.unit, qty: d.qty, total: d.total, kind: d.kind as string })),
      ...(salesOf.get(id) ?? []).filter((s) => s.date === date).map((s) => ({ productId: String(s.productId ?? ''), name: s.name ?? 'Sale', unit: s.unit ?? '', qty: s.qty ?? 0, total: s.total, kind: 'sale' })),
    ];
    days.push({ date, skipped: skipped.has(date), lines, total: lines.reduce((n, l) => n + l.total, 0) });
  }
  return { customer, days };
}
