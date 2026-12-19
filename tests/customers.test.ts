import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizePhone } from '../src/utils/phone';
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

const shop = async (email = 'u@example.com') => {
  const auth = await newUser(email);
  await post(auth, '/business/setup', { name: 'Ali Dairy', type: 'milk', openingInvestment: 1000 });
  const milk = (await post(auth, '/business/products', { name: 'Milk', unit: 'kg', price: 200 })).body.id as string;
  return { auth, milk };
};
const add = (auth: Auth, body: object = {}) =>
  post(auth, '/business/customers', { name: 'Mustafa', phone: '03001234567', ...body });
const list = async (auth: Auth, query = '') => (await get(auth, '/business/customers' + query)).body;
const one = async (auth: Auth, id: string) => (await get(auth, '/business/customers/' + id)).body;
const dash = async (auth: Auth) => (await get(auth, '/business/dashboard')).body;

describe('phone numbers', () => {
  it('accepts the usual ways of writing a mobile number', () => {
    for (const text of ['03001234567', '0300-1234567', '3001234567', '+92 300 1234567', '923001234567', '00923001234567', '۰۳۰۰۱۲۳۴۵۶۷']) {
      expect(normalizePhone(text)).toBe('+923001234567');
    }
    for (const text of ['0300123456', '030012345678', '02134567890', '1234567890', 'abc', '']) {
      expect(normalizePhone(text)).toBeNull();
    }
  });
});

