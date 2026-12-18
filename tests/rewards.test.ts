import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DayLog } from '../src/models/DayLog';
import { MonthClose } from '../src/models/MonthClose';
import { RewardClaim } from '../src/models/RewardClaim';
import { User } from '../src/models/User';
import { streakMonths } from '../src/services/streak';
import { type Auth, del, get, newUser, patch, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-29T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const closed = (month: string, amount = 10000) => ({ month, amount, savingGoal: 10000 });
const theId = async () => (await User.findOne())!._id;
const seed = async (...months: string[]) => {
  const userId = await theId();
  await MonthClose.create(months.map((m) => ({ ...closed(m), userId, splits: [] })));
};
const rewards = async (auth: Auth) => (await get(auth, '/rewards')).body;
const badges = async (auth: Auth) =>
  (await rewards(auth)).badges.filter((b: { unlocked: boolean }) => b.unlocked).map((b: { id: string }) => b.id);

describe('streak', () => {
  const none = new Set<string>();
  const run = (list: ReturnType<typeof closed>[], used = none) => streakMonths(list, used, '2026-05').length;

  it('counts months in a row up to the last closed month', () => {
    expect(run([closed('2026-03'), closed('2026-04'), closed('2026-05')])).toBe(3);
    expect(run([closed('2026-03'), closed('2026-04')])).toBe(2); // this month is still open
    expect(run([closed('2026-03'), closed('2026-05')])).toBe(1); // a gap
    expect(run([closed('2026-02'), closed('2026-03')])).toBe(0); // April was missed
    expect(run([closed('2026-04'), closed('2026-05', 500)])).toBe(0); // under the goal
    expect(run([closed('2026-04'), closed('2026-05')], new Set(['2026-04']))).toBe(1);
  });

  it('goes over a new year', () => {
    expect(streakMonths([closed('2025-11'), closed('2025-12'), closed('2026-01')], none, '2026-02')).toHaveLength(3);
  });
});

describe('rewards API', () => {
  it('starts with the default goal and reward, everything locked', async () => {
    const auth = await newUser();
    const body = await rewards(auth);
    expect(body).toMatchObject({
      monthlySavingGoal: 10000,
      reward: { name: 'Family dinner outside', budget: 5000 },
      streak: 0,
      unlocked: false,
      thisMonth: { month: '2026-05', expectedSaving: 100000, reached: true },
    });
    expect(body.lastMonths.map((m: { status: string }) => m.status)).toEqual(['missed', 'missed', 'pending']);
    expect((await post(auth, '/rewards/claim')).status).toBe(400);
  });

  it('changes the settings', async () => {
    const auth = await newUser();
    const res = await patch(auth, '/rewards/settings', { monthlySavingGoal: 15000, reward: { name: 'Picnic', budget: 3000 } });
    expect(res.body).toMatchObject({ monthlySavingGoal: 15000, reward: { name: 'Picnic', budget: 3000 } });
    expect((await patch(auth, '/rewards/settings', {})).status).toBe(400);
    expect((await patch(auth, '/rewards/settings', { monthlySavingGoal: 1.5 })).status).toBe(400);
  });

  it('unlocks after 3 months, claims once, and blocks undo of a used month', async () => {
    const auth = await newUser();
    await seed('2026-03', '2026-04');
    const goal = (await post(auth, '/goals', { name: 'A', target: 50000 })).body.id;
    const res = await post(auth, '/months/2026-05/close', { amount: 10000, splits: [{ goalId: goal, amount: 10000 }] });
    expect(res.body.rewardUnlocked).toBe(true);
    expect(await rewards(auth)).toMatchObject({ streak: 3, unlocked: true });

    const claimed = await post(auth, '/rewards/claim');
    expect(claimed.body).toMatchObject({ streak: 0, unlocked: false, claimedCount: 1 });
    expect((await RewardClaim.findOne())?.monthsUsed).toEqual(['2026-03', '2026-04', '2026-05']);
    expect((await post(auth, '/rewards/claim')).status).toBe(400);
    expect((await del(auth, '/months/2026-05/close')).status).toBe(409);
  });

  it('earns badges', async () => {
    const auth = await newUser();
    expect(await badges(auth)).toEqual([]);
    await seed('2026-01', '2026-02', '2026-03');
    await post(auth, '/goals', { name: 'Done', target: 100, startSaved: 100 });
    const userId = await theId();
    await DayLog.create(Array.from({ length: 30 }, (_, i) => ({ userId, date: `2026-04-${String(i + 1).padStart(2, '0')}`, confirmed: true })));
    expect(await badges(auth)).toEqual(['first-month', 'three-months', 'night-checks', 'first-goal']);
  });
});
