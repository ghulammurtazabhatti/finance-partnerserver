// Money going out of the business: expenses, and transfers to Home.
import { isValidObjectId } from 'mongoose';

import { BusinessExpense, type ExpenseCategory } from '../models/BusinessExpense';
import { HomeTransfer } from '../models/HomeTransfer';
import { IncomeEntry } from '../models/IncomeEntry';
import { IncomeSource } from '../models/IncomeSource';
import { ApiError } from '../utils/ApiError';
import { type BusinessDoc, businessDate, businessToday, requireBusiness } from './businessService';
import { madeToday } from './salesService';
import { forgetMonth } from './savingsCache';

type ExpenseInput = { date?: string; name: string; category: ExpenseCategory; amount: number };

type ExpenseLike = { _id: unknown; date: string; name: string; category: string; amount: number };
const toPublicExpense = (e: ExpenseLike) => ({
  id: String(e._id),
  date: e.date,
  name: e.name,
  category: e.category,
  amount: e.amount,
});

export async function addExpense(userId: string, input: ExpenseInput) {
  const business = await requireBusiness(userId);
  const date = businessDate(business, input.date);
  return toPublicExpense(await BusinessExpense.create({ ...input, date, userId, businessId: business._id }));
}

export async function listExpenses(userId: string, month?: string) {
  const business = await requireBusiness(userId);
  const of = month ?? businessToday(business).slice(0, 7);
  const expenses = await BusinessExpense.find({ userId, date: { $gte: `${of}-01`, $lte: `${of}-31` } })
    .sort({ date: -1, _id: -1 })
    .lean();
  return { month: of, expenses: expenses.map(toPublicExpense), total: expenses.reduce((n, e) => n + e.amount, 0) };
}

async function findExpense(userId: string, id: string) {
  const expense = isValidObjectId(id) ? await BusinessExpense.findOne({ _id: id, userId }) : null;
  if (!expense) throw ApiError.notFound('Expense not found');
  return expense;
}

export async function updateExpense(userId: string, id: string, changes: Partial<ExpenseInput>) {
  const business = await requireBusiness(userId);
  const expense = await findExpense(userId, id);
  expense.set({ ...changes, ...(changes.date ? { date: businessDate(business, changes.date) } : {}) });
  await expense.save();
  return toPublicExpense(expense);
}

export async function removeExpense(userId: string, id: string) {
  await (await findExpense(userId, id)).deleteOne();
}

// The Home income source of this business. Created (or linked by name) at the first transfer.
async function homeSource(userId: string, business: BusinessDoc) {
  const linked = await IncomeSource.findOne({ userId, businessId: business._id });
  if (linked) return linked;
  const sameName = (await IncomeSource.find({ userId, kind: 'side', activeTo: null })).find(
    (s) => s.name.toLowerCase() === business.name.toLowerCase(),
  );
  if (sameName) {
    sameName.set({ businessId: business._id, askNightly: false });
    return sameName.save();
  }
  return IncomeSource.create({
    userId,
    name: business.name,
    kind: 'side',
    businessId: business._id,
    activeFrom: businessToday(business),
  });
}

type TransferInput = { date?: string; amount: number; note?: string };

type TransferLike = { _id: unknown; date: string; amount: number; note?: string | null; createdAt: Date };
const toPublicTransfer = (business: { timezone: string }, t: TransferLike) => ({
  id: String(t._id),
  date: t.date,
  amount: t.amount,
  note: t.note ?? '',
  canDelete: madeToday(business, t.createdAt),
});

export async function transferToHome(userId: string, input: TransferInput) {
  const business = await requireBusiness(userId);
  const date = businessDate(business, input.date);
  const source = await homeSource(userId, business);
  const entry = await IncomeEntry.create({ userId, sourceId: source._id, date, amount: input.amount, note: input.note });
  const transfer = await HomeTransfer.create({
    userId,
    businessId: business._id,
    date,
    amount: input.amount,
    note: input.note,
    incomeEntryId: entry._id,
  });
  await forgetMonth(userId, date);
  return toPublicTransfer(business, transfer);
}

export async function listTransfers(userId: string) {
  const business = await requireBusiness(userId);
  const transfers = await HomeTransfer.find({ userId, businessId: business._id }).sort({ date: -1, _id: -1 }).limit(100).lean();
  return { transfers: transfers.map((t) => toPublicTransfer(business, t)) };
}

// A mistake: removes the transfer and its Home income together
export async function removeTransfer(userId: string, id: string) {
  const business = await requireBusiness(userId);
  const transfer = isValidObjectId(id) ? await HomeTransfer.findOne({ _id: id, userId }) : null;
  if (!transfer) throw ApiError.notFound('Transfer not found');
  if (!madeToday(business, transfer.createdAt)) throw ApiError.badRequest('Only transfers made today can be deleted');
  await IncomeEntry.deleteOne({ _id: transfer.incomeEntryId, userId });
  await transfer.deleteOne();
  await forgetMonth(userId, transfer.date);
}
