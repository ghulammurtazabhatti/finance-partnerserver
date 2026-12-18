import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { saleTotal, rateOn } from '../src/services/salesService';
import { type Auth, del, get, newUser, patch, post } from './helpers/api';
import { useTestDb } from './helpers/db';

useTestDb();

const at = (date: string) => vi.setSystemTime(new Date(date + 'T09:00:00Z'));
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
beforeEach(() => at('2026-12-10'));
afterAll(() => {
  vi.useRealTimers();
});

const shop = async (auth: Auth) =>
  post(auth, '/business/setup', { name: 'Ali Dairy', type: 'milk', openingInvestment: 500000 });
const milk = async (auth: Auth, price = 200) =>
  (await post(auth, '/business/products', { name: 'Milk', unit: 'kg', price })).body.id as string;
const sell = (auth: Auth, body: object) => post(auth, '/business/sales', body);
const dash = async (auth: Auth) => (await get(auth, '/business/dashboard')).body;

describe('the maths', () => {
  it('qty x rate in whole rupees, also for half kg and grams', () => {
    expect(saleTotal(1, 200)).toBe(200);
    expect(saleTotal(1.5, 200)).toBe(300);
    expect(saleTotal(0.25, 190)).toBe(48); // 47.5 rounds up
    expect(saleTotal(0.35, 190)).toBe(67); // 66.5 rounds up
  });

  it('uses the rate that had started on that day', () => {
    const rates = [{ price: 220, from: '2026-12-10' }, { price: 200, from: '2026-12-01' }];
    expect(rateOn(rates, '2026-12-09')).toBe(200);
    expect(rateOn(rates, '2026-12-10')).toBe(220);
    expect(rateOn(rates, '2026-11-01')).toBe(200);
    expect(rateOn([], '2026-12-10')).toBeNull();
  });
});

