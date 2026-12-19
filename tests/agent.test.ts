import { beforeEach, describe, expect, it, vi } from 'vitest';

import { matchByName } from '../src/ai/match';
import { env } from '../src/config/env';
import { ChatMessage } from '../src/models/ChatMessage';
import { PendingAction } from '../src/models/PendingAction';
import { type Auth, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

// Gemini is always faked: no real calls, no cost
const ai = vi.hoisted(() => ({ generate: vi.fn(), on: true }));
vi.mock('../src/ai/geminiClient', () => ({ AI_TIMEOUT_MS: 15_000, aiAvailable: () => ai.on, generate: ai.generate }));

useTestDb();

beforeEach(() => {
  ai.generate.mockReset();
  ai.on = true;
  env.ALLOW_MONTH_END_ANY_DAY = false;
});

const answer = (text: string, calls: object[] = []) => ({
  text,
  calls,
  content: { role: 'model', parts: [] },
  promptTokens: 1,
  outputTokens: 1,
});
const aiCalls = (name: string, args: object = {}) => ai.generate.mockResolvedValueOnce(answer('', [{ name, args }]));
const say = async (auth: Auth, message: string) => (await post(auth, '/chat', { message })).body;
const confirm = (auth: Auth, id: string) => post(auth, `/chat/actions/${id}/confirm`);

async function userWithData(email?: string) {
  const auth = await newUser(email);
  await post(auth, '/items', { type: 'daily', name: 'Milk', amount: 200 });
  await post(auth, '/items', { type: 'daily', name: 'Vegetables', amount: 300 });
  await post(auth, '/goals', { name: 'New PC', target: 50000 });
  await post(auth, '/goals', { name: 'Computer chair', target: 30000 });
  return auth;
}

describe('name matching', () => {
  const list = [{ name: 'Milk' }, { name: 'Bus / rickshaw fare' }, { name: 'PC upgrade' }, { name: 'PC table' }];
  it('finds one, none or many', () => {
    expect(matchByName('doodh', list)).toEqual({ found: list[0] });
    expect(matchByName('rickshaw', list)).toEqual({ found: list[1] });
    expect(matchByName('car', list)).toEqual({ none: true });
    expect(matchByName('pc', list)).toEqual({ many: [list[2], list[3]] });
  });
});

describe('savings', () => {
  it('proposes a withdrawal, asking for a goal when needed', async () => {
    const auth = await userWithData();
    await post(auth, '/goals', { name: 'Umrah', target: 90000, startSaved: 20000 });
    aiCalls('withdraw_savings', { amount: 10000, reason: 'emergency' });
    expect((await say(auth, 'x')).reply).toContain('Which goal should it come from: Umrah (Rs 20,000)');
    aiCalls('withdraw_savings', { amount: 10000, goalName: 'umrah' });
    expect((await say(auth, 'x')).reply).toBe('What is the Rs 10,000 for?');
    aiCalls('withdraw_savings', { amount: 10000, goalName: 'umrah', reason: 'emergency' });
    const { pendingAction } = await say(auth, 'emergency ke liye 10 hazar nikale');
    expect(pendingAction.summary).toBe('Take Rs 10,000 from Umrah for "emergency"?');
    expect((await get(auth, '/savings/summary')).body.totalSavings).toBe(20000);
    expect((await confirm(auth, pendingAction.id)).body.reply).toContain('Total savings is now Rs 10,000');
    expect((await get(auth, '/savings/summary')).body.totalSavings).toBe(10000);
  });

  it('reads the savings back to the AI', async () => {
    const auth = await userWithData();
    aiCalls('show_savings');
    ai.generate.mockResolvedValueOnce(answer('You have saved Rs 0.'));
    expect((await say(auth, 'meri total bachat kitni hai?')).reply).toBe('You have saved Rs 0.');
    const sent = JSON.stringify(ai.generate.mock.calls[1][0].contents);
    expect(sent).toContain('totalSavings');
  });
});

describe('income', () => {
  const addSide = (auth: Auth, name: string) => post(auth, '/income/sources', { name, kind: 'side' });

  it('records side income after Yes, matching "dukan" to Shop', async () => {
    const auth = await userWithData();
    await addSide(auth, 'Shop');
    await addSide(auth, 'Tuition');
    aiCalls('add_side_income', { sourceName: 'dukan', date: 'today', amount: 5000 });
    const body = await say(auth, 'aaj dukan se 5000 kamaye');
    expect(body.pendingAction.summary).toBe('Record Rs 5,000 income from Shop today?');
    expect((await get(auth, '/plan/summary')).body.sideIncomeThisMonth).toBe(0);
    await confirm(auth, body.pendingAction.id);
    expect((await get(auth, '/plan/summary')).body).toMatchObject({ sideIncomeThisMonth: 5000, incomeThisMonth: 105000 });
  });

  it('asks which source when it is not clear', async () => {
    const auth = await userWithData();
    await addSide(auth, 'Shop');
    await addSide(auth, 'Tuition');
    for (const sourceName of [undefined, 'side business', 'freelance']) {
      aiCalls('add_side_income', { sourceName, date: 'today', amount: 100 });
      const body = await say(auth, 'I earned 100');
      expect(body.pendingAction).toBeUndefined();
      expect(body.reply).toContain('Shop');
      expect(body.reply).toContain('Tuition');
    }
  });

  it('uses the only side source when none is named', async () => {
    const auth = await userWithData();
    await addSide(auth, 'Shop');
    aiCalls('add_side_income', { sourceName: 'side business', date: 'today', amount: 8000 });
    expect((await say(auth, 'x')).pendingAction.summary).toContain('from Shop');
  });

  it('adds a source, and needs an amount for fixed income', async () => {
    const auth = await userWithData();
    aiCalls('add_income_source', { name: 'Rent', kind: 'fixed' });
    expect((await say(auth, 'x')).reply).toContain('every month');
    aiCalls('add_income_source', { name: 'Rent', kind: 'fixed', amount: 15000 });
    await confirm(auth, (await say(auth, 'x')).pendingAction.id);
    expect((await get(auth, '/plan/summary')).body.fixedIncome).toBe(115000);
  });

  it('reads income back to the AI and sends source names without ids', async () => {
    const auth = await userWithData();
    await addSide(auth, 'Shop');
    aiCalls('show_income');
    ai.generate.mockResolvedValueOnce(answer('Here is your income.'));
    expect((await say(auth, 'show my income')).reply).toBe('Here is your income.');
    const { system } = ai.generate.mock.calls[0][0];
    expect(system).toContain('"incomeSources":[{"name":"Salary","kind":"fixed"},{"name":"Shop","kind":"side"}]');
  });
});

describe('each tool proposes, and confirm runs the service', () => {
  const cases: [string, object, string, (auth: Auth) => Promise<void>][] = [
    ['skip_daily_item', { date: 'today', itemName: 'doodh' }, 'Mark Milk (Rs 200) as NOT bought today?', async (a) => {
      expect((await get(a, '/days/today')).body.skippedTotal).toBe(200);
    }],
    ['add_extra', { date: 'today', name: 'Medicine', amount: 1200 }, 'Medicine, Rs 1,200', async (a) => {
      expect((await get(a, '/days/today')).body.extraTotal).toBe(1200);
    }],
    ['add_plan_item', { type: 'monthly', name: 'School van', amount: 4000 }, 'to your monthly plan', async (a) => {
      expect((await get(a, '/items')).body.items.map((i: { name: string }) => i.name)).toContain('School van');
    }],
    ['remove_plan_item', { itemName: 'sabzi' }, 'Remove Vegetables', async (a) => {
      expect((await get(a, '/items')).body.items).toHaveLength(1);
    }],
    ['confirm_day', { date: 'today' }, 'Total Rs 500', async (a) => {
      expect((await get(a, '/days/today')).body.confirmed).toBe(true);
    }],
    ['add_goal', { name: 'Bike', target: 120000 }, 'target Rs 120,000', async (a) => {
      expect((await get(a, '/goals')).body.goals).toHaveLength(3);
    }],
    ['set_salary', { amount: 150000 }, 'Rs 150,000', async (a) => {
      expect((await get(a, '/plan/summary')).body.fixedIncome).toBe(150000);
    }],
  ];

  it.each(cases)('%s', async (tool, args, summary, check) => {
    const auth = await userWithData();
    aiCalls(tool, args);
    const body = await say(auth, 'something');
    expect(body.pendingAction.summary).toContain(summary);
    expect(await PendingAction.findById(body.pendingAction.id)).toMatchObject({ type: tool, status: 'pending' });
    const done = await confirm(auth, body.pendingAction.id);
    expect(done.status).toBe(200);
    expect(done.body.summary).toHaveProperty('expectedSaving');
    await check(auth);
  });

  it('unskip_daily_item', async () => {
    const auth = await userWithData();
    aiCalls('skip_daily_item', { date: 'today', itemName: 'milk' });
    await confirm(auth, (await say(auth, 'x')).pendingAction.id);
    aiCalls('unskip_daily_item', { date: 'today', itemName: 'milk' });
    await confirm(auth, (await say(auth, 'x')).pendingAction.id);
    expect((await get(auth, '/days/today')).body.skippedTotal).toBe(0);
  });

  it('split_month_end: the server divides, then closes the month', async () => {
    const auth = await userWithData();
    env.ALLOW_MONTH_END_ANY_DAY = true;
    aiCalls('split_month_end', { amount: 20000, splits: [{ goalName: 'PC' }, { goalName: 'chair' }] });
    const body = await say(auth, 'half half');
    expect(body.pendingAction.summary).toContain('• New PC: Rs 10,000\n• Computer chair: Rs 10,000');
    expect((await confirm(auth, body.pendingAction.id)).body.reply).toContain('New PC: now 20%');
    expect((await get(auth, '/goals')).body.totalSaved).toBe(20000);
  });

  it('start_month_end only opens the app steps', async () => {
    const auth = await userWithData();
    aiCalls('start_month_end');
    expect(await say(auth, 'month end')).toMatchObject({ startMonthEnd: true });
    expect(await PendingAction.countDocuments()).toBe(0);
  });

  it.each([
    ['show_day', { date: 'today' }, 'Milk'],
    ['show_month', {}, 'expectedSaving'],
    ['show_goals', {}, 'New PC'],
  ])('%s reads at once and lets the AI answer', async (tool, args, expected) => {
    const auth = await userWithData();
    aiCalls(tool, args);
    ai.generate.mockResolvedValueOnce(answer('Here it is'));
    const body = await say(auth, 'show');
    expect(body.reply).toBe('Here it is');
    expect(body.pendingAction).toBeUndefined();
    expect(JSON.stringify(ai.generate.mock.calls[1][0].contents.at(-1))).toContain(expected);
  });
});

describe('asking back', () => {
  it('asks when the item is unknown, the date is in the future or the amount is bad', async () => {
    const auth = await userWithData();
    for (const [tool, args] of [
      ['skip_daily_item', { date: 'today', itemName: 'car' }],
      ['add_extra', { date: '2999-01-01', name: 'X', amount: 5 }],
      ['add_extra', { date: 'today', name: 'X', amount: 1.5 }],
      ['split_month_end', { amount: 100, splits: [{ goalName: 'PC' }] }],
    ] as const) {
      aiCalls(tool, args);
      const body = await say(auth, 'x');
      expect(body.reply).toBeTruthy();
      expect(body.pendingAction).toBeUndefined();
    }
    expect(await PendingAction.countDocuments()).toBe(0);
  });
});

describe('safety', () => {
  async function proposal(auth: Auth) {
    aiCalls('add_extra', { date: 'today', name: 'Tea', amount: 50 });
    return (await say(auth, 'x')).pendingAction.id as string;
  }
  const extras = async (auth: Auth) => (await get(auth, '/days/today')).body.extraTotal;

  it('saves nothing before Yes, and only once', async () => {
    const auth = await userWithData();
    const id = await proposal(auth);
    expect(await extras(auth)).toBe(0);
    const results = await Promise.all([confirm(auth, id), confirm(auth, id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await extras(auth)).toBe(50);
  });

  it('refuses expired, cancelled, replaced and other users', async () => {
    const auth = await userWithData();
    const id = await proposal(auth);
    expect((await confirm(await newUser('b@example.com'), id)).status).toBe(404);
    await PendingAction.updateOne({ _id: id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await confirm(auth, id)).status).toBe(410);

    const second = await proposal(auth);
    expect((await post(auth, `/chat/actions/${second}/cancel`)).status).toBe(200);
    expect((await confirm(auth, second)).status).toBe(409);

    const third = await proposal(auth);
    await proposal(auth); // a newer card replaces it
    expect((await confirm(auth, third)).status).toBe(409);
    expect(await extras(auth)).toBe(0);
  });

  it('falls back when Gemini fails or AI is off', async () => {
    const auth = await userWithData();
    ai.generate.mockRejectedValueOnce(new Error('quota'));
    expect(await say(auth, 'hello')).toEqual({ reply: '', fallback: true });
    ai.on = false;
    expect(await say(auth, 'hello')).toEqual({ reply: '', fallback: true });
    expect(ai.generate).toHaveBeenCalledTimes(1);
  });

  it('stops after 30 messages in an hour, and limits the length', async () => {
    const auth = await userWithData();
    ai.generate.mockResolvedValue(answer('ok'));
    expect((await post(auth, '/chat', { message: 'x'.repeat(3001) })).status).toBe(400);
    for (let i = 1; i < 30; i++) await say(auth, 'hi');
    expect(await say(auth, 'hi')).toEqual({ reply: '', fallback: true });
    expect(ai.generate).toHaveBeenCalledTimes(29);
  });

  it('never sends the email, password or IDs to Gemini', async () => {
    const auth = await userWithData('secret-person@example.com');
    ai.generate.mockResolvedValue(answer('ok'));
    await say(auth, 'hi');
    await say(auth, 'again');
    const sent = JSON.stringify(ai.generate.mock.calls);
    expect(sent).toContain('Milk');
    expect(sent).not.toContain('secret-person');
    expect(sent).not.toContain('secret123');
    expect(sent).not.toContain('passwordHash');
    expect(sent).not.toMatch(/[a-f0-9]{24}/);
  });

  it('keeps a private history', async () => {
    const auth = await userWithData();
    ai.generate.mockResolvedValue(answer('Salam'));
    await say(auth, 'hello');
    expect((await get(auth, '/chat/history')).body.messages.map((m: { text: string }) => m.text)).toEqual(['hello', 'Salam']);
    expect((await get(await newUser('b@example.com'), '/chat/history')).body.messages).toEqual([]);
    expect(await ChatMessage.countDocuments()).toBe(2);
  });
});
