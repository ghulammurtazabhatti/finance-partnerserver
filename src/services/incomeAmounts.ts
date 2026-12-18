// A fixed amount that changes keeps its old values, so past months are not rewritten
import type { IncomeSourceDoc } from '../models/IncomeSource';

export function changeAmount(source: IncomeSourceDoc, amount: number, month: string) {
  if (amount === source.amount) return;
  const history = source.history.length ? source.history.map(({ from, amount: a }) => ({ from, amount: a })) : [{ from: '0000-00', amount: source.amount }];
  source.history = [...history.filter((h) => h.from !== month), { from: month, amount }];
  source.amount = amount;
}

export function amountIn(source: { amount: number; history?: { from: string; amount: number }[] }, month: string): number {
  const before = (source.history ?? []).filter((h) => h.from <= month).sort((a, b) => a.from.localeCompare(b.from));
  return before.length ? before[before.length - 1].amount : source.amount;
}
