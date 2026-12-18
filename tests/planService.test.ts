import { describe, expect, it } from 'vitest';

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
