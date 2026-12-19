import { beforeEach, describe, expect, it, vi } from 'vitest';

import { looksLikeList, parseProductList } from '../src/services/listParser';
import { type Auth, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

// Gemini is always faked: no real calls, no cost
const ai = vi.hoisted(() => ({ generate: vi.fn(), on: true }));
vi.mock('../src/ai/geminiClient', () => ({ AI_TIMEOUT_MS: 30_000, aiAvailable: () => ai.on, generate: ai.generate }));

useTestDb();

beforeEach(() => {
  ai.generate.mockReset();
  ai.on = true;
});

const answer = (text: string, calls: object[] = []) => ({
  text,
  calls,
  content: { role: 'model', parts: [] },
  promptTokens: 1,
  outputTokens: 1,
});
const aiCalls = (...calls: [string, object][]) =>
  ai.generate.mockResolvedValueOnce(answer('', calls.map(([name, args]) => ({ name, args }))));
const say = async (auth: Auth, message: string, mode = 'business') => (await post(auth, '/chat', { message, mode })).body;
const confirm = (auth: Auth, reply: { pendingAction: { id: string } }, body: object = {}) =>
  post(auth, `/chat/actions/${reply.pendingAction.id}/confirm`, body);
const products = async (auth: Auth) =>
  (await get(auth, '/business/products')).body.products as { name: string; unit: string; rate: number }[];

async function shop() {
  const auth = await newUser();
  await post(auth, '/business/setup', { name: 'Ali Store', type: 'kiryana', openingInvestment: 100000 });
  return auth;
}
const LIST = 'ye items add karo: cheeni 160 kilo, chawal 320 kilo, doodh pack 280, anday 380 darjan, sabun 120';

describe('the list parser', () => {
  it('reads names, prices and units', () => {
    expect(parseProductList(LIST)).toEqual([
      { name: 'cheeni', price: 160, unit: 'kg' },
      { name: 'chawal', price: 320, unit: 'kg' },
      { name: 'doodh', price: 280, unit: 'pack' },
      { name: 'anday', price: 380, unit: 'dozen' },
      { name: 'sabun', price: 120, unit: undefined },
    ]);
  });

  it('reads one item per line, Urdu names and digits, and "1,200"', () => {
    expect(parseProductList('1. چینی ۱۶۰ کلو\n2. گھی: Rs 1,200 کلو\n- tea 250g 300')).toEqual([
      { name: 'چینی', price: 160, unit: 'kg' },
      { name: 'گھی', price: 1200, unit: 'kg' },
      { name: 'tea g', price: undefined, unit: undefined },
    ]);
    expect(looksLikeList('cheeni 160\nchawal 320')).toBe(true);
    expect(looksLikeList('aaj ki sale kitni hui')).toBe(false);
    expect(looksLikeList('bijli ka bill 500')).toBe(false);
  });
});

describe('many items at once', () => {
  it('a list makes one card; one Yes saves all of it', async () => {
    const auth = await shop();
    const items = Array.from({ length: 24 }, (_, i) => ({ name: `item ${String.fromCharCode(97 + i)}`, unit: 'kg', price: 100 + i }));
    aiCalls(['add_products', { items }]);
    const card = await say(auth, 'list');
    expect(card.pendingAction.summary).toBe('Add these 24 products?');
    expect(card.list.rows).toHaveLength(24);
    expect(await products(auth)).toHaveLength(0);
    expect((await confirm(auth, card)).body.reply).toBe('Done. Saved 24 items.');
    expect(await products(auth)).toHaveLength(24);
  });

  it('asks one question about items without a price, and uses "piece" for a missing unit', async () => {
    const auth = await shop();
    aiCalls(['add_products', { items: [{ name: 'sabun', price: 120 }, { name: 'atta' }, { name: 'tel' }] }]);
    const card = await say(auth, 'list');
    expect(card.reply).toBe('What is the price of Atta and Tel?');
    expect(card.list.rows).toEqual([expect.objectContaining({ name: 'Sabun', unit: 'piece', amount: 120 })]);
  });

  it('warns about an existing product, and takes unticked and edited rows', async () => {
    const auth = await shop();
    await post(auth, '/business/products', { name: 'Cheeni', unit: 'kg', price: 150 });
    ai.on = false;
    const card = await say(auth, LIST);
    expect(card.list.rows[0].warning).toBe('Cheeni already exists at Rs 150: update to Rs 160?');
    await confirm(auth, card, {
      rows: [
        { index: 1, include: false },
        { index: 4, include: true, name: 'Sabun Lux', unit: 'pack', amount: 130 },
      ],
    });
    const saved = await products(auth);
    expect(saved.map((p) => `${p.name} ${p.rate} ${p.unit}`)).toEqual([
      'Cheeni 160 kg',
      'Doodh 280 pack',
      'Anday 380 dozen',
      'Sabun Lux 130 pack',
    ]);
  });

  it('saves nothing when one row fails, and the card can be used again', async () => {
    const auth = await shop();
    aiCalls(['add_products', { items: [{ name: 'a1', price: 10 }, { name: 'b1', price: 20 }] }]);
    const card = await say(auth, 'list');
    const clash = { rows: [{ index: 1, include: true, name: 'A1' }] };
    const failed = await confirm(auth, card, clash);
    expect(failed.status).toBe(400);
    expect(failed.body.error).toContain('Nothing was saved');
    expect(await products(auth)).toHaveLength(0);
    expect((await confirm(auth, card)).status).toBe(200);
    expect(await products(auth)).toHaveLength(2);
    expect((await confirm(auth, card)).status).toBe(409);
  });

  it('puts different tools on one card', async () => {
    const auth = await shop();
    await post(auth, '/business/products', { name: 'Milk', unit: 'kg', price: 200 });
    aiCalls(
      ['add_sales', { items: [{ qty: 2, date: 'today' }, { total: 500, date: 'today' }] }],
      ['add_business_expense', { name: 'Bill', category: 'bills', amount: 300, date: 'today' }],
      ['transfer_to_home', { amount: 1000 }],
    );
    const card = await say(auth, 'x');
    expect(card.list.rows.map((r: { text: string }) => r.text)).toEqual([
      '2 kg Milk x Rs 200 = Rs 400',
      'Add a sale of Rs 500 today',
      'Add a business expense today: Bill (bills), Rs 300',
      'Move Rs 1,000 from Ali Store to Home? It is added to your home income',
    ]);
    await confirm(auth, card, { rows: [{ index: 0, include: true, qty: 3 }] });
    expect((await get(auth, '/business/dashboard')).body).toMatchObject({
      todaySales: 1100,
      monthExpenses: 300,
      cashInHand: 100000 + 1100 - 300 - 1000,
    });
    expect((await get(auth, '/income/sources')).body.sideIncomeThisMonth).toBe(1000);
  });

  it('works in the home chat too', async () => {
    const auth = await shop();
    aiCalls(['add_extra', { date: 'today', name: 'Medicine', amount: 100 }], ['add_goal', { name: 'Bike', target: 50000 }]);
    const card = await say(auth, 'x', 'home');
    expect(card.list.rows).toHaveLength(2);
    expect((await confirm(auth, card)).body.reply).toContain('Saved 2 items');
    expect((await get(auth, '/goals')).body.goals).toHaveLength(1);
  });

  it('refuses more than 50, and "Add many" uses the same card', async () => {
    const auth = await shop();
    const text = Array.from({ length: 51 }, (_, i) => `item${i} ${i + 1}`).join('\n');
    expect((await post(auth, '/business/products/preview', { text })).body.reply).toContain('at most 50');
    const card = (await post(auth, '/business/products/preview', { text: 'cheeni 160 kilo\nchawal 320 kilo' })).body;
    expect(card.list.rows).toHaveLength(2);
    await confirm(auth, card);
    expect(await products(auth)).toHaveLength(2);
  });
});
