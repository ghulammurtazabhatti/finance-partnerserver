import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../src/app';
import { DayLog } from '../src/models/DayLog';
import { ExpenseItem } from '../src/models/ExpenseItem';
import { addDays, dateKeyIn } from '../src/utils/dates';
import { useTestDb } from './helpers/db';

useTestDb();

async function newUser(email = 'd@example.com') {
  const reg = await request(app).post('/api/auth/register').send({ name: 'U', email, password: 'secret123' });
  const auth = { Authorization: 'Bearer ' + reg.body.token };
  await request(app).patch('/api/me/profile').set(auth).send({ salary: 100000 });
  return auth;
}
type Auth = { Authorization: string };

async function addItem(auth: Auth, body: object, activeFrom = '2026-01-01') {
  const res = await request(app).post('/api/items').set(auth).send(body);
  await ExpenseItem.updateOne({ _id: res.body.item.id }, { activeFrom });
  return res.body.item.id as string;
}
const milk = { type: 'daily', name: 'Milk', amount: 440 };
const get = (auth: Auth, url: string) => request(app).get('/api' + url).set(auth);
const post = (auth: Auth, url: string, body: object = {}) => request(app).post('/api' + url).set(auth).send(body);

describe('days and months', () => {
  it('adds items by itself, without any DayLog', async () => {
    const auth = await newUser();
    await addItem(auth, milk);
    const res = await get(auth, '/days/today');
    expect(res.body).toMatchObject({ total: 440, extras: [], confirmed: false });
    expect(res.body.items).toEqual([expect.objectContaining({ name: 'Milk', kind: 'daily', skipped: false })]);
    await get(auth, `/months/${dateKeyIn('Asia/Karachi').slice(0, 7)}`);
    expect(await DayLog.countDocuments()).toBe(0);
  });

  it('puts monthly items on dueDay and weekly items on weekday', async () => {
    const auth = await newUser();
    await addItem(auth, { type: 'monthly', name: 'Rent', amount: 25000, dueDay: 5 });
    await addItem(auth, { type: 'monthly', name: 'NoDue', amount: 100 });
    await addItem(auth, { type: 'monthly', name: 'End', amount: 50, dueDay: 31 });
    await addItem(auth, { type: 'weekly', name: 'Petrol', amount: 2000, weekday: 1 });
    await addItem(auth, { type: 'weekly', name: 'NoDay', amount: 10 });
    const names = async (date: string) => (await get(auth, '/days/' + date)).body.items.map((i: { name: string }) => i.name);
    expect(await names('2026-01-05')).toEqual(['Rent', 'Petrol']); // a Monday
    expect(await names('2026-01-01')).toEqual(['NoDue']);
    expect(await names('2026-01-04')).toEqual(['NoDay']); // a Sunday
    expect(await names('2026-02-28')).toEqual(['End']);
  });

  it('respects activeFrom and activeTo', async () => {
    const auth = await newUser();
    const id = await addItem(auth, milk, '2026-01-10');
    await ExpenseItem.updateOne({ _id: id }, { activeTo: '2026-01-12', active: false });
    for (const [date, total] of [['09', 0], ['10', 440], ['12', 440], ['13', 0]] as const) {
      expect((await get(auth, '/days/2026-01-' + date)).body.total).toBe(total);
    }
  });

  it('skips and unskips daily items only', async () => {
    const auth = await newUser();
    const id = await addItem(auth, milk);
    const rent = await addItem(auth, { type: 'monthly', name: 'Rent', amount: 100 });
    const skipped = await post(auth, '/days/2026-01-03/skip', { itemId: id });
    expect(skipped.body).toMatchObject({ total: 0, skippedTotal: 440 });
    const back = await request(app).delete('/api/days/2026-01-03/skip/' + id).set(auth);
    expect(back.body).toMatchObject({ total: 440, skippedTotal: 0 });
    expect((await post(auth, '/days/2026-01-01/skip', { itemId: rent })).status).toBe(400);
  });

  it('adds and removes extras, and confirms a day', async () => {
    const auth = await newUser();
    const added = await post(auth, '/days/today/extras', { name: 'Medicine', amount: 1200 });
    expect(added.body).toMatchObject({ total: 1200, extraTotal: 1200 });
    const removed = await request(app).delete(`/api/days/today/extras/${added.body.extras[0].id}`).set(auth);
    expect(removed.body).toMatchObject({ total: 0, extras: [] });
    expect((await post(auth, '/days/today/confirm')).body.confirmed).toBe(true);
    expect((await post(auth, '/days/today/extras', { name: 'X', amount: 1.5 })).status).toBe(400);
  });

  it('rejects future and wrong dates', async () => {
    const auth = await newUser();
    const tomorrow = addDays(dateKeyIn('Asia/Karachi'), 1);
    expect((await get(auth, '/days/' + tomorrow)).status).toBe(400);
    expect((await post(auth, `/days/${tomorrow}/extras`, { name: 'X', amount: 5 })).status).toBe(400);
    expect((await get(auth, '/days/2026-02-30')).status).toBe(400);
    expect((await get(auth, '/months/2999-01')).status).toBe(400);
  });

  it('adds up a month, newest day first', async () => {
    const auth = await newUser();
    const id = await addItem(auth, milk);
    await addItem(auth, { type: 'monthly', name: 'Rent', amount: 25000 });
    await post(auth, '/days/2026-01-03/skip', { itemId: id });
    await post(auth, '/days/2026-01-04/extras', { name: 'Shoes', amount: 2500 });
    const res = await get(auth, '/months/2026-01');
    expect(res.body.days).toHaveLength(31);
    expect(res.body.days[0].date).toBe('2026-01-31');
    expect(res.body).toMatchObject({ spent: 440 * 30 + 25000 + 2500, notBoughtSaved: 440, extraTotal: 2500 });
  });

  it('puts skips and extras into the summary', async () => {
    const auth = await newUser();
    const id = await addItem(auth, milk, dateKeyIn('Asia/Karachi'));
    await post(auth, '/days/today/skip', { itemId: id });
    await post(auth, '/days/today/extras', { name: 'Medicine', amount: 1000 });
    expect((await get(auth, '/plan/summary')).body).toMatchObject({
      planTotal: 13200,
      spentSoFar: 1000,
      notBoughtThisMonth: 440,
      extrasThisMonth: 1000,
      expectedSaving: 100000 - (13200 - 440 + 1000),
    });
  });

  it('keeps "not bought" today when the amount changes', async () => {
    const auth = await newUser();
    const id = await addItem(auth, milk);
    await post(auth, '/days/today/skip', { itemId: id });
    await request(app).patch('/api/items/' + id).set(auth).send({ amount: 500 });
    expect((await get(auth, '/days/today')).body).toMatchObject({ total: 0, skippedTotal: 500 });
  });

  it("does not let another user read or change my days", async () => {
    const a = await newUser('a@example.com');
    const b = await newUser('b@example.com');
    const id = await addItem(a, milk);
    const extra = (await post(a, '/days/today/extras', { name: 'Mine', amount: 50 })).body.extras[0];
    expect((await get(b, '/days/today')).body).toMatchObject({ items: [], extras: [] });
    expect((await post(b, '/days/today/skip', { itemId: id })).status).toBe(404);
    expect((await request(app).delete(`/api/days/today/extras/${extra.id}`).set(b)).status).toBe(404);
    await request(app).delete(`/api/days/today/skip/${id}`).set(b);
    expect((await get(a, '/days/today')).body.total).toBe(490);
    expect((await request(app).get('/api/days/today')).status).toBe(401);
  });
});
