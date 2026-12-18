// Builds each day (auto-add items + skips + extras) and month totals. Saves the day's changes.
import { isValidObjectId, Types } from 'mongoose';

import { DayLog } from '../models/DayLog';
import { ExpenseItem } from '../models/ExpenseItem';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn, daysInMonth } from '../utils/dates';
import { buildDay, type Day } from './dayBuilder';
import { askIncomeOn, listEntries } from './incomeService';
import { isActiveOn } from './itemHistory';
import { forgetMonth } from './savingsCache';
import { getTimeZone } from './userService';

export type Month = {
  month: string;
  days: Day[]; // newest first
  spent: number;
  notBoughtSaved: number;
  extraTotal: number;
  incomeTotal: number;
};

// "today" or a date that is not in the future, in the user's time zone
async function resolveDate(userId: string, value: string) {
  const timeZone = await getTimeZone(userId);
  const today = dateKeyIn(timeZone);
  const date = value === 'today' ? today : value;
  if (date > today) throw ApiError.badRequest('This day has not come yet');
  return { date, today, timeZone };
}

type DayWithAsk = Day & { askIncome: { sourceId: string; name: string }[] };

const incomesOn = (entries: Awaited<ReturnType<typeof listEntries>>['entries'], date: string) =>
  entries.filter((e) => e.date === date).map((e) => ({ id: e.id, sourceName: e.sourceName, amount: e.amount }));

async function loadDay(userId: string, date: string, timeZone: string): Promise<DayWithAsk> {
  const [items, log, income, askIncome] = await Promise.all([
    ExpenseItem.find({ userId }).sort({ _id: 1 }).lean(),
    DayLog.findOne({ userId, date }).lean(),
    listEntries(userId, date.slice(0, 7)),
    askIncomeOn(userId, date),
  ]);
  return { ...buildDay(date, items, log, timeZone, incomesOn(income.entries, date)), askIncome };
}

export async function getDay(userId: string, value: string): Promise<DayWithAsk> {
  const { date, timeZone } = await resolveDate(userId, value);
  return loadDay(userId, date, timeZone);
}

export async function getMonth(userId: string, month: string): Promise<Month> {
  const timeZone = await getTimeZone(userId);
  const today = dateKeyIn(timeZone);
  if (month > today.slice(0, 7)) throw ApiError.badRequest('This month has not come yet');
  const lastDay = month === today.slice(0, 7) ? Number(today.slice(8, 10)) : daysInMonth(month);

  const [items, logs, income] = await Promise.all([
    ExpenseItem.find({ userId }).sort({ _id: 1 }).lean(),
    DayLog.find({ userId, date: { $gte: `${month}-01`, $lte: `${month}-31` } }).lean(),
    listEntries(userId, month),
  ]);
  const byDate = new Map(logs.map((log) => [log.date, log]));

  const days: Day[] = [];
  for (let d = lastDay; d >= 1; d--) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    days.push(buildDay(date, items, byDate.get(date) ?? null, timeZone, incomesOn(income.entries, date)));
  }
  return {
    month,
    days,
    spent: days.reduce((sum, d) => sum + d.total, 0),
    notBoughtSaved: days.reduce((sum, d) => sum + d.skippedTotal, 0),
    extraTotal: days.reduce((sum, d) => sum + d.extraTotal, 0),
    incomeTotal: income.total,
  };
}

// A DayLog is created here, only when something changes
async function changeLog(userId: string, date: string, update: object) {
  await DayLog.updateOne({ userId, date }, update, { upsert: true });
  await forgetMonth(userId, date);
}

export async function skipItem(userId: string, value: string, itemId: string) {
  const { date, timeZone } = await resolveDate(userId, value);
  const item = isValidObjectId(itemId) ? await ExpenseItem.findOne({ _id: itemId, userId }).lean() : null;
  if (!item) throw ApiError.notFound('Item not found');
  if (item.type !== 'daily') throw ApiError.badRequest('Only daily items can be marked as not bought');
  if (!isActiveOn(item, date, timeZone)) throw ApiError.badRequest('This item was not on that day');
  await changeLog(userId, date, { $addToSet: { skipped: item._id } });
  return loadDay(userId, date, timeZone);
}

export async function unskipItem(userId: string, value: string, itemId: string) {
  const { date, timeZone } = await resolveDate(userId, value);
  if (!isValidObjectId(itemId)) throw ApiError.notFound('Item not found');
  // No upsert: if nothing was skipped, nothing changes
  await DayLog.updateOne({ userId, date }, { $pull: { skipped: new Types.ObjectId(itemId) } });
  await forgetMonth(userId, date);
  return loadDay(userId, date, timeZone);
}

export async function addExtra(userId: string, value: string, extra: { name: string; amount: number }) {
  const { date, timeZone } = await resolveDate(userId, value);
  await changeLog(userId, date, { $push: { extras: extra } });
  return loadDay(userId, date, timeZone);
}

export async function removeExtra(userId: string, value: string, extraId: string) {
  const { date, timeZone } = await resolveDate(userId, value);
  const result = isValidObjectId(extraId)
    ? await DayLog.updateOne({ userId, date, 'extras._id': extraId }, { $pull: { extras: { _id: extraId } } })
    : null;
  if (!result?.matchedCount) throw ApiError.notFound('Extra not found');
  await forgetMonth(userId, date);
  return loadDay(userId, date, timeZone);
}

export async function confirmDay(userId: string, value: string) {
  const { date, timeZone } = await resolveDate(userId, value);
  await changeLog(userId, date, { $set: { confirmed: true } });
  return loadDay(userId, date, timeZone);
}
