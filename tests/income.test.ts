import { describe, expect, it } from 'vitest';

import { IncomeEntry } from '../src/models/IncomeEntry';
import { IncomeSource } from '../src/models/IncomeSource';
import { addMonths } from '../src/services/streak';
import { addDays, dateKeyIn } from '../src/utils/dates';
import { type Auth, del, get, newUser, patch, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

const today = () => dateKeyIn('Asia/Karachi');
const summary = async (auth: Auth) => (await get(auth, '/plan/summary')).body;
const side = async (auth: Auth, name = 'Shop', extra: object = {}) =>
  (await post(auth, '/income/sources', { name, kind: 'side', ...extra })).body.id as string;
const earn = (auth: Auth, sourceId: string, amount: number, date = today()) =>
  post(auth, '/income/entries', { sourceId, date, amount });

describe('income in the plan', () => {
  it('uses fixed income only, when there is no side income', async () => {
    const auth = await newUser('a@example.com', 100000);
    await post(auth, '/income/sources', { name: 'Rent', kind: 'fixed', amount: 15000 });
    expect(await summary(auth)).toMatchObject({
      fixedIncome: 115000,
      sideIncomeThisMonth: 0,
      incomeThisMonth: 115000,
      expectedSaving: 115000,
    });
  });

  it('adds side income recorded this month, not from another month', async () => {
    const auth = await newUser('a@example.com', 100000);
    const shop = await side(auth);
    expect((await summary(auth)).expectedSaving).toBe(100000);
    await earn(auth, shop, 5000);
    await earn(auth, shop, 7000, `${addMonths(today().slice(0, 7), -1)}-10`);
    expect(await summary(auth)).toMatchObject({ sideIncomeThisMonth: 5000, incomeThisMonth: 105000, expectedSaving: 105000 });
  });

  it('averages the last 3 full months, only as information', async () => {
    const auth = await newUser('a@example.com', 100000);
    const shop = await side(auth);
    const month = today().slice(0, 7);
    for (const [back, amount] of [[1, 3000], [2, 3000], [3, 4000], [4, 99000]] as const) {
      await earn(auth, shop, amount, `${addMonths(month, -back)}-15`);
    }
    expect(await summary(auth)).toMatchObject({ sideIncomeAvg3: 3333, expectedSaving: 100000 });
  });

  it('shows income on its day, not in the spent total', async () => {
    const auth = await newUser('a@example.com', 100000);
    await earn(auth, await side(auth), 5000);
    const day = (await get(auth, '/days/today')).body;
    expect(day).toMatchObject({ total: 0, incomeTotal: 5000, incomes: [{ sourceName: 'Shop', amount: 5000 }] });
    const month = (await get(auth, '/months/' + today().slice(0, 7))).body;
    expect(month).toMatchObject({ spent: 0, incomeTotal: 5000 });
  });
});

describe('sources and entries', () => {
  it('deletes a source without entries, stops one with entries', async () => {
    const auth = await newUser('a@example.com', 0);
    const used = await side(auth, 'Shop');
    const unused = await side(auth, 'Tuition');
    await earn(auth, used, 100);
    expect((await del(auth, '/income/sources/' + used)).body).toEqual({ stopped: true });
    expect((await del(auth, '/income/sources/' + unused)).body).toEqual({ stopped: false });
    expect((await get(auth, '/income/sources')).body).toMatchObject({ sources: [], sideIncomeThisMonth: 100 });
    expect((await earn(auth, used, 5)).status).toBe(404);
    expect(await IncomeSource.countDocuments()).toBe(1);
  });

  it('refuses future dates, decimals and entries on fixed income', async () => {
    const auth = await newUser('a@example.com', 1000);
    const shop = await side(auth);
    const salary = (await IncomeSource.findOne({ kind: 'fixed' }))!.id;
    expect((await earn(auth, shop, 5, addDays(today(), 1))).status).toBe(400);
    expect((await earn(auth, shop, 1.5)).status).toBe(400);
    expect((await earn(auth, salary, 5)).status).toBe(400);
    expect((await post(auth, '/income/sources', { name: 'X', kind: 'fixed' })).status).toBe(400);
  });

  it('asks each night until there is an entry or "nothing today"', async () => {
    const auth = await newUser('a@example.com', 0);
    const shop = await side(auth, 'Shop', { askNightly: true });
    const stall = await side(auth, 'Stall', { askNightly: true });
    await side(auth, 'Quiet');
    const asked = async () => (await get(auth, '/days/today')).body.askIncome.map((a: { name: string }) => a.name);
    expect(await asked()).toEqual(['Shop', 'Stall']);
    await earn(auth, shop, 10);
    await post(auth, '/income/nothing-today', { sourceId: stall });
    expect(await asked()).toEqual([]);
  });

  it('gives business owners "My business" and changes the salary source', async () => {
    const auth = await newUser('a@example.com', 1000);
    await patch(auth, '/me/profile', { salary: 2000 });
    await patch(auth, '/me/profile', { userType: 'business' });
    await patch(auth, '/me/profile', { userType: 'business' });
    const { sources } = (await get(auth, '/income/sources')).body;
    expect(sources).toMatchObject([
      { name: 'Salary', kind: 'fixed', amount: 2000 },
      { name: 'My business', kind: 'side', askNightly: true },
    ]);
    expect(sources).toHaveLength(2);
  });

  it('keeps income private', async () => {
    const a = await newUser('a@example.com');
    const b = await newUser('b@example.com', 0);
    const shop = await side(a);
    const entry = (await earn(a, shop, 50)).body;
    expect((await get(b, '/income/sources')).body.sources).toEqual([]);
    expect((await get(b, '/income/entries?month=' + today().slice(0, 7))).body.entries).toEqual([]);
    expect((await earn(b, shop, 5)).status).toBe(404);
    expect((await patch(b, '/income/sources/' + shop, { name: 'Mine' })).status).toBe(404);
    expect((await del(b, '/income/entries/' + entry.id)).status).toBe(404);
    expect(await IncomeEntry.countDocuments()).toBe(1);
    expect((await get({ Authorization: '' }, '/income/sources')).status).toBe(401);
  });
});
