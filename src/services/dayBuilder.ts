// Pure functions: build a day from the items and that day's changes. No database.
import { daysInMonth, weekdayOf } from '../utils/dates';
import type { ItemType } from '../models/ExpenseItem';
import { isActiveOn, type ItemPeriod } from './itemHistory';

export type DayItemSource = ItemPeriod & {
  _id: unknown;
  type: ItemType;
  name: string;
  amount: number;
  dueDay?: number;
  weekday?: number;
};

export type DayChanges = {
  skipped: unknown[];
  extras: { _id: unknown; name: string; amount: number }[];
  confirmed: boolean;
};

export type Day = {
  date: string;
  items: { itemId: string; name: string; amount: number; kind: ItemType; skipped: boolean }[];
  extras: { id: string; name: string; amount: number }[];
  total: number;
  skippedTotal: number;
  extraTotal: number;
  confirmed: boolean;
  // Money earned on this day. Not part of "total", which is spending.
  incomes: { id: string; sourceName: string; amount: number }[];
  incomeTotal: number;
};

const KIND_ORDER: Record<ItemType, number> = { monthly: 0, weekly: 1, daily: 2 };

function fallsOn(item: DayItemSource, date: string): boolean {
  if (item.type === 'daily') return true;
  if (item.type === 'weekly') return (item.weekday ?? 0) === weekdayOf(date);
  // Monthly: no dueDay means day 1. Day 31 falls on the last day of a shorter month.
  const dueDay = Math.min(item.dueDay ?? 1, daysInMonth(date.slice(0, 7)));
  return dueDay === Number(date.slice(8, 10));
}

const sum = (list: { amount: number }[]) => list.reduce((total, x) => total + x.amount, 0);

export function buildDay(
  date: string,
  sources: DayItemSource[],
  changes: DayChanges | null,
  timeZone: string,
  incomes: Day['incomes'] = [],
): Day {
  const skippedIds = new Set((changes?.skipped ?? []).map(String));
  const items = sources
    .filter((i) => isActiveOn(i, date, timeZone) && fallsOn(i, date))
    .sort((a, b) => KIND_ORDER[a.type] - KIND_ORDER[b.type])
    .map((i) => ({
      itemId: String(i._id),
      name: i.name,
      amount: i.amount,
      kind: i.type,
      skipped: i.type === 'daily' && skippedIds.has(String(i._id)),
    }));
  const extras = (changes?.extras ?? []).map((e) => ({ id: String(e._id), name: e.name, amount: e.amount }));
  const extraTotal = sum(extras);
  return {
    date,
    items,
    extras,
    total: sum(items.filter((i) => !i.skipped)) + extraTotal,
    skippedTotal: sum(items.filter((i) => i.skipped)),
    extraTotal,
    confirmed: changes?.confirmed ?? false,
    incomes,
    incomeTotal: sum(incomes),
  };
}