describe('business', () => {
  it('needs setup first, and only one business', async () => {
    const auth = await newUser();
    expect((await get(auth, '/business/setup')).body).toEqual({ business: null });
    expect((await get(auth, '/business/dashboard')).status).toBe(404);
    expect((await shop(auth)).status).toBe(201);
    expect((await shop(auth)).status).toBe(409);
    expect((await patch(auth, '/business/setup', { name: 'Ali Milk' })).body.business).toMatchObject({
      name: 'Ali Milk',
      openingInvestment: 500000,
    });
  });

  it('a rate change keeps old sales; half kg; total-only sale', async () => {
    const auth = await newUser();
    await shop(auth);
    const id = await milk(auth);
    expect((await sell(auth, { productId: id, qty: 1 })).body).toMatchObject({ total: 200, unitPrice: 200 });
    at('2026-12-11');
    await post(auth, `/business/products/${id}/rate`, { price: 220 });
    expect((await sell(auth, { productId: id, qty: 0.5 })).body.total).toBe(110);
    expect((await sell(auth, { productId: id, qty: 1, date: '2026-12-10' })).body.total).toBe(200);
    expect((await sell(auth, { total: 15000 })).body).toMatchObject({ total: 15000, productId: null });
    const old = (await get(auth, '/business/sales?date=2026-12-10')).body;
    expect(old).toMatchObject({ total: 400, count: 2 });
    expect((await get(auth, '/business/sales?month=2026-12')).body.total).toBe(15510);
  });

  it('refuses the future, a sale without price, and an empty sale', async () => {
    const auth = await newUser();
    await shop(auth);
    const bread = (await post(auth, '/business/products', { name: 'Bread', unit: 'piece' })).body.id;
    expect((await sell(auth, { total: 10, date: '2026-12-11' })).status).toBe(400);
    expect((await sell(auth, { productId: bread, qty: 1 })).body.error).toMatch(/Set a rate/);
    expect((await sell(auth, {})).status).toBe(400);
    expect((await post(auth, '/business/expenses', { name: 'x', category: 'rent', amount: 1, date: '2027-01-01' })).status).toBe(400);
  });

  it('removing a sold product hides it and keeps history', async () => {
    const auth = await newUser();
    await shop(auth);
    const id = await milk(auth);
    await sell(auth, { productId: id, qty: 1 });
    await del(auth, `/business/products/${id}`);
    expect((await get(auth, '/business/products')).body.products).toEqual([]);
    expect((await dash(auth)).salesByProduct[0]).toMatchObject({ name: 'Milk', total: 200 });
  });

  it('only sales written today can be deleted', async () => {
    const auth = await newUser();
    await shop(auth);
    const first = (await sell(auth, { total: 500 })).body;
    at('2026-12-11');
    expect((await del(auth, `/business/sales/${first.id}`)).status).toBe(400);
    const yesterday = (await sell(auth, { total: 90, date: '2026-12-10' })).body;
    expect(yesterday.canDelete).toBe(true);
    expect((await del(auth, `/business/sales/${yesterday.id}`)).status).toBe(200);
  });

  it('profit, cash in hand, and a transfer that creates Home income', async () => {
    const auth = await newUser();
    await shop(auth);
    const id = await milk(auth);
    await sell(auth, { productId: id, qty: 1 });
    await sell(auth, { productId: id, qty: 2 });
    await post(auth, '/business/expenses', { name: 'Milk from gawala', category: 'stock', amount: 6000 });
    expect((await post(auth, '/business/transfers', { amount: 10000 })).status).toBe(201);

    expect(await dash(auth)).toMatchObject({
      todaySales: 600,
      todayCount: 2,
      monthSales: 600,
      monthExpenses: 6000,
      monthProfit: -5400,
      cashInHand: 500000 + 600 - 6000 - 10000,
      salesByProduct: [{ name: 'Milk', unit: 'kg', qty: 3, total: 600 }],
    });
    const income = (await get(auth, '/income/sources')).body;
    expect(income.sideIncomeThisMonth).toBe(10000);
    expect(income.sources.find((s: { name: string }) => s.name === 'Ali Dairy')).toMatchObject({
      linked: true,
      monthTotal: 10000,
    });
  });

  it('a linked source takes money only from transfers; deleting a transfer removes both', async () => {
    const auth = await newUser();
    await shop(auth);
    const transfer = (await post(auth, '/business/transfers', { amount: 3000 })).body;
    const source = (await get(auth, '/income/sources')).body.sources.find((s: { linked: boolean }) => s.linked);
    const entry = (await get(auth, '/income/entries?month=2026-12')).body.entries[0];

    expect((await post(auth, '/income/entries', { sourceId: source.id, date: 'today', amount: 5 })).status).toBe(400);
    expect((await del(auth, `/income/entries/${entry.id}`)).status).toBe(400);
    expect((await del(auth, `/income/sources/${source.id}`)).status).toBe(400);

    expect((await del(auth, `/business/transfers/${transfer.id}`)).status).toBe(200);
    expect((await get(auth, '/income/entries?month=2026-12')).body.total).toBe(0);
  });

  it('links the old "My business" source and keeps its history', async () => {
    const auth = await newUser();
    await patch(auth, '/me/profile', { userType: 'business' });
    const old = (await get(auth, '/income/sources')).body.sources.find((s: { name: string }) => s.name === 'My business');
    await post(auth, '/income/entries', { sourceId: old.id, date: 'today', amount: 700 });
    await shop(auth);
    await post(auth, '/business/transfers', { amount: 300 });
    await patch(auth, '/me/profile', { userType: 'business' });

    const sources = (await get(auth, '/income/sources')).body.sources.filter((s: { kind: string }) => s.kind === 'side');
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({ id: old.id, name: 'Ali Dairy', monthTotal: 1000, askNightly: false });
  });

  it('other users see and change nothing', async () => {
    const auth = await newUser('a@example.com');
    await shop(auth);
    const id = await milk(auth);
    const sale = (await sell(auth, { total: 500 })).body;
    const expense = (await post(auth, '/business/expenses', { name: 'Rent', category: 'rent', amount: 100 })).body;
    const transfer = (await post(auth, '/business/transfers', { amount: 50 })).body;

    const other = await newUser('b@example.com');
    expect((await get(other, '/business/dashboard')).status).toBe(404);
    await post(other, '/business/setup', { name: 'B', type: 'other', openingInvestment: 0 });
    expect((await get(other, '/business/products')).body.products).toEqual([]);
    expect((await sell(other, { productId: id, qty: 1 })).status).toBe(404);
    expect((await del(other, `/business/sales/${sale.id}`)).status).toBe(404);
    expect((await del(other, `/business/expenses/${expense.id}`)).status).toBe(404);
    expect((await del(other, `/business/transfers/${transfer.id}`)).status).toBe(404);
    expect((await dash(other)).cashInHand).toBe(0);
    expect((await dash(auth)).cashInHand).toBe(500000 + 500 - 100 - 50);
  });
});
