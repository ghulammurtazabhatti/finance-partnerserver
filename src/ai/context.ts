// The facts sent to Gemini with each message. Only these fields: never email, password or IDs.
import { User } from '../models/User';
import { getDay } from '../services/dayService';
import { listGoals } from '../services/goalService';
import { listSources } from '../services/incomeService';
import { listItems } from '../services/itemService';
import { closeStatus } from '../services/monthCloseService';
import { DAYS_PER_MONTH, getPlanSummary, WEEKS_PER_MONTH } from '../services/planService';
import { dateKeyIn, weekdayOf } from '../utils/dates';
import { rs } from '../utils/money';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MAX_ITEMS = 40;
const PER_MONTH = { monthly: 1, weekly: WEEKS_PER_MONTH, daily: DAYS_PER_MONTH };

export async function buildContext(userId: string) {
  const user = await User.findById(userId).select('name timezone').lean();
  const today = dateKeyIn(user!.timezone);
  const [summary, income, day, goals, items, monthEnd] = await Promise.all([
    getPlanSummary(userId),
    listSources(userId),
    getDay(userId, today),
    listGoals(userId),
    listItems(userId),
    closeStatus(userId, today.slice(0, 7)),
  ]);
  return {
    firstName: user!.name.trim().split(/\s+/)[0],
    today,
    weekday: WEEKDAYS[weekdayOf(today)],
    incomeSources: income.sources.map((s) => ({ name: s.name, kind: s.kind })),
    fixedIncome: rs(summary.fixedIncome),
    sideIncomeThisMonth: rs(summary.sideIncomeThisMonth),
    thisMonth: {
      plannedSpending: rs(summary.planTotal),
      spentSoFar: rs(summary.spentSoFar),
      savedByNotBuying: rs(summary.notBoughtThisMonth),
      extraSpending: rs(summary.extrasThisMonth),
      expectedSaving: rs(summary.expectedSaving),
    },
    todayItems: day.items.map((i) => ({ name: i.name, amount: rs(i.amount), kind: i.kind, notBought: i.skipped })),
    todayExtras: day.extras.map((e) => ({ name: e.name, amount: rs(e.amount) })),
    planItems: items.slice(0, MAX_ITEMS).map((i) => ({
      name: i.name,
      type: i.type,
      amount: rs(i.amount),
      perMonth: rs(i.amount * PER_MONTH[i.type]),
    })),
    goals: goals.goals
      .filter((g) => g.status === 'active')
      .map((g) => ({ name: g.name, saved: rs(g.saved), target: rs(g.target) })),
    monthEnd: { canSaveNow: monthEnd.canClose, alreadyClosed: monthEnd.closed, suggested: rs(monthEnd.suggestedAmount) },
  };
}
