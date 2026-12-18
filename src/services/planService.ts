import { ExpenseItem, type ItemType } from '../models/ExpenseItem';
import { dateKeyIn } from '../utils/dates';
import { getMonth } from './dayService';
import { CURRENT } from './itemService';
import { getUserOrFail } from './userService';

// Plan rules (all money is whole rupees):
//   weekly x 4 and daily x 30 give the amount for one month.
//   expectedSaving = salary - (planTotal - notBoughtThisMonth + extrasThisMonth), can be negative.
export const WEEKS_PER_MONTH = 4;
export const DAYS_PER_MONTH = 30;

export type PlanItem = { type: ItemType; amount: number; active: boolean };

export type PlanSummary = {
  salary: number;
  monthlyTotal: number;
  weeklyTotal: number;
  weeklyForMonth: number;
  dailyTotal: number;
  dailyForMonth: number;
  planTotal: number;
  spentSoFar: number;
  notBoughtThisMonth: number;
  extrasThisMonth: number;
  expectedSaving: number;
};

export type MonthSoFar = { spent: number; notBoughtSaved: number; extraTotal: number };
const NOTHING_YET: MonthSoFar = { spent: 0, notBoughtSaved: 0, extraTotal: 0 };

function totalOf(items: PlanItem[], type: ItemType): number {
  return items.filter((i) => i.active && i.type === type).reduce((sum, i) => sum + i.amount, 0);
}

// Pure function: no database. Easy to test.
export function buildSummary(salary: number, items: PlanItem[], month = NOTHING_YET): PlanSummary {
  const monthlyTotal = totalOf(items, 'monthly');
  const weeklyTotal = totalOf(items, 'weekly');
  const dailyTotal = totalOf(items, 'daily');
  const weeklyForMonth = weeklyTotal * WEEKS_PER_MONTH;
  const dailyForMonth = dailyTotal * DAYS_PER_MONTH;
  const planTotal = monthlyTotal + weeklyForMonth + dailyForMonth;
  return {
    salary,
    monthlyTotal,
    weeklyTotal,
    weeklyForMonth,
    dailyTotal,
    dailyForMonth,
    planTotal,
    spentSoFar: month.spent,
    notBoughtThisMonth: month.notBoughtSaved,
    extrasThisMonth: month.extraTotal,
    expectedSaving: salary - (planTotal - month.notBoughtSaved + month.extraTotal),
  };
}

export async function getPlanSummary(userId: string): Promise<PlanSummary> {
  const user = await getUserOrFail(userId);
  const items = await ExpenseItem.find({ userId, ...CURRENT }).select('type amount active').lean();
  const month = await getMonth(userId, dateKeyIn(user.timezone).slice(0, 7));
  return buildSummary(user.salary, items, month);
}
