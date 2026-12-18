import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../src/app';
import { ExpenseItem } from '../src/models/ExpenseItem';
import { isActiveOn } from '../src/services/itemHistory';
import { addDays, dateKeyIn, isDateKey } from '../src/utils/dates';
import { useTestDb } from './helpers/db';

useTestDb();

const today = () => dateKeyIn('Asia/Karachi');
const yesterday = () => addDays(today(), -1);

async function userWithItem(amount = 440) {
  const reg = await request(app).post('/api/auth/register').send({ name: 'U', email: 'h@example.com', password: 'secret123' });
  const auth = { Authorization: 'Bearer ' + reg.body.token };
  const res = await request(app).post('/api/items').set(auth).send({ type: 'daily', name: 'Milk', amount });
  return { auth, id: res.body.item.id as string, item: res.body.item };
}

// Pretend the item was made some days ago
const backdate = (id: string) => ExpenseItem.updateOne({ _id: id }, { activeFrom: addDays(today(), -10) });

describe('item dates', () => {
  it('uses the user time zone for the date', () => {
    expect(dateKeyIn('Asia/Karachi', new Date('2026-03-01T20:00:00Z'))).toBe('2026-03-02');
    expect(isDateKey('2026-02-30')).toBe(false);
  });

  it('checks activeFrom and activeTo', () => {
    const item = { active: false, activeFrom: '2026-03-05', activeTo: '2026-03-07' };
    expect(['2026-03-04', '2026-03-05', '2026-03-07', '2026-03-08'].map((d) => isActiveOn(item, d, 'Asia/Karachi'))).toEqual([false, true, true, false]);
    const old = { active: true, createdAt: new Date('2026-03-05T06:00:00Z') };
    expect(isActiveOn(old, '2026-03-05', 'Asia/Karachi')).toBe(true);
    expect(isActiveOn(old, '2026-03-04', 'Asia/Karachi')).toBe(false);
  });

  it('a new item starts today', async () => {
    const { item } = await userWithItem();
    expect(item).toMatchObject({ activeFrom: today(), activeTo: null });
  });

  it('delete keeps an old item as history', async () => {
    const { auth, id } = await userWithItem();
    await backdate(id);
    expect((await request(app).delete('/api/items/' + id).set(auth)).status).toBe(200);
    expect(await ExpenseItem.findById(id)).toMatchObject({ active: false, activeTo: yesterday() });
    expect((await request(app).get('/api/items').set(auth)).body.items).toHaveLength(0);
    expect((await request(app).get('/api/plan/summary').set(auth)).body.dailyTotal).toBe(0);
  });

  it('delete removes an item made today', async () => {
    const { auth, id } = await userWithItem();
    await request(app).delete('/api/items/' + id).set(auth);
    expect(await ExpenseItem.countDocuments()).toBe(0);
  });

  it('turning an item off keeps it', async () => {
    const { auth, id } = await userWithItem();
    await backdate(id);
    const res = await request(app).patch('/api/items/' + id).set(auth).send({ active: false });
    expect(res.body.item).toMatchObject({ active: false, activeTo: yesterday() });
    expect(await ExpenseItem.countDocuments()).toBe(1);
  });

  it('a new amount counts from today only', async () => {
    const { auth, id } = await userWithItem();
    await backdate(id);
    const res = await request(app).patch('/api/items/' + id).set(auth).send({ amount: 500 });
    expect(res.body.item).toMatchObject({ amount: 500, activeFrom: today(), activeTo: null });
    expect(res.body.item.id).not.toBe(id);
    expect(await ExpenseItem.findById(id)).toMatchObject({ amount: 440, activeTo: yesterday() });
  });

  it('bulk replace ends old items and keeps them', async () => {
    const { auth, id } = await userWithItem();
    await backdate(id);
    await request(app).post('/api/items/bulk').set(auth).send({ type: 'daily', items: [{ name: 'Eggs', amount: 200 }] });
    expect(await ExpenseItem.countDocuments()).toBe(2);
    expect((await request(app).get('/api/items').set(auth)).body.items).toHaveLength(1);
  });
});
