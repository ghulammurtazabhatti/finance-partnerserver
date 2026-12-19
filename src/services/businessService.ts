// The user's small business: setup and dashboard. Its money is separate from home money:
// only a transfer (businessMoneyService) moves money to Home.
import { Business, type BusinessType } from '../models/Business';
import { BusinessExpense } from '../models/BusinessExpense';
import { HomeTransfer } from '../models/HomeTransfer';
import { IncomeSource } from '../models/IncomeSource';
import { Sale } from '../models/Sale';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn } from '../utils/dates';
import { loadDeliveries } from './deliveries';
import { BUSINESS } from './incomeSetup';
import { toPublicSale } from './salesService';
import { getTimeZone } from './userService';

export type BusinessDoc = NonNullable<Awaited<ReturnType<typeof findBusiness>>>;

export const findBusiness = (userId: string) => Business.findOne({ userId });

export async function requireBusiness(userId: string) {
  const business = await findBusiness(userId);
  if (!business) throw ApiError.notFound('Set up your business first');
  return business;
}

export const businessToday = (business: { timezone: string }) => dateKeyIn(business.timezone);

// "today" or empty means today. The future is never allowed.
export function businessDate(business: { timezone: string }, date?: string): string {
  const now = businessToday(business);
  const day = !date || date === 'today' ? now : date;
  if (day > now) throw ApiError.badRequest('This day has not come yet');
  return day;
}

export function toPublicBusiness(b: BusinessDoc) {
  return { id: b.id as string, name: b.name, type: b.type, openingInvestment: b.openingInvestment, startDate: b.startDate };
}

export async function getBusiness(userId: string) {
  const business = await findBusiness(userId);
  return { business: business ? toPublicBusiness(business) : null };
}

type SetupInput = { name: string; type: BusinessType; openingInvestment: number };

export async function setupBusiness(userId: string, input: SetupInput) {
  if (await findBusiness(userId)) throw ApiError.conflict('You already have a business');
  const timezone = await getTimeZone(userId);
  const business = await Business.create({ ...input, userId, timezone, startDate: dateKeyIn(timezone) });
  // The old "My business" income source becomes this business. Its history stays.
  await IncomeSource.updateOne(
    { userId, kind: 'side', name: BUSINESS, activeTo: null, businessId: null },
    { businessId: business._id, name: business.name, askNightly: false },
  );
  return { business: toPublicBusiness(business) };
}

export async function updateBusiness(userId: string, changes: Partial<SetupInput>) {
  const business = await requireBusiness(userId);
  business.set(changes);
  await business.save();
  if (changes.name) await IncomeSource.updateOne({ userId, businessId: business._id }, { name: business.name });
  return { business: toPublicBusiness(business) };
}

const inMonth = (month: string) => ({ $gte: `${month}-01`, $lte: `${month}-31` });
const sumOf = (list: { total?: number; amount?: number }[]) => list.reduce((n, x) => n + (x.total ?? x.amount ?? 0), 0);

async function allTime(model: typeof Sale | typeof BusinessExpense | typeof HomeTransfer, match: object, field: string) {
  const [row] = await (model as typeof Sale).aggregate<{ sum: number }>([
    { $match: match },
    { $group: { _id: null, sum: { $sum: field } } },
  ]);
  return row?.sum ?? 0;
}

export async function dashboard(userId: string, date?: string) {
  const business = await requireBusiness(userId);
  const day = businessDate(business, date);
  const month = day.slice(0, 7);
  const mine = { userId: business.userId, businessId: business._id };

  const [monthSales, monthExpenses, last, sold, spent, moved, lent, delivered] = await Promise.all([
    Sale.find({ ...mine, date: inMonth(month) }).sort({ createdAt: 1 }).lean(),
    BusinessExpense.find({ ...mine, date: inMonth(month) }).lean(),
    Sale.find(mine).sort({ date: -1, createdAt: -1 }).limit(10).lean(),
    allTime(Sale, { ...mine, paymentType: 'cash' }, '$total'),
    allTime(BusinessExpense, mine, '$amount'),
    allTime(HomeTransfer, mine, '$amount'),
    allTime(Sale, { ...mine, paymentType: 'credit' }, '$total'),
    loadDeliveries(userId, business._id, businessToday(business)),
  ]);

  const uptoDay = delivered.all.filter((d) => d.date <= day);
  const monthDelivered = uptoDay.filter((d) => d.date.startsWith(month));
  const todayDelivered = monthDelivered.filter((d) => d.date === day);
  // Cash customers pay at once; monthly customers owe it
  const cashDelivered = sumOf(delivered.all.filter((d) => !d.credit));
  const owed = lent + sumOf(delivered.all.filter((d) => d.credit));

  const todays = monthSales.filter((s) => s.date === day);
  const byProduct = new Map<string, { productId: string | null; name: string; unit: string | null; qty: number; total: number }>();
  for (const sale of [...monthSales, ...monthDelivered]) {
    const key = String(sale.productId ?? '');
    const row = byProduct.get(key) ?? { productId: key || null, name: 'Other sales', unit: null, qty: 0, total: 0 };
    if (sale.productId) {
      row.name = sale.name ?? row.name;
      row.unit = sale.unit ?? row.unit;
    }
    row.qty = Math.round((row.qty + (sale.qty ?? 0)) * 1000) / 1000;
    row.total += sale.total;
    byProduct.set(key, row);
  }

  return {
    business: toPublicBusiness(business),
    date: day,
    todaySales: sumOf(todays) + sumOf(todayDelivered),
    todayCount: todays.length + new Set(todayDelivered.map((d) => d.customerId)).size,
    monthSales: sumOf(monthSales) + sumOf(monthDelivered),
    monthExpenses: sumOf(monthExpenses),
    monthProfit: sumOf(monthSales) + sumOf(monthDelivered) - sumOf(monthExpenses),
    cashInHand: business.openingInvestment + sold + cashDelivered - spent - moved,
    customers: delivered.customers.length,
    activeCustomers: delivered.customers.filter((c) => c.active).length,
    creditOwed: owed,
    lastSales: last.map((s) => toPublicSale(business, s)),
    salesByProduct: [...byProduct.values()].sort((a, b) => b.total - a.total),
  };
}
