import { describe, expect, it } from 'vitest';

import { Goal } from '../src/models/Goal';
import { GoalDeposit } from '../src/models/GoalDeposit';
import { goalProgress } from '../src/services/goalProgress';
import { del, get, newUser, patch, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

describe('goal maths', () => {
  it('counts remaining, percent and months', () => {
    expect(goalProgress(100000, 33000, 10000)).toEqual({ saved: 33000, remaining: 67000, percent: 33, monthsLeft: 7 });
    expect(goalProgress(1000, 1500, 10000)).toEqual({ saved: 1500, remaining: 0, percent: 100, monthsLeft: 0 });
    expect(goalProgress(1000, 0, 0).monthsLeft).toBeNull();
    expect(goalProgress(1000, 0, -5).monthsLeft).toBeNull();
  });
});

describe('goals API', () => {
  it('creates goals and adds up the totals', async () => {
    const auth = await newUser();
    const a = await post(auth, '/goals', { name: 'House', target: 200000, startSaved: 50000 });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ saved: 50000, remaining: 150000, percent: 25, monthsLeft: 2, status: 'active' });
    await post(auth, '/goals', { name: 'PC', target: 100000 });
    expect((await get(auth, '/goals')).body).toMatchObject({ totalSaved: 50000, totalTarget: 300000, totalPercent: 16 });
    expect((await post(auth, '/goals', { name: 'X', target: 0 })).status).toBe(400);
  });

  it('counts deposits and marks a goal reached (and active again)', async () => {
    const auth = await newUser();
    const goal = (await post(auth, '/goals', { name: 'Chair', target: 45000, startSaved: 40000 })).body;
    const { userId } = (await Goal.findById(goal.id))!;
    await GoalDeposit.create({ userId, goalId: goal.id, month: '2026-01', amount: 5000 });
    expect((await get(auth, '/goals')).body.goals[0]).toMatchObject({ saved: 45000, percent: 100, status: 'reached' });
    expect((await patch(auth, '/goals/' + goal.id, { target: 90000 })).body).toMatchObject({ percent: 50, status: 'active' });
  });

  it('archives a goal with deposits, deletes one without', async () => {
    const auth = await newUser();
    const kept = (await post(auth, '/goals', { name: 'A', target: 1000 })).body;
    const gone = (await post(auth, '/goals', { name: 'B', target: 1000 })).body;
    const { userId } = (await Goal.findById(kept.id))!;
    await GoalDeposit.create({ userId, goalId: kept.id, month: '2026-01', amount: 10 });
    expect((await del(auth, '/goals/' + kept.id)).body).toEqual({ archived: true });
    expect((await del(auth, '/goals/' + gone.id)).body).toEqual({ archived: false });
    expect((await get(auth, '/goals')).body.goals).toEqual([]);
    expect((await Goal.findById(kept.id))?.status).toBe('archived');
    expect(await Goal.findById(gone.id)).toBeNull();
  });

  it('keeps goals private', async () => {
    const a = await newUser('a@example.com');
    const b = await newUser('b@example.com');
    const goal = (await post(a, '/goals', { name: 'Mine', target: 1000 })).body;
    expect((await get(b, '/goals')).body.goals).toEqual([]);
    expect((await patch(b, '/goals/' + goal.id, { name: 'Theirs' })).status).toBe(404);
    expect((await del(b, '/goals/' + goal.id)).status).toBe(404);
    expect((await get({ Authorization: '' }, '/goals')).status).toBe(401);
  });
});
