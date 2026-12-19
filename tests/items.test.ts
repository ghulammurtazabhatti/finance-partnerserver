import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../src/app';
import { useTestDb } from './helpers/db';

useTestDb();

async function newUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ name: 'U', email, password: 'secret123' });
  return { auth: { Authorization: 'Bearer ' + res.body.token } };
}

describe('profile, items and plan', () => {
  it('updates the profile and rejects decimal salary', async () => {
    const { auth } = await newUser('a@example.com');
    const ok = await request(app).patch('/api/me/profile').set(auth).send({ userType: 'salaried', salary: 100000 });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ userType: 'salaried', salary: 100000 });
    const bad = await request(app).patch('/api/me/profile').set(auth).send({ salary: 100.5 });
    expect(bad.status).toBe(400);
  });

  it('bulk replaces one type and the summary uses it', async () => {
    const { auth } = await newUser('a@example.com');
    await request(app).patch('/api/me/profile').set(auth).send({ salary: 100000 });
    await request(app).post('/api/items/bulk').set(auth).send({
      type: 'monthly',
      items: [{ name: 'Rent', amount: 25000, dueDay: 1 }, { name: 'Gas', amount: 2000 }],
    });
    await request(app).post('/api/items/bulk').set(auth).send({ type: 'weekly', items: [{ name: 'Petrol', amount: 2000, weekday: 1 }] });
    await request(app).post('/api/items/bulk').set(auth).send({ type: 'daily', items: [{ name: 'Milk', amount: 440 }] });
    // replacing monthly again removes the old monthly items only
    await request(app).post('/api/items/bulk').set(auth).send({ type: 'monthly', items: [{ name: 'Rent', amount: 30000 }] });

    const list = await request(app).get('/api/items').set(auth);
    expect(list.body.items).toHaveLength(3);
    const sum = await request(app).get('/api/plan/summary').set(auth);
    expect(sum.body).toEqual({
      fixedIncome: 100000,
      sideIncomeThisMonth: 0,
      incomeThisMonth: 100000,
      sideIncomeAvg3: 0,
      monthlyTotal: 30000,
      weeklyTotal: 2000,
      weeklyForMonth: 8000,
      dailyTotal: 440,
      dailyForMonth: 13200,
      planTotal: 51200,
      spentSoFar: expect.any(Number),
      notBoughtThisMonth: 0,
      extrasThisMonth: 0,
      expectedSaving: 48800,
      spentPercent: expect.any(Number),
      daysLeft: expect.any(Number),
      budgetStatus: expect.any(String),
      billsDue: expect.any(Array),
    });
  });

  it('rejects dueDay on a weekly item', async () => {
    const { auth } = await newUser('a@example.com');
    const res = await request(app).post('/api/items').set(auth).send({ type: 'weekly', name: 'X', amount: 10, dueDay: 5 });
    expect(res.status).toBe(400);
  });

  it('creates, edits and deletes an item', async () => {
    const { auth } = await newUser('a@example.com');
    const created = await request(app).post('/api/items').set(auth).send({ type: 'daily', name: 'Tea', amount: 150, isCustom: true });
    expect(created.status).toBe(201);
    const id = created.body.item.id;
    const patched = await request(app).patch('/api/items/' + id).set(auth).send({ amount: 200, active: false });
    expect(patched.body.item).toMatchObject({ amount: 200, active: false });
    expect((await request(app).delete('/api/items/' + id).set(auth)).status).toBe(200);
    expect((await request(app).delete('/api/items/' + id).set(auth)).status).toBe(404);
  });

  it("does not let a user see or change another user's items", async () => {
    const a = await newUser('a@example.com');
    const b = await newUser('b@example.com');
    const created = await request(app).post('/api/items').set(a.auth).send({ type: 'daily', name: 'Milk', amount: 440 });
    const id = created.body.item.id;
    expect((await request(app).get('/api/items').set(b.auth)).body.items).toHaveLength(0);
    expect((await request(app).patch('/api/items/' + id).set(b.auth).send({ amount: 1 })).status).toBe(404);
    expect((await request(app).delete('/api/items/' + id).set(b.auth)).status).toBe(404);
    // user B bulk replace must not touch A's items
    await request(app).post('/api/items/bulk').set(b.auth).send({ type: 'daily', items: [] });
    expect((await request(app).get('/api/items').set(a.auth)).body.items).toHaveLength(1);
    expect((await request(app).get('/api/items')).status).toBe(401);
  });
});
