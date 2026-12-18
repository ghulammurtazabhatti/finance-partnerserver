import { DayLog } from '../models/DayLog';
import { ExpenseItem } from '../models/ExpenseItem';
import { MonthClose } from '../models/MonthClose';
import { RewardClaim } from '../models/RewardClaim';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn } from '../utils/dates';
import { percentOf } from './goalProgress';
import { loadGoals } from './goalService';
import { CURRENT } from './itemService';
import { getPlanSummary } from './planService';
import { addMonths, hadThreeInARow, REWARD_STREAK_MONTHS, streakMonths } from './streak';

const NIGHT_CHECKS_FOR_BADGE = 30;

async function loadUser(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.unauthorized('Account not found');
  return user;
}

async function loadStreak(userId: string) {
  const user = await loadUser(userId);
  const currentMonth = dateKeyIn(user.timezone).slice(0, 7);
  const [closes, claims] = await Promise.all([
    MonthClose.find({ userId }).lean(),
    RewardClaim.find({ userId }).lean(),
  ]);
  const used = new Set(claims.flatMap((c) => c.monthsUsed));
  const months = streakMonths(closes, used, currentMonth);
  return { user, currentMonth, closes, claims, used, months, unlocked: months.length >= REWARD_STREAK_MONTHS };
}

export async function isUnlocked(userId: string) {
  return (await loadStreak(userId)).unlocked;
}

// One short saving tip for this month
async function tipFor(userId: string, onTrack: boolean) {
  if (onTrack) return 'Well done! You are on track to reach your goal this month.';
  const biggest = await ExpenseItem.findOne({ userId, type: 'weekly', ...CURRENT }).sort({ amount: -1 }).lean();
  return biggest
    ? `Tip: skipping "${biggest.name}" once saves Rs ${biggest.amount.toLocaleString('en-US')}.`
    : 'Tip: look at your daily items to save more.';
}

export async function getRewards(userId: string) {
  const { user, currentMonth, closes, claims, used, months, unlocked } = await loadStreak(userId);
  const goal = user.monthlySavingGoal;
  const byMonth = new Map(closes.map((c) => [c.month, c]));
  const current = byMonth.get(currentMonth);
  const expectedSaving = (await getPlanSummary(userId)).expectedSaving;
  const [nightChecks, goals] = await Promise.all([
    DayLog.countDocuments({ userId, confirmed: true }),
    loadGoals(userId),
  ]);

  const lastMonths = [-2, -1, 0].map((delta) => {
    const month = addMonths(currentMonth, delta);
    const close = byMonth.get(month);
    let status: 'saved' | 'missed' | 'pending' = 'missed';
    if (close && close.amount >= close.savingGoal) status = 'saved';
    else if (!close && delta === 0) status = 'pending';
    return { month, status, amount: close?.amount ?? null, used: used.has(month) };
  });

  const badge = (id: string, name: string, earned: boolean) => ({ id, name, unlocked: earned });

  return {
    monthlySavingGoal: goal,
    thisMonth: {
      month: currentMonth,
      expectedSaving,
      closedAmount: current?.amount ?? null,
      goal,
      percent: percentOf(Math.max(0, expectedSaving), goal),
      reached: expectedSaving >= goal,
      tip: await tipFor(userId, expectedSaving >= goal),
    },
    lastMonths,
    streak: months.length,
    streakNeeded: REWARD_STREAK_MONTHS,
    reward: { name: user.reward.name, budget: user.reward.budget },
    unlocked,
    claimedCount: claims.length,
    badges: [
      badge('first-month', 'First month saved', closes.length > 0),
      badge('three-months', '3 months in a row', claims.length > 0 || hadThreeInARow(closes)),
      badge('night-checks', '30 night checks', nightChecks >= NIGHT_CHECKS_FOR_BADGE),
      badge('first-goal', 'First goal reached', goals.some((g) => g.saved >= g.goal.target)),
    ],
  };
}

type Settings = { monthlySavingGoal?: number; reward?: { name: string; budget: number } };

export async function updateSettings(userId: string, changes: Settings) {
  const user = await loadUser(userId);
  user.set(changes);
  await user.save();
  return getRewards(userId);
}

export async function claimReward(userId: string) {
  const { user, months, unlocked } = await loadStreak(userId);
  if (!unlocked) throw ApiError.badRequest('The reward is not unlocked yet');
  try {
    // The oldest months pay, so newer ones count for the next reward
    await RewardClaim.create({
      userId,
      rewardName: user.reward.name,
      monthsUsed: months.slice(0, REWARD_STREAK_MONTHS),
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw ApiError.conflict('This reward was already claimed');
    throw error;
  }
  return getRewards(userId);
}
