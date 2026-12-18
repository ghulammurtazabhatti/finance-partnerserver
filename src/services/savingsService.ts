// Total savings since the user started. Every number comes from the other services.
//
// First month: spending counts from the sign-up day. Fixed income counts in full when the user
// signed up on or before the 5th (the salary of this month is still to be spent); after that only
// for the days that are left: income x daysLeft / daysInMonth, rounded down.
import { Goal } from '../models/Goal';
import { MonthClose } from '../models/MonthClose';
import { MonthSummary } from '../models/MonthSummary';
import { SavingsWithdrawal } from '../models/SavingsWithdrawal';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn, daysInMonth } from '../utils/dates';
import { getMonth } from './dayService';
import { loadGoals } from './goalService';
import { fixedIncomeFor, sideIncomeThisMonth } from './incomeService';
import { addMonths } from './streak';

const FULL_INCOME_UNTIL_DAY = 5;

export function firstMonthIncome(fixed: number, signUpDate: string): number {
  const day = Number(signUpDate.slice(8));
  if (day <= FULL_INCOME_UNTIL_DAY) return fixed;
  const days = daysInMonth(signUpDate.slice(0, 7));
  return Math.floor((fixed * (days - day + 1)) / days);
}

async function start(userId: string) {
  const user = await User.findById(userId).select('timezone createdAt').lean();
  if (!user) throw ApiError.unauthorized('Account not found');
  return {
    today: dateKeyIn(user.timezone),
    signUp: dateKeyIn(user.timezone, (user as unknown as { createdAt: Date }).createdAt),
  };
}

async function buildMonth(userId: string, month: string, signUp: string) {
  const [data, fixed, side, close] = await Promise.all([
    getMonth(userId, month),
    fixedIncomeFor(userId, month),
    sideIncomeThisMonth(userId, month),
    MonthClose.findOne({ userId, month }).lean(),
  ]);
  const isFirst = month === signUp.slice(0, 7);
  const income = (isFirst ? firstMonthIncome(fixed, signUp) : fixed) + side;
  const spent = data.days.filter((d) => d.date >= signUp).reduce((sum, d) => sum + d.total, 0);
  return { month, income, spent, leftOver: income - spent, savedToGoals: close?.amount ?? 0 };
}

// Oldest first. Finished months come from the cache; the current month is always built.
export async function monthSummaries(userId: string) {
  const { today, signUp } = await start(userId);
  const current = today.slice(0, 7);
  const cached = new Map((await MonthSummary.find({ userId, final: true }).lean()).map((m) => [m.month, m]));
  const months = [];
  for (let month = signUp.slice(0, 7); month <= current; month = addMonths(month, 1)) {
    const final = month < current;
    const old = final ? cached.get(month) : undefined;
    if (old) {
      const { income, spent, leftOver, savedToGoals } = old;
      months.push({ month, income, spent, leftOver, savedToGoals });
      continue;
    }
    const built = await buildMonth(userId, month, signUp);
    await MonthSummary.updateOne({ userId, month }, { ...built, final }, { upsert: true });
    months.push(built);
  }
  return { months, current, since: signUp.slice(0, 7) };
}

const sum = <T>(list: T[], value: (x: T) => number) => list.reduce((total, x) => total + value(x), 0);

export async function savingsSummary(userId: string) {
  const { months, current, since } = await monthSummaries(userId);
  const [goals, closes, withdrawals] = await Promise.all([
    Goal.find({ userId }).select('startSaved').lean(),
    MonthClose.find({ userId }).select('month amount').lean(),
    SavingsWithdrawal.find({ userId }).lean(),
  ]);
  const finished = months.filter((m) => m.month < current);
  const totalLeftOver = sum(finished, (m) => m.leftOver);
  const thisMonthSoFar = months.find((m) => m.month === current)?.leftOver ?? 0;
  const startSaved = sum(goals, (g) => g.startSaved);
  const withdrawn = sum(withdrawals, (w) => w.amount);

  // Money given to goals this month comes out of this month first
  const closedBefore = sum(closes.filter((c) => c.month < current), (c) => c.amount);
  const closedNow = sum(closes.filter((c) => c.month === current), (c) => c.amount);
  const fromOlder = closedBefore + Math.max(0, closedNow - Math.max(0, thisMonthSoFar));
  const freeTaken = sum(withdrawals.filter((w) => !w.goalId), (w) => w.amount);

  return {
    since,
    totalSavings: totalLeftOver + startSaved - withdrawn, // the big number on Home
    totalLeftOver,
    thisMonthSoFar,
    totalSavedToGoals: sum(closes, (c) => c.amount) + startSaved - sum(withdrawals.filter((w) => w.goalId), (w) => w.amount),
    notAssigned: Math.max(0, totalLeftOver - fromOlder - freeTaken),
    months: [...months].reverse(),
  };
}

type Withdrawal = { goalId?: string; amount: number; reason: string };

// What can be taken out of one goal, or of the money that is in no goal
export async function availableToWithdraw(userId: string, goalId?: string) {
  if (!goalId) return { name: null, amount: (await savingsSummary(userId)).notAssigned };
  const found = (await loadGoals(userId)).find((g) => g.goal.id === goalId);
  if (!found) throw ApiError.notFound('Goal not found');
  return { name: found.goal.name, amount: found.saved };
}

export async function withdraw(userId: string, { goalId, amount, reason }: Withdrawal) {
  const available = await availableToWithdraw(userId, goalId);
  if (amount > available.amount) {
    throw ApiError.badRequest(
      available.name
        ? `${available.name} has only Rs ${available.amount}`
        : `Only Rs ${available.amount} is not in a goal. Choose a goal to take more.`,
    );
  }
  const { today } = await start(userId);
  await SavingsWithdrawal.create({ userId, goalId, amount, reason, date: today });
  await loadGoals(userId); // a "reached" goal can become "active" again
  return savingsSummary(userId);
}

// Marks finished months as final. Run by a job; opening the screen does the same.
export async function finalizeAll() {
  for (const user of await User.find().select('_id').lean()) await monthSummaries(String(user._id));
}
