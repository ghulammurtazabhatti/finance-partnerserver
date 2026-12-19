// The numbers on the Home screen besides the plan itself: how the month is going, and
// which monthly bills are due soon. Pure functions: no database.
import { addDays, daysInMonth } from '../utils/dates';

export const TIGHT_MARGIN = 10; // percent points ahead of the days passed
export const BILL_DAYS_AHEAD = 3;

export type BudgetStatus = 'on_track' | 'tight' | 'over';

const percent = (part: number, whole: number) => (whole > 0 ? Math.floor((part * 100) / whole) : 0);

export function budgetProgress(today: string, planTotal: number, spent: number) {
  const days = daysInMonth(today.slice(0, 7));
  const day = Number(today.slice(8, 10));
  const spentPercent = percent(spent, planTotal);
  const budgetStatus: BudgetStatus =
    spent > planTotal ? 'over' : spentPercent > percent(day, days) + TIGHT_MARGIN ? 'tight' : 'on_track';
  return { spentPercent, daysLeft: days - day, budgetStatus };
}

export type BillSource = { _id?: unknown; type: string; name: string; amount: number; dueDay?: number | null };
export type Bill = { itemId: string; name: string; amount: number; date: string };

// Monthly bills due today or in the next few days. The app does not track "paid".
export function billsDue(items: BillSource[], today: string): Bill[] {
  const dates = Array.from({ length: BILL_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i));
  return dates.flatMap((date) =>
    items
      // No due day means day 1. Day 31 falls on the last day of a shorter month.
      .filter((i) => i.type === 'monthly' && Math.min(i.dueDay ?? 1, daysInMonth(date.slice(0, 7))) === Number(date.slice(8, 10)))
      .map((i) => ({ itemId: String(i._id), name: i.name, amount: i.amount, date })),
  );
}
