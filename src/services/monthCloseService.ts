import { env } from '../config/env';
import { GoalDeposit } from '../models/GoalDeposit';
import { MonthClose } from '../models/MonthClose';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn } from '../utils/dates';
import { loadGoals } from './goalService';
import { percentOf } from './goalProgress';
import { getPlanSummary } from './planService';
import { isUnlocked } from './rewardService';
import { RewardClaim } from '../models/RewardClaim';
import { getTimeZone } from './userService';

export const MONTH_END_FIRST_DAY = 28;
const SUGGEST_STEP = 500;

async function today(userId: string) {
  return dateKeyIn(await getTimeZone(userId));
}

const dayAllowed = (date: string) => env.ALLOW_MONTH_END_ANY_DAY || Number(date.slice(8)) >= MONTH_END_FIRST_DAY;

export async function closeStatus(userId: string, month: string) {
  const date = await today(userId);
  const isCurrent = month === date.slice(0, 7);
  const close = await MonthClose.findOne({ userId, month }).lean();
  const expected = isCurrent ? (await getPlanSummary(userId)).expectedSaving : 0;
  return {
    month,
    canClose: isCurrent && dayAllowed(date) && !close,
    closed: !!close,
    closedAmount: close?.amount ?? null,
    suggestedAmount: Math.floor(Math.max(0, expected) / SUGGEST_STEP) * SUGGEST_STEP,
    anyDayAllowed: env.ALLOW_MONTH_END_ANY_DAY,
  };
}

type Split = { goalId: string; amount: number };

export async function closeMonth(userId: string, month: string, amount: number, splits: Split[]) {
  const date = await today(userId);
  if (month !== date.slice(0, 7)) throw ApiError.badRequest('Only the current month can be closed');
  if (!dayAllowed(date)) throw ApiError.badRequest('You can close the month from the 28th to the last day');
  if (await MonthClose.exists({ userId, month })) throw ApiError.conflict('This month is already closed');

  const used = splits.filter((s) => s.amount > 0);
  if (new Set(used.map((s) => s.goalId)).size !== used.length) throw ApiError.badRequest('A goal is listed twice');
  if (used.reduce((sum, s) => sum + s.amount, 0) !== amount) {
    throw ApiError.badRequest('The goal amounts must add up to the saved amount');
  }
  const goals = new Map((await loadGoals(userId)).map((g) => [g.goal.id as string, g]));
  for (const split of used) {
    const found = goals.get(split.goalId);
    if (!found || found.goal.status !== 'active') throw ApiError.badRequest('This goal is not open');
    const remaining = found.goal.target - found.saved;
    if (split.amount > remaining) throw ApiError.badRequest(`${found.goal.name} only needs Rs ${remaining}`);
  }

  const user = await User.findById(userId);
  if (!user) throw ApiError.unauthorized('Account not found');

  // Created first: the unique index stops a second close of the same month.
  let closeId;
  try {
    const close = await MonthClose.create({ userId, month, amount, splits: used, savingGoal: user.monthlySavingGoal });
    closeId = close._id;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw ApiError.conflict('This month is already closed');
    throw error;
  }
  try {
    await GoalDeposit.insertMany(used.map((s) => ({ userId, goalId: s.goalId, month, amount: s.amount })));
  } catch (error) {
    // A local MongoDB has no transactions, so we remove everything ourselves
    await Promise.all([GoalDeposit.deleteMany({ userId, month }), MonthClose.deleteOne({ _id: closeId })]);
    throw error;
  }

  const after = await loadGoals(userId);
  return {
    month,
    amount,
    rewardUnlocked: await isUnlocked(userId),
    goals: after
      .filter((g) => used.some((s) => s.goalId === g.goal.id))
      .map((g) => ({
        id: g.goal.id as string,
        name: g.goal.name,
        percent: percentOf(g.saved, g.goal.target),
        reached: g.goal.status === 'reached',
      })),
  };
}

export async function undoClose(userId: string, month: string) {
  if (month !== (await today(userId)).slice(0, 7)) {
    throw ApiError.badRequest('A month can only be undone during that month');
  }
  const close = await MonthClose.findOne({ userId, month });
  if (!close) throw ApiError.notFound('This month is not closed');
  if (await RewardClaim.exists({ userId, monthsUsed: month })) {
    throw ApiError.conflict('You already claimed a reward with this month, so it cannot be undone');
  }
  const saved = new Map((await loadGoals(userId)).map((g) => [g.goal.id as string, g.saved]));
  if (close.splits.some((s) => (saved.get(String(s.goalId)) ?? 0) < s.amount)) {
    throw ApiError.conflict('You already used some of this money, so the month cannot be undone');
  }
  await GoalDeposit.deleteMany({ userId, month });
  await close.deleteOne();
  await loadGoals(userId); // a "reached" goal can become "active" again
}
