// Pure reward rules. Months are "YYYY-MM".
export const REWARD_STREAK_MONTHS = 3;

export type ClosedMonth = { month: string; amount: number; savingGoal: number };

export function addMonths(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

const metGoal = (c?: ClosedMonth) => !!c && c.amount >= c.savingGoal;

// The months in a row (oldest first) that met the goal and have not paid for a reward.
// It ends with the last closed month. Missing one full month breaks it.
export function streakMonths(closes: ClosedMonth[], used: Set<string>, currentMonth: string): string[] {
  const byMonth = new Map(closes.map((c) => [c.month, c]));
  let month = byMonth.has(currentMonth) ? currentMonth : addMonths(currentMonth, -1);
  const months: string[] = [];
  while (metGoal(byMonth.get(month)) && !used.has(month)) {
    months.unshift(month);
    month = addMonths(month, -1);
  }
  return months;
}

// Were there ever 3 good months in a row? (for the badge)
export function hadThreeInARow(closes: ClosedMonth[]): boolean {
  const good = new Set(closes.filter(metGoal).map((c) => c.month));
  return [...good].some((m) => good.has(addMonths(m, 1)) && good.has(addMonths(m, 2)));
}
