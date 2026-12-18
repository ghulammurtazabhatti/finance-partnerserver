import { isValidObjectId, Types } from 'mongoose';

import { Goal, type GoalDoc } from '../models/Goal';
import { GoalDeposit } from '../models/GoalDeposit';
import { SavingsWithdrawal } from '../models/SavingsWithdrawal';
import { ApiError } from '../utils/ApiError';
import { goalProgress, percentOf } from './goalProgress';
import { getPlanSummary } from './planService';

// goalId -> money deposited into it
async function depositTotals(userId: string): Promise<Map<string, number>> {
  const rows = await GoalDeposit.aggregate<{ _id: Types.ObjectId; total: number }>([
    { $match: { userId: new Types.ObjectId(userId) } },
    { $group: { _id: '$goalId', total: { $sum: '$amount' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.total]));
}

// Every goal with its saved money. Keeps "active" / "reached" up to date.
export async function loadGoals(userId: string) {
  const [goals, deposits, withdrawals] = await Promise.all([
    Goal.find({ userId }).sort({ order: 1, _id: 1 }),
    depositTotals(userId),
    SavingsWithdrawal.find({ userId, goalId: { $ne: null } }).lean(),
  ]);
  return Promise.all(
    goals.map(async (goal) => {
      const taken = withdrawals.filter((w) => String(w.goalId) === goal.id).reduce((sum, w) => sum + w.amount, 0);
      const saved = Math.max(0, goal.startSaved + (deposits.get(goal.id) ?? 0) - taken);
      if (goal.status !== 'archived') {
        const status = saved >= goal.target ? 'reached' : 'active';
        if (status !== goal.status) {
          goal.status = status;
          await goal.save();
        }
      }
      return { goal, saved };
    }),
  );
}

function toPublicGoal({ goal, saved }: { goal: GoalDoc; saved: number }, expectedSaving: number) {
  return {
    id: goal.id as string,
    name: goal.name,
    target: goal.target,
    startSaved: goal.startSaved,
    status: goal.status,
    order: goal.order,
    ...goalProgress(goal.target, saved, expectedSaving),
  };
}

export async function listGoals(userId: string) {
  const [all, summary] = await Promise.all([loadGoals(userId), getPlanSummary(userId)]);
  const goals = all
    .filter((g) => g.goal.status !== 'archived')
    .map((g) => toPublicGoal(g, summary.expectedSaving));
  const totalSaved = goals.reduce((sum, g) => sum + g.saved, 0);
  const totalTarget = goals.reduce((sum, g) => sum + g.target, 0);
  return { goals, totalSaved, totalTarget, totalPercent: percentOf(totalSaved, totalTarget) };
}

async function findGoal(userId: string, id: string) {
  const goal = isValidObjectId(id) ? await Goal.findOne({ _id: id, userId, status: { $ne: 'archived' } }) : null;
  if (!goal) throw ApiError.notFound('Goal not found');
  return goal;
}

async function publicGoal(userId: string, id: string) {
  const goal = (await listGoals(userId)).goals.find((g) => g.id === id);
  if (!goal) throw ApiError.notFound('Goal not found');
  return goal;
}

type GoalInput = { name: string; target: number; startSaved?: number };

export async function createGoal(userId: string, input: GoalInput) {
  const order = await Goal.countDocuments({ userId });
  const goal = await Goal.create({ ...input, userId, order });
  return publicGoal(userId, goal.id);
}

export async function updateGoal(userId: string, id: string, changes: Partial<GoalInput> & { order?: number }) {
  const goal = await findGoal(userId, id);
  goal.set(changes);
  await goal.save();
  return publicGoal(userId, id);
}

// A goal with deposits or withdrawals is only archived, so the history stays
export async function removeGoal(userId: string, id: string) {
  const goal = await findGoal(userId, id);
  const used =
    (await GoalDeposit.exists({ userId, goalId: goal._id })) ||
    (await SavingsWithdrawal.exists({ userId, goalId: goal._id }));
  if (used) {
    goal.status = 'archived';
    await goal.save();
    return { archived: true };
  }
  await goal.deleteOne();
  return { archived: false };
}
