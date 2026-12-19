import { describe, expect, it } from 'vitest';

import { billsDue, budgetProgress } from '../src/services/homeNumbers';
import { buildSummary, type PlanItem } from '../src/services/planService';

const item = (type: PlanItem['type'], amount: number, active = true): PlanItem => ({ type, amount, active });

describe('buildSummary', () => {
  it('adds up each type, then weekly x4 and daily x30', () => {
    const s = buildSummary(100_000, [
      item('monthly', 25_000),
      item('monthly', 5_000),
      item('weekly', 2_000),
      item('weekly', 1_000),
      item('daily', 440),
      item('daily', 250),
    ]);
    expect(s.monthlyTotal).toBe(30_000);
    expect(s.weeklyTotal).toBe(3_000);
    expect(s.weeklyForMonth).toBe(12_000);
    expect(s.dailyTotal).toBe(690);
    expect(s.dailyForMonth).toBe(20_700);
    expect(s.planTotal).toBe(62_700);
    expect(s.expectedSaving).toBe(37_300);
    expect(s.fixedIncome).toBe(100_000);
  });

  it('ignores items that are not active', () => {
    const s = buildSummary(50_000, [item('monthly', 10_000), item('monthly', 99_000, false)]);
    expect(s.monthlyTotal).toBe(10_000);
    expect(s.planTotal).toBe(10_000);
  });

  it('gives zero totals and full salary as saving when there are no items', () => {
    const s = buildSummary(80_000, []);
    expect(s.planTotal).toBe(0);
    expect(s.expectedSaving).toBe(80_000);
  });

  it('gives a negative saving when the plan is bigger than the salary', () => {
    const s = buildSummary(20_000, [item('monthly', 15_000), item('daily', 500)]);
    expect(s.planTotal).toBe(30_000);
    expect(s.expectedSaving).toBe(-10_000);
  });
});

describe('how the month is going', () => {
  it('gives the percent spent, the days left and a status', () => {
    expect(budgetProgress('2026-12-19', 94_270, 77_080)).toEqual({ spentPercent: 81, daysLeft: 12, budgetStatus: 'tight' });
    // 19 of 31 days is 61%: up to 71% spent is still fine
    expect(budgetProgress('2026-12-19', 100_000, 71_000).budgetStatus).toBe('on_track');
    expect(budgetProgress('2026-12-19', 100_000, 72_000).budgetStatus).toBe('tight');
    expect(budgetProgress('2026-12-31', 100_000, 100_001)).toEqual({ spentPercent: 100, daysLeft: 0, budgetStatus: 'over' });
    expect(budgetProgress('2027-02-01', 0, 0)).toEqual({ spentPercent: 0, daysLeft: 27, budgetStatus: 'on_track' });
  });
});

describe('bills due', () => {
  const bill = (name: string, dueDay?: number) => ({ type: 'monthly', name, amount: 1000, dueDay });

  it('lists monthly bills due today or in the next 3 days, also in the next month', () => {
    const items = [bill('today', 29), bill('soon', 31), bill('new month'), bill('later', 3), bill('past', 28), { type: 'daily', name: 'milk', amount: 1 }];
    expect(billsDue(items, '2026-12-29').map((b) => [b.name, b.date])).toEqual([
      ['today', '2026-12-29'],
      ['soon', '2026-12-31'],
      ['new month', '2027-01-01'],
    ]);
  });

  it('puts day 31 on the last day of a shorter month', () => {
    expect(billsDue([bill('rent', 31)], '2027-02-27')).toEqual([{ itemId: 'undefined', name: 'rent', amount: 1000, date: '2027-02-28' }]);
  });
});
