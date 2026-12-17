import { ExpenseItem, type ItemType } from '../models/ExpenseItem';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';

// Plan rules (all money is whole rupees):
//   weekly x 4 and daily x 30 give the amount for one month.
//   expectedSaving = salary - planTotal (can be negative).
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
  expectedSaving: number;
};

function totalOf(items: PlanItem[], type: ItemType): number {
  return items.filter((i) => i.active && i.type === type).reduce((sum, i) => sum + i.amount, 0);
}

// Pure function: no database. Easy to test.
export function buildSummary(salary: number, items: PlanItem[]): PlanSummary {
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
    expectedSaving: salary - planTotal,
  };
}

export async function getPlanSummary(userId: string): Promise<PlanSummary> {
  const user = await User.findById(userId).select('salary');
  if (!user) throw ApiError.unauthorized('Account not found');
  const items = await ExpenseItem.find({ userId }).select('type amount active').lean();
  return buildSummary(user.salary, items);
}
