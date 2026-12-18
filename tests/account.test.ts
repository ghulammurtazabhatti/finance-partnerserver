import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../src/app';
import { User } from '../src/models/User';
import { USER_DATA } from '../src/services/accountService';
import { type Auth, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

const remove = (auth: Auth, password: string) => request(app).delete('/api/me').set(auth).send({ password });

async function withData(email: string) {
  const auth = await newUser(email);
  await post(auth, '/items', { type: 'daily', name: 'Milk', amount: 200 });
  await post(auth, '/goals', { name: 'New PC', target: 50000 });
  await post(auth, '/days/today/extras', { name: 'Medicine', amount: 100 });
  const shop = await post(auth, '/income/sources', { name: 'Shop', kind: 'side' });
  await post(auth, '/income/entries', { sourceId: shop.body.id, date: 'today', amount: 10 });
  const user = await User.findOne({ email });
  // One record in every collection, also those that are hard to make through the app
  for (const data of USER_DATA) await data.collection.insertOne({ userId: user!._id, test: true });
  return { auth, userId: user!._id };
}

const records = async (userId: unknown) =>
  (await Promise.all(USER_DATA.map((data) => data.collection.countDocuments({ userId: userId as mongoose.Types.ObjectId }))))
    .reduce((total, n) => total + n, 0);

describe('deleting an account', () => {
  it('lists every model that holds user data', () => {
    const owned = mongoose.modelNames().filter((name) => mongoose.model(name).schema.path('userId'));
    expect(USER_DATA.map((m) => m.modelName).sort()).toEqual(owned.sort());
  });

  it('removes all of this user, and nothing of another', async () => {
    const a = await withData('a@example.com');
    const b = await withData('b@example.com');
    const kept = await records(b.userId);

    expect((await remove(a.auth, 'wrong-password')).status).toBe(403);
    expect((await remove(a.auth, '')).status).toBe(400);
    expect(await records(a.userId)).toBeGreaterThan(0);

    expect((await remove(a.auth, 'secret123')).status).toBe(200);
    expect(await records(a.userId)).toBe(0);
    expect(await User.countDocuments()).toBe(1);
    expect(await records(b.userId)).toBe(kept);
    // The old login stops working
    expect((await get(a.auth, '/plan/summary')).status).toBe(401);
    expect((await post(a.auth, '/items', { type: 'daily', name: 'X', amount: 1 })).status).toBe(401);
  });

  it('works from the web page, only with the right password', async () => {
    await newUser('a@example.com');
    const submit = (password: string) =>
      request(app).post('/delete-account').type('form').send({ email: 'A@example.com', password });
    expect((await request(app).get('/delete-account')).text).toContain('<form');
    expect((await submit('nope')).status).toBe(403);
    expect(await User.countDocuments()).toBe(1);
    expect((await submit('secret123')).text).toContain('are deleted');
    expect(await User.countDocuments()).toBe(0);
  });

  it('shows the privacy text to anyone', async () => {
    const page = await request(app).get('/privacy');
    expect(page.text).toContain('What we send to the AI');
    expect((await request(app).get('/api/privacy')).body.sections).toHaveLength(4);
  });
});
