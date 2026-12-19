import { ExpenseItem, type ItemType } from '../models/ExpenseItem';
import { dateKeyIn } from '../utils/dates';
import { getMonth } from './dayService';
import { type Bill, billsDue, type BudgetStatus, budgetProgress } from './homeNumbers';
import { fixedIncome, sideIncomeAvg3, sideIncomeThisMonth } from './incomeService';
import { CURRENT } from './itemService';
import { getUserOrFail } from './userService';

// Plan rules (all money is whole rupees):
//   weekly x 4 and daily x 30 give the amount for one month.
//   expectedSaving = fixedIncome + sideIncomeThisMonth
//                    - (planTotal - notBoughtThisMonth + extrasThisMonth), can be negative.
//   sideIncomeAvg3 is only information: side income is never guessed.
export const WEEKS_PER_MONTH = 4;
export const DAYS_PER_MONTH = 30;

export type PlanItem = { type: ItemType; amount: number; active: boolean };

export type PlanSummary = {
  fixedIncome: number;
  sideIncomeThisMonth: number;
  incomeThisMonth: number; // fixed + side so far
  sideIncomeAvg3: number;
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

// What GET /api/plan/summary also tells the Home screen
export type HomeSummary = PlanSummary & {
  spentPercent: number; // of the plan total, may pass 100
  daysLeft: number; // in this month, after today
  budgetStatus: BudgetStatus;
  billsDue: Bill[];
};

export type MonthSoFar = { spent: number; notBoughtSaved: number; extraTotal: number };
const NOTHING_YET: MonthSoFar = { spent: 0, notBoughtSaved: 0, extraTotal: 0 };

function totalOf(items: PlanItem[], type: ItemType): number {
  return items.filter((i) => i.active && i.type === type).reduce((sum, i) => sum + i.amount, 0);
}

// Pure function: no database. Easy to test.
export function buildSummary(
  fixedIncome: number,
  items: PlanItem[],
  month = NOTHING_YET,
  side = { thisMonth: 0, avg3: 0 },
): PlanSummary {
  const monthlyTotal = totalOf(items, 'monthly');
  const weeklyTotal = totalOf(items, 'weekly');
  const dailyTotal = totalOf(items, 'daily');
  const weeklyForMonth = weeklyTotal * WEEKS_PER_MONTH;
  const dailyForMonth = dailyTotal * DAYS_PER_MONTH;
  const planTotal = monthlyTotal + weeklyForMonth + dailyForMonth;
  return {
    fixedIncome,
    sideIncomeThisMonth: side.thisMonth,
    incomeThisMonth: fixedIncome + side.thisMonth,
    sideIncomeAvg3: side.avg3,
    monthlyTotal,
    weeklyTotal,
    weeklyForMonth,
    dailyTotal,
    dailyForMonth,
    planTotal,
    spentSoFar: month.spent,
    notBoughtThisMonth: month.notBoughtSaved,
    extrasThisMonth: month.extraTotal,
    expectedSaving: fixedIncome + side.thisMonth - (planTotal - month.notBoughtSaved + month.extraTotal),
  };
}

export async function getPlanSummary(userId: string): Promise<HomeSummary> {
  const user = await getUserOrFail(userId);
  const items = await ExpenseItem.find({ userId, ...CURRENT }).select('type amount active name dueDay').lean();
  const today = dateKeyIn(user.timezone);
  const current = today.slice(0, 7);
  const [month, fixed, thisMonth, avg3] = await Promise.all([
    getMonth(userId, current),
    fixedIncome(userId),
    sideIncomeThisMonth(userId, current),
    sideIncomeAvg3(userId, current),
  ]);
  const summary = buildSummary(fixed, items, month, { thisMonth, avg3 });
  return {
    ...summary,
    ...budgetProgress(today, summary.planTotal, summary.spentSoFar),
    billsDue: billsDue(items, today),
  };
}