describe('customers', () => {
  it('saves the standard number and warns about a duplicate', async () => {
    const { auth } = await shop();
    expect((await add(auth, { phone: '0300-1234567' })).status).toBe(201);
    const again = await add(auth, { name: 'Ali', phone: '+923001234567' });
    expect(again.status).toBe(409);
    expect(again.body.error).toContain('Mustafa already has this number');
    expect((await add(auth, { phone: '12345' })).status).toBe(400);
    const body = await list(auth);
    expect(body).toMatchObject({ total: 1, active: 1, totalOwed: 0 });
    expect(body.customers[0]).toMatchObject({ phone: '+923001234567', startDate: '2026-12-10', dueDay: 5, paymentType: 'monthly' });
  });

  it('adds the daily order by itself, with skip, extra and changed days', async () => {
    const { auth, milk } = await shop();
    const id = (await add(auth, { startDate: '2026-12-01', regular: [{ productId: milk, qty: 2 }] })).body.id;
    expect((await list(auth)).customers[0]).toMatchObject({ regularText: '2 kg Milk', monthAmount: 4000, owed: 4000 });

    await post(auth, `/business/customers/${id}/days/2026-12-05/skip`);
    await post(auth, `/business/customers/${id}/days/2026-12-06/extra`, { productId: milk, qty: 1 });
    await post(auth, `/business/customers/${id}/days/2026-12-07/qty`, { productId: milk, qty: 3 });
    const body = await one(auth, id);
    // 10 days x 400, minus one day, plus 1 kg extra, plus 1 kg more on the 7th
    expect(body.customer).toMatchObject({ monthAmount: 4000, owed: 4000, monthQty: [{ name: 'Milk', unit: 'kg', qty: 20 }] });
    expect(body.days).toHaveLength(10);
    expect(body.days.find((d: any) => d.date === '2026-12-05')).toMatchObject({ skipped: true, total: 0 });
    expect(body.days.find((d: any) => d.date === '2026-12-06').total).toBe(600);

    await post(auth, `/business/customers/${id}/days/2026-12-05/skip`, { skipped: false });
    await del(auth, `/business/customers/${id}/days/2026-12-06/extra`);
    expect((await one(auth, id)).customer.monthAmount).toBe(4200);
  });

  it('uses the rate of each day, and old days never change', async () => {
    const { auth, milk } = await shop();
    const id = (await add(auth, { regular: [{ productId: milk, qty: 2 }] })).body.id; // from the 10th
    at('2026-12-12');
    await post(auth, `/business/products/${milk}/rate`, { price: 250 });
    expect((await list(auth)).customers[0].monthAmount).toBe(400 + 400 + 500);

    at('2026-12-13');
    await patch(auth, `/business/customers/${id}`, { regular: [{ productId: milk, qty: 1 }] });
    expect((await list(auth)).customers[0].monthAmount).toBe(1300 + 250);

    at('2026-12-14');
    await del(auth, `/business/customers/${id}`);
    expect((await list(auth)).customers).toHaveLength(0);
    expect((await list(auth, '?active=all')).customers[0]).toMatchObject({ active: false, owed: 1550, regularText: '' });

    at('2026-12-16');
    await patch(auth, `/business/customers/${id}`, { active: true });
    expect((await list(auth)).customers[0]).toMatchObject({ regularText: '1 kg Milk', owed: 1800 });
  });

  it('counts deliveries in sales: monthly is owed, cash is in hand', async () => {
    const { auth, milk } = await shop();
    await add(auth, { regular: [{ productId: milk, qty: 2 }] });
    await add(auth, { name: 'Sara', phone: '03111234567', paymentType: 'cash', regular: [{ productId: milk, qty: 1 }] });
    expect(await dash(auth)).toMatchObject({
      todaySales: 600, monthSales: 600, cashInHand: 1200, creditOwed: 400, customers: 2, activeCustomers: 2,
    });
    const sales = (await get(auth, '/business/sales')).body;
    expect(sales).toMatchObject({ total: 600, count: 2 });
    expect(sales.sales[0]).toMatchObject({ createdBy: 'delivery', canDelete: false });
  });

  it('a sale to a monthly customer is on credit', async () => {
    const { auth, milk } = await shop();
    const id = (await add(auth)).body.id;
    await post(auth, '/business/sales', { productId: milk, qty: 1, customerId: id });
    expect(await dash(auth)).toMatchObject({ todaySales: 200, cashInHand: 1000, creditOwed: 200 });
    expect((await list(auth)).customers[0]).toMatchObject({ owed: 200, monthAmount: 200 });
  });

  it('a product someone gets daily cannot be removed', async () => {
    const { auth, milk } = await shop();
    await add(auth, { regular: [{ productId: milk, qty: 2 }] });
    expect((await del(auth, `/business/products/${milk}`)).status).toBe(400);
  });

  it('adds many at once, and searches and sorts them', async () => {
    const { auth } = await shop();
    const res = await post(auth, '/business/customers/bulk', {
      items: [
        { name: 'Zed', phone: '03000000001' },
        { name: 'Amir', phone: '03000000002' },
        { name: 'Copy', phone: '03000000002' },
      ],
    });
    expect(res.body).toMatchObject({ created: 2, skipped: [{ name: 'Copy' }] });
    expect((await list(auth)).customers.map((c: any) => c.name)).toEqual(['Amir', 'Zed']);
    expect((await list(auth, '?search=ze')).customers).toHaveLength(1);
    expect((await list(auth, '?search=0300-0000002')).customers[0].name).toBe('Amir');
  });

  it('nobody else can see or change them', async () => {
    const { auth, milk } = await shop();
    const id = (await add(auth)).body.id;
    const other = await shop('b@example.com');
    expect((await list(other.auth)).total).toBe(0);
    expect((await get(other.auth, `/business/customers/${id}`)).status).toBe(404);
    expect((await patch(other.auth, `/business/customers/${id}`, { name: 'X' })).status).toBe(404);
    expect((await post(other.auth, `/business/customers/${id}/days/2026-12-10/skip`)).status).toBe(404);
    expect((await add(other.auth, { regular: [{ productId: milk, qty: 1 }] })).status).toBe(404);
    expect((await add(other.auth)).status).toBe(201); // the same number in another business is fine
    expect((await list(auth)).customers[0].name).toBe('Mustafa');
  });
});
