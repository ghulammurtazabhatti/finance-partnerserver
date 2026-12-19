import { beforeEach, describe, expect, it, vi } from 'vitest';

import { phoneMasker } from '../src/ai/phones';
import { parseCustomerList } from '../src/services/listParser';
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
const say = async (auth: Auth, message: string) => (await post(auth, '/chat', { message, mode: 'business' })).body;
const confirm = (auth: Auth, reply: { pendingAction: { id: string } }, body: object = {}) =>
  post(auth, `/chat/actions/${reply.pendingAction.id}/confirm`, body);
const customers = async (auth: Auth) => (await get(auth, '/business/customers')).body;
// Everything that was sent to the fake Gemini
const sent = () => JSON.stringify(ai.generate.mock.calls.map(([input]) => [input.system, input.contents]));

async function shop() {
  const auth = await newUser();
  await post(auth, '/business/setup', { name: 'Ali Dairy', type: 'milk', openingInvestment: 1000 });
  await post(auth, '/business/products', { name: 'Doodh', unit: 'kg', price: 200 });
  return auth;
}

describe('hiding phone numbers', () => {
  it('hides every way of writing one, and puts it back', () => {
    for (const number of ['03001234567', '0300-1234567', '0300 123 4567', '+92 300 1234567', '923001234567', '3001234567', '030012345678', '0300123456', '021-34567890', '۰۳۰۰۱۲۳۴۵۶۷']) {
      const { mask } = phoneMasker();
      expect(mask(`Ali ${number} hai`)).toBe('Ali [PHONE_1] hai');
    }
    const { mask, unmask } = phoneMasker();
    const text = mask('A 03001234567 roz 2 kilo, B 0311-7654321, A 03001234567 5 tareekh');
    expect(text).toBe('A [PHONE_1] roz 2 kilo, B [PHONE_2], A [PHONE_1] 5 tareekh');
    expect(unmask({ items: [{ phone: '[PHONE_2]' }] })).toEqual({ items: [{ phone: '0311-7654321' }] });
    expect(mask('cheeni 160 kilo, Rs 150000 on 2026-12-09')).toBe('cheeni 160 kilo, Rs 150000 on 2026-12-09');
  });

  it('reads a pasted customer list without the AI', () => {
    expect(parseCustomerList('1. Mustafa 0300-1234567\nAli Khan: +92 311 7654321\nhello')).toEqual([
      { name: 'Mustafa', phone: '0300-1234567' },
      { name: 'Ali Khan', phone: '+92 311 7654321' },
    ]);
  });
});

describe('customers in the chat', () => {
  it('adds one with a daily order; Gemini never sees the number, also later', async () => {
    const auth = await shop();
    aiCalls(['add_customer', { name: 'Mustafa', phone: '[PHONE_1]', dueDay: 5, regular: [{ productName: 'doodh', qty: 2 }] }]);
    const card = await say(auth, 'naya customer Mustafa 03001234567, roz 2 kilo doodh, 5 tareekh ko payment');
    expect(card.pendingAction.summary).toBe('New customer Mustafa, +923001234567, 2 kg Doodh daily, pays on day 5. Add?');
    expect((await confirm(auth, card)).status).toBe(200);
    expect((await customers(auth)).customers[0]).toMatchObject({ phone: '+923001234567', regularText: '2 kg Doodh', owed: 400 });

    aiCalls(['customer_skip_day', { customerName: 'Mustafa', productName: 'doodh', date: 'today' }]);
    const skip = await say(auth, 'Mustafa ne aaj doodh nahi liya');
    expect(skip.pendingAction.summary).toBe('Mustafa did not take 2 kg Doodh today. Save this?');
    await confirm(auth, skip);
    expect((await customers(auth)).customers[0].owed).toBe(0);

    aiCalls(['customer_extra', { customerName: 'Mustafa', qty: 1, date: 'today' }]);
    await confirm(auth, await say(auth, 'Mustafa ko aaj 1 kilo extra diya'));
    expect((await customers(auth)).customers[0].owed).toBe(200);

    expect(sent()).not.toMatch(/3001234567/);
    expect(sent()).toContain('[PHONE_1]');
  });

  it('pays monthly unless the user said cash', async () => {
    const auth = await shop();
    aiCalls(['add_customer', { name: 'Sara', phone: '[PHONE_1]', paymentType: 'cash' }]);
    expect((await say(auth, 'naya customer Sara 03001234567')).pendingAction.summary).toContain('pays on day 5');
    aiCalls(['add_customer', { name: 'Sara', phone: '[PHONE_1]', paymentType: 'cash' }]);
    expect((await say(auth, 'Sara 03001234567 cash wali')).pendingAction.summary).toContain('pays cash');
  });

  it('adds ten from a list with one Yes; a taken number is left out', async () => {
    const auth = await shop();
    await post(auth, '/business/customers', { name: 'Old', phone: '03000000000' });
    const lines = Array.from({ length: 10 }, (_, i) => `Customer ${String.fromCharCode(65 + i)} 0300000000${i}`);
    aiCalls(['add_customers', { items: lines.map((_, i) => ({ name: `Customer ${String.fromCharCode(65 + i)}`, phone: `[PHONE_${i + 1}]` })) }]);
    const card = await say(auth, lines.join('\n'));
    expect(card.pendingAction.summary).toBe('Add these 10 customers?');
    expect(card.list.rows[0]).toMatchObject({ checked: false, warning: 'Old already has this number' });
    expect((await confirm(auth, card)).body.reply).toBe('Done. Saved 9 items.');
    expect((await customers(auth)).total).toBe(10);
    expect(sent()).not.toMatch(/0300000000/);
  });

  it('works without the AI for a pasted list, also in "Add many"', async () => {
    const auth = await shop();
    ai.on = false;
    const list = 'Mustafa 03001234567\nSara 03111234567';
    expect((await say(auth, list)).pendingAction.summary).toBe('Add these 2 customers?');
    const preview = (await post(auth, '/business/customers/preview', { text: list })).body;
    expect(preview.list.rows).toHaveLength(2);
    await confirm(auth, preview);
    expect((await customers(auth)).total).toBe(2);
  });

  it('answers "how many" without phone numbers', async () => {
    const auth = await shop();
    await post(auth, '/business/customers', { name: 'Mustafa', phone: '03001234567' });
    aiCalls(['show_customers', {}], ['show_customer', { customerName: 'mustafa' }]);
    ai.generate.mockResolvedValueOnce(answer('You have 1 customer.'));
    expect((await say(auth, 'kitne customers hain?')).reply).toBe('You have 1 customer.');
    expect(sent()).toContain('"customers":1');
    expect(sent()).not.toMatch(/3001234567/);
  });
});
