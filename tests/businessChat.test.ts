import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseQuickSale } from '../src/ai/quickSale';
import { type Auth, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

// Gemini is always faked: no real calls, no cost
const ai = vi.hoisted(() => ({ generate: vi.fn(), on: true }));
vi.mock('../src/ai/geminiClient', () => ({ AI_TIMEOUT_MS: 15_000, aiAvailable: () => ai.on, generate: ai.generate }));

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
const aiCalls = (name: string, args: object = {}) => ai.generate.mockResolvedValueOnce(answer('', [{ name, args }]));
const say = async (auth: Auth, message: string, mode = 'business') => (await post(auth, '/chat', { message, mode })).body;
const yes = async (auth: Auth, reply: { pendingAction: { id: string } }) =>
  (await post(auth, `/chat/actions/${reply.pendingAction.id}/confirm`)).body;
const dash = async (auth: Auth) => (await get(auth, '/business/dashboard')).body;

async function shop() {
  const auth = await newUser();
  await post(auth, '/business/setup', { name: 'Ali Dairy', type: 'milk', openingInvestment: 500000 });
  return auth;
}
const product = (auth: Auth, name: string, price?: number) => post(auth, '/business/products', { name, unit: 'kg', price });

describe('clear sale sentences', () => {
  it('are read by the rules', () => {
    expect(parseQuickSale('1 kg doodh becha')).toMatchObject({ qty: 1, productName: 'doodh' });
    expect(parseQuickSale('2 kilo')).toMatchObject({ qty: 2, productName: '' });
    expect(parseQuickSale('2kg')).toMatchObject({ qty: 2 });
    expect(parseQuickSale('aadha kilo dahi')).toMatchObject({ qty: 0.5, productName: 'dahi' });
    expect(parseQuickSale('doodh 250 gram becha.')).toMatchObject({ qty: 0.25, productName: 'doodh' });
    expect(parseQuickSale('kal dedh litre doodh bika')).toMatchObject({ qty: 1.5, date: 'yesterday' });
    expect(parseQuickSale('aaj 15000 ki sale hui')).toEqual({ total: 15000, date: 'today' });
    expect(parseQuickSale('15 hazar sale')).toEqual({ total: 15000, date: 'today' });
  });

  it('other sentences are left for the AI', () => {
    for (const message of [
      'gawala se 40 kilo doodh 6000 ka liya',
      'hamari doodh ka rate 200 rupay kilo hai',
      'doodh ka rate 200 kilo',
      'aaj ki sale kitni hui?',
      'dukan se 30 hazar ghar le gaya',
      '6000',
      '40 kilo doodh liya',
      '2 kilo doodh kharab',
    ]) {
      expect(parseQuickSale(message)).toBeNull();
    }
  });
});

describe('business chat', () => {
  it('rate, then sales with the maths on the card', async () => {
    const auth = await shop();
    aiCalls('set_product_rate', { productName: 'doodh', unit: 'kg', price: 200 });
    const rate = await say(auth, 'doodh ka rate 200 kilo');
    expect(rate.pendingAction.summary).toBe('New product Doodh at Rs 200 per kg. Add it?');
    await yes(auth, rate);

    const one = await say(auth, '1 kg doodh becha');
    expect(one.pendingAction.summary).toBe('1 kg Doodh x Rs 200 = Rs 200. Add sale?');
    await yes(auth, one);
    const two = await say(auth, '2 kilo');
    expect(two.pendingAction.summary).toBe('2 kg Doodh x Rs 200 = Rs 400. Add sale?');
    expect((await yes(auth, two)).reply).toBe("Sale added: Rs 400. Today's sales: Rs 600.");

    expect(ai.generate).toHaveBeenCalledTimes(1); // only the rate needed the AI
    expect(await dash(auth)).toMatchObject({ todaySales: 600, todayCount: 2 });
  });

  it('asks for the rate, and never turns an unknown product into another one', async () => {
    const auth = await shop();
    await product(auth, 'Milk');
    expect((await say(auth, '1 kilo doodh')).reply).toBe('What is the rate of Milk per kg?');
    expect((await say(auth, 'aadha kilo dahi')).reply).toContain('I could not find "dahi"');
    await product(auth, 'Yogurt', 300);
    expect((await say(auth, '2 kilo')).reply).toBe('Which product: Milk or Yogurt?');
  });

  it('expense, transfer and total-only sale; works for sales without the AI', async () => {
    const auth = await shop();
    aiCalls('add_business_expense', { name: 'Milk from gawala', category: 'stock', amount: 6000, date: 'today' });
    await yes(auth, await say(auth, 'gawala se 40 kilo doodh 6000 ka liya'));
    aiCalls('transfer_to_home', { amount: 10000 });
    const moved = await yes(auth, await say(auth, 'dukan se 10 hazar ghar le gaya'));
    expect(moved.reply).toBe('Done. Rs 10,000 moved to Home.');

    ai.on = false;
    await yes(auth, await say(auth, 'aaj 15000 ki sale hui'));
    expect((await say(auth, 'bijli ka bill 500')).reply).toContain('I did not understand');
    expect(await dash(auth)).toMatchObject({ todaySales: 15000, monthExpenses: 6000, cashInHand: 499000 });
    expect((await get(auth, '/income/sources')).body.sideIncomeThisMonth).toBe(10000);
  });

  it('keeps the two chats apart and sends only the short business context', async () => {
    const auth = await shop();
    await product(auth, 'Milk', 200);
    ai.generate.mockResolvedValueOnce(answer('Home answer'));
    await say(auth, 'home question', 'home');
    ai.generate.mockResolvedValueOnce(answer('Business answer'));
    await say(auth, 'business question');

    const sent = ai.generate.mock.calls[1][0];
    expect(JSON.stringify(sent.contents)).not.toContain('home question');
    expect(sent.tools.map((t: { name: string }) => t.name)).not.toContain('add_extra');
    expect(sent.system).toContain('"businessName":"Ali Dairy"');
    expect(sent.system).not.toContain('"planItems"');

    const texts = async (mode: string) =>
      (await get(auth, `/chat/history?mode=${mode}`)).body.messages.map((m: { text: string }) => m.text);
    expect(await texts('home')).toEqual(['home question', 'Home answer']);
    expect(await texts('business')).toEqual(['business question', 'Business answer']);
  });

  it('refuses a home tool in the business chat, and helps a user with no business', async () => {
    const auth = await shop();
    ai.generate.mockResolvedValueOnce(answer('OK', [{ name: 'add_extra', args: { date: 'today', name: 'x', amount: 5 } }]));
    ai.generate.mockResolvedValueOnce(answer('I cannot do that here.'));
    expect((await say(auth, 'x')).pendingAction).toBeUndefined();

    const other = await newUser('b@example.com');
    expect((await say(other, '2 kilo')).reply).toContain('Start a business');
  });

  it('can set up a business from the home chat', async () => {
    const auth = await newUser();
    aiCalls('setup_business', { name: 'Noor Store', type: 'kiryana', openingInvestment: 500000 });
    const card = await say(auth, 'meri kiryana dukan hai', 'home');
    expect(card.pendingAction.summary).toBe('Start your business "Noor Store" (kiryana store) with Rs 500,000?');
    const done = await yes(auth, card);
    expect(done.reply).not.toContain('expected saving');
    expect((await dash(auth)).cashInHand).toBe(500000);
  });
});
