import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { env, envSchema } from '../src/config/env';
import { GoalDeposit } from '../src/models/GoalDeposit';
import { MonthClose } from '../src/models/MonthClose';
import { type Auth, del, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

// Only the date is faked, so the database still works
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-29T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  env.ALLOW_MONTH_END_ANY_DAY = false;
});

async function goal(auth: Auth, name: string, target: number) {
  return (await post(auth, '/goals', { name, target })).body.id as string;
}
const close = (auth: Auth, amount: number, splits: [string, number][], month = '2026-05') =>
  post(auth, `/months/${month}/close`, { amount, splits: splits.map(([goalId, n]) => ({ goalId, amount: n })) });
const status = async (auth: Auth) => (await get(auth, '/months/2026-05/close-status')).body;

describe('month end', () => {
  it('suggests the expected saving rounded down to 500', async () => {
    const auth = await newUser('a@example.com', 20900);
    expect(await status(auth)).toMatchObject({ canClose: true, closed: false, suggestedAmount: 20500 });
  });

  it('splits the money into goals', async () => {
    const auth = await newUser();
    const a = await goal(auth, 'A', 50000);
    const b = await goal(auth, 'B', 10000);
    const res = await close(auth, 20000, [[a, 10000], [b, 10000]]);
    expect(res.status).toBe(201);
    expect(res.body.goals).toEqual([
      expect.objectContaining({ name: 'A', percent: 20, reached: false }),
      expect.objectContaining({ name: 'B', percent: 100, reached: true }),
    ]);
    expect(await status(auth)).toMatchObject({ canClose: false, closed: true, closedAmount: 20000 });
  });

  it('refuses a wrong sum, too much for a goal and a goal of another user', async () => {
    const auth = await newUser();
    const a = await goal(auth, 'A', 5000);
    const other = await goal(await newUser('o@example.com'), 'Other', 5000);
    expect((await close(auth, 3000, [[a, 2000]])).status).toBe(400);
    expect((await close(auth, 6000, [[a, 6000]])).status).toBe(400);
    expect((await close(auth, 100, [[other, 100]])).status).toBe(400);
    expect((await close(auth, 200, [[a, 100], [a, 100]])).status).toBe(400);
    expect(await MonthClose.countDocuments()).toBe(0);
    expect(await GoalDeposit.countDocuments()).toBe(0);
  });

  it('works only from the 28th, in the current month (user time zone)', async () => {
    const auth = await newUser();
    const a = await goal(auth, 'A', 5000);
    expect((await close(auth, 100, [[a, 100]], '2026-04')).status).toBe(400);
    vi.setSystemTime(new Date('2026-05-27T18:00:00Z')); // 11 PM on the 27th in Karachi
    expect((await status(auth)).canClose).toBe(false);
    expect((await close(auth, 100, [[a, 100]])).status).toBe(400);
    env.ALLOW_MONTH_END_ANY_DAY = true;
    expect((await status(auth)).canClose).toBe(true);
    env.ALLOW_MONTH_END_ANY_DAY = false;
    vi.setSystemTime(new Date('2026-05-27T19:30:00Z')); // already the 28th in Karachi
    expect((await close(auth, 100, [[a, 100]])).status).toBe(201);
  });

  it('closes a month only once, and can undo it', async () => {
    const auth = await newUser();
    const a = await goal(auth, 'A', 5000);
    await close(auth, 5000, [[a, 5000]]);
    expect((await close(auth, 100, [[a, 100]])).status).toBe(409);
    expect((await get(auth, '/goals')).body.goals[0].status).toBe('reached');
    expect((await del(auth, '/months/2026-05/close')).status).toBe(200);
    expect((await get(auth, '/goals')).body.goals[0]).toMatchObject({ saved: 0, status: 'active' });
    expect((await del(auth, '/months/2026-05/close')).status).toBe(404);
    expect((await del(auth, '/months/2026-04/close')).status).toBe(400);
  });

  it('never allows the test flag in production', () => {
    const base = { JWT_SECRET: 'x'.repeat(20), ALLOW_MONTH_END_ANY_DAY: 'true' };
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'production' }).success).toBe(false);
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'development' }).success).toBe(true);
    expect(envSchema.parse({ JWT_SECRET: 'x'.repeat(20) }).ALLOW_MONTH_END_ANY_DAY).toBe(false);
  });
});
