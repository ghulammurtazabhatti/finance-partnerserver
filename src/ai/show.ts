// The read-only tools. Their result goes back to the AI, which words the answer.
import { getDay, getMonth } from '../services/dayService';
import { listGoals } from '../services/goalService';
import { listSources } from '../services/incomeService';
import { getPlanSummary } from '../services/planService';
import { savingsSummary } from '../services/savingsService';
import { getTimeZone } from '../services/userService';
import { dateKeyIn } from '../utils/dates';
import { rs } from '../utils/money';
import { showBusinessToday } from './businessActions';
import { showCustomer, showCustomers } from './customerActions';
import { resolveDay } from './dates';
import { toolArgs, type ToolName } from './tools';

export async function show(userId: string, tool: ToolName, raw: unknown): Promise<Record<string, unknown>> {
  const today = dateKeyIn(await getTimeZone(userId));

  if (tool === 'show_business_today') return showBusinessToday(userId);
  if (tool === 'show_customers') return showCustomers(userId);
  if (tool === 'show_customer') return showCustomer(userId, raw);
  if (tool === 'show_day') {
    const args = toolArgs.show_day.safeParse(raw);
    const date = args.success ? resolveDay(args.data.date, today) : null;
    if (!date) return { error: 'Only today or a past day can be shown.' };
    const day = await getDay(userId, date);
    return {
      date,
      items: day.items.map((i) => ({ name: i.name, amount: rs(i.amount), notBought: i.skipped })),
      extras: day.extras.map((e) => ({ name: e.name, amount: rs(e.amount) })),
      total: rs(day.total),
      income: day.incomes.map((i) => ({ from: i.sourceName, amount: rs(i.amount) })),
    };
  }
  if (tool === 'show_month') {
    const [month, summary] = await Promise.all([getMonth(userId, today.slice(0, 7)), getPlanSummary(userId)]);
    return {
      month: month.month,
      spentSoFar: rs(month.spent),
      savedByNotBuying: rs(month.notBoughtSaved),
      extraSpending: rs(month.extraTotal),
      expectedSaving: rs(summary.expectedSaving),
    };
  }
  if (tool === 'show_savings') {
    const s = await savingsSummary(userId);
    return {
      since: s.since,
      totalSavings: rs(s.totalSavings),
      thisMonthSoFar: rs(s.thisMonthSoFar),
      savedToGoals: rs(s.totalSavedToGoals),
      notGivenToAGoal: rs(s.notAssigned),
      lastMonths: s.months.slice(0, 6).map((m) => ({ month: m.month, leftOver: rs(m.leftOver) })),
    };
  }
  if (tool === 'show_income') {
    const income = await listSources(userId);
    return {
      sources: income.sources.map((s) => ({
        name: s.name,
        kind: s.kind,
        thisMonth: rs(s.kind === 'fixed' ? s.amount : s.monthTotal),
      })),
      fixedIncome: rs(income.fixedIncome),
      sideIncomeThisMonth: rs(income.sideIncomeThisMonth),
      sideIncomeAverageLast3Months: rs(income.sideIncomeAvg3),
    };
  }
  const list = await listGoals(userId);
  return {
    goals: list.goals.map((g) => ({ name: g.name, saved: rs(g.saved), target: rs(g.target), percent: g.percent })),
    totalSaved: rs(list.totalSaved),
    totalTarget: rs(list.totalTarget),
  };
}
