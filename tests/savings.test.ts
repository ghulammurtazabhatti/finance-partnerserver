import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MonthSummary } from '../src/models/MonthSummary';
import { User } from '../src/models/User';
import { signToken } from '../src/services/authService';
import { firstMonthIncome } from '../src/services/savingsService';
import { type Auth, del, get, newUser, patch, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

// The clock is moved, so months really pass
const at = (date: string) => vi.setSystemTime(new Date(date + 'T09:00:00Z'));
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
beforeEach(() => at('2026-10-01'));
afterAll(() => {
  vi.useRealTimers();
});

// Moves the clock and logs in again: a login lasts 30 days
const jump = (date: string, ...users: Auth[]) => {
  at(date);
  for (const auth of users) {
    const payload = auth.Authorization.split('.')[1];
    auth.Authorization = 'Bearer ' + signToken(JSON.parse(Buffer.from(payload, 'base64url').toString()).sub);
  }
};

const summary = async (auth: Auth) => (await get(auth, '/savings/summary')).body;
const rent = (auth: Auth, amount: number, dueDay = 2) =>
  post(auth, '/items', { type: 'monthly', name: 'House rent', amount, dueDay });
const withdraw = (auth: Auth, body: object) => post(auth, '/savings/withdraw', { reason: 'Emergency', ...body });

describe('the first month', () => {
  it('counts the whole salary up to the 5th, then only the days left', () => {
    expect(firstMonthIncome(100000, '2026-12-05')).toBe(100000);
    expect(firstMonthIncome(100000, '2026-12-06')).toBe(83870); // 26 of 31 days
    expect(firstMonthIncome(100000, '2026-12-31')).toBe(3225);
  });

  it('starting mid-month: no spending before sign-up', async () => {
    at('2026-10-17');
    const auth = await newUser('a@example.com', 62000);
    await post(auth, '/items', { type: 'daily', name: 'Milk', amount: 100 });
    await post(auth, '/days/2026-10-02/extras', { name: 'Before sign-up', amount: 999 });
    jump('2026-11-01', auth);
    // 62,000 x 15/31 = 30,000; milk on 17-31 October = 1,500
    expect((await summary(auth)).months[1]).toMatchObject({ month: '2026-10', income: 30000, spent: 1500, leftOver: 28500 });
  });
});

describe('totals', () => {
  it('adds finished months, keeps this month apart, and can be negative', async () => {
    const auth = await newUser('a@example.com', 100000);
    await rent(auth, 80000);
    jump('2026-11-03', auth);
    await post(auth, '/days/today/extras', { name: 'Car repair', amount: 30000 });
    jump('2026-12-03', auth);
    expect(await summary(auth)).toMatchObject({
      since: '2026-10',
      totalLeftOver: 10000,
      totalSavings: 10000,
      thisMonthSoFar: 20000,
      notAssigned: 10000,
      months: [
        { month: '2026-12', income: 100000, spent: 80000, leftOver: 20000 },
        { month: '2026-11', income: 100000, spent: 110000, leftOver: -10000 },
        { month: '2026-10', income: 100000, spent: 80000, leftOver: 20000 },
      ],
    });
  });

  it('counts side income in its month', async () => {
    const auth = await newUser('a@example.com', 1000);
    const shop = (await post(auth, '/income/sources', { name: 'Shop', kind: 'side' })).body.id;
    await post(auth, '/income/entries', { sourceId: shop, date: 'today', amount: 500 });
    jump('2026-11-02', auth);
    expect((await summary(auth)).totalLeftOver).toBe(1500);
  });

  it('keeps old months when the salary changes or a fixed income stops', async () => {
    const auth = await newUser('a@example.com', 1000);
    const shopRent = (await post(auth, '/income/sources', { name: 'Shop rent', kind: 'fixed', amount: 300 })).body.id;
    jump('2026-11-02', auth);
    await patch(auth, '/me/profile', { salary: 2000 });
    await del(auth, '/income/sources/' + shopRent);
    await MonthSummary.deleteMany({});
    expect((await summary(auth)).months.map((m: { income: number }) => m.income)).toEqual([2000, 1300]);
  });

  it('builds a past month again after an old day is changed', async () => {
    const auth = await newUser('a@example.com', 1000);
    jump('2026-11-02', auth);
    expect((await summary(auth)).totalLeftOver).toBe(1000);
    expect((await MonthSummary.findOne({ month: '2026-10' }))?.final).toBe(true);
    const day = (await post(auth, '/days/2026-10-20/extras', { name: 'Forgot', amount: 400 })).body;
    expect((await summary(auth)).totalLeftOver).toBe(600);
    await del(auth, `/days/2026-10-20/extras/${day.extras[0].id}`);
    expect((await summary(auth)).totalLeftOver).toBe(1000);
  });
});

describe('goals and withdrawals', () => {
  it('lowers the goal and the total', async () => {
    const auth = await newUser('a@example.com', 10000);
    const goal = (await post(auth, '/goals', { name: 'PC', target: 50000, startSaved: 5000 })).body.id;
    jump('2026-10-29', auth);
    await post(auth, '/months/2026-10/close', { amount: 6000, splits: [{ goalId: goal, amount: 6000 }] });
    // Given on the 29th: it comes out of October, not out of older money
    expect((await summary(auth)).notAssigned).toBe(0);
    jump('2026-11-02', auth);
    expect(await summary(auth)).toMatchObject({ totalSavings: 15000, totalSavedToGoals: 11000, notAssigned: 4000 });

    expect((await withdraw(auth, { amount: 4001 })).status).toBe(400);
    expect((await withdraw(auth, { amount: 11001, goalId: goal })).status).toBe(400);
    expect((await withdraw(auth, { amount: 10, reason: '' })).status).toBe(400);
    await withdraw(auth, { amount: 8000, goalId: goal });
    await withdraw(auth, { amount: 1000 });
    expect(await summary(auth)).toMatchObject({ totalSavings: 6000, totalSavedToGoals: 3000, notAssigned: 3000 });
    expect((await get(auth, '/goals')).body.goals[0].saved).toBe(3000);
    // The goal keeps its history
    expect((await del(auth, '/goals/' + goal)).body.archived).toBe(true);
    expect((await summary(auth)).totalSavings).toBe(6000);
  });

  it('cannot undo a month after its money was used', async () => {
    const auth = await newUser('a@example.com', 10000);
    const goal = (await post(auth, '/goals', { name: 'PC', target: 50000 })).body.id;
    jump('2026-10-29', auth);
    await post(auth, '/months/2026-10/close', { amount: 6000, splits: [{ goalId: goal, amount: 6000 }] });
    await withdraw(auth, { amount: 1, goalId: goal });
    expect((await del(auth, '/months/2026-10/close')).status).toBe(409);
  });
});

it("never shows or takes another user's money", async () => {
  const a = await newUser('a@example.com', 1000);
  const b = await newUser('b@example.com', 9);
  const goal = (await post(a, '/goals', { name: 'PC', target: 500, startSaved: 100 })).body.id;
  jump('2026-11-02', a, b);
  expect((await withdraw(b, { amount: 1, goalId: goal })).status).toBe(404);
  expect((await withdraw(b, { amount: 1, goalId: String(new Types.ObjectId()) })).status).toBe(404);
  expect((await summary(b)).totalSavings).toBe(9);
  expect((await summary(a)).totalSavings).toBe(1100);
  expect((await get({ Authorization: '' }, '/savings/summary')).status).toBe(401);
  expect(await User.countDocuments()).toBe(2);
});
