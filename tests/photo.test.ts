import fs from 'node:fs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { app } from '../src/app';
import { ChatMessage } from '../src/models/ChatMessage';
import { PendingAction } from '../src/models/PendingAction';
import { type Auth, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

// Gemini is always faked: no real calls, no cost
const ai = vi.hoisted(() => ({ image: vi.fn(), on: true }));
vi.mock('../src/ai/geminiClient', () => ({
  AI_TIMEOUT_MS: 15_000,
  aiAvailable: () => ai.on,
  generate: vi.fn(),
  generateFromImage: ai.image,
}));

useTestDb();

// A fixed day, so "this month" and the due days mean the same on every run
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
});
afterAll(() => {
  vi.useRealTimers();
});
beforeEach(() => {
  ai.image.mockReset();
  ai.on = true;
});

const RECEIPT = {
  kind: 'receipt',
  merchant: 'Imtiaz Supermarket',
  date: '2026-12-12',
  total: 4350,
  currency: 'PKR',
  items: [{ name: 'Rice', amount: 1800 }],
  billType: null,
  dueDate: null,
  confidence: 'high',
};
const BILL = {
  ...RECEIPT,
  kind: 'utility_bill',
  merchant: 'K-Electric',
  total: 7820,
  items: [],
  billType: 'electricity',
  dueDate: '2026-12-24',
};

const reads = (value: object | string) =>
  ai.image.mockResolvedValueOnce({
    text: typeof value === 'string' ? value : JSON.stringify(value),
    promptTokens: 1,
    outputTokens: 1,
  });

const PHOTO = Buffer.from('not-a-real-jpeg');
const send = (auth: Auth, contentType = 'image/jpeg', data = PHOTO) =>
  request(app).post('/api/chat/photo').set(auth).attach('image', data, { filename: 'p.jpg', contentType });
const confirm = (auth: Auth, id: string, edits?: object) => post(auth, `/chat/actions/${id}/confirm`, edits);
const extras = async (auth: Auth, date: string) => (await get(auth, '/days/' + date)).body.extras;
const bills = async (auth: Auth) =>
  (await get(auth, '/items')).body.items.filter((i: { type: string }) => i.type === 'monthly');
const addBill = (auth: Auth, dueDay: number) =>
  post(auth, '/items', { type: 'monthly', name: 'Electricity bill', amount: 6000, dueDay });

describe('the upload', () => {
  it('needs a login', async () => {
    expect((await request(app).post('/api/chat/photo')).status).toBe(401);
    expect((await send({ Authorization: 'Bearer wrong' })).status).toBe(401);
  });

  it('refuses another type, a big file and no file', async () => {
    const auth = await newUser();
    expect((await send(auth, 'application/pdf')).status).toBe(415);
    expect((await send(auth, 'image/jpeg', Buffer.alloc(4 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await request(app).post('/api/chat/photo').set(auth)).status).toBe(400);
    expect(ai.image).not.toHaveBeenCalled();
  });

  it('never writes the photo to disk or the database', async () => {
    const auth = await newUser();
    const writes = [
      vi.spyOn(fs, 'createWriteStream'),
      vi.spyOn(fs, 'writeFile'),
      vi.spyOn(fs, 'writeFileSync'),
      vi.spyOn(fs.promises, 'writeFile'),
    ];
    reads(RECEIPT);
    await send(auth);
    writes.forEach((write) => expect(write).not.toHaveBeenCalled());
    vi.restoreAllMocks();
    const stored = JSON.stringify([await ChatMessage.find().lean(), await PendingAction.find().lean()]);
    expect(stored).not.toContain(PHOTO.toString());
    expect(stored).not.toContain(PHOTO.toString('base64'));
  });
});

describe('a receipt', () => {
  it('proposes an extra on the receipt day, saved only after Yes', async () => {
    const auth = await newUser();
    reads(RECEIPT);
    const { body } = await send(auth);
    expect(body.pendingAction.summary).toBe('Add extra: Imtiaz Supermarket Rs 4,350 on 12 Dec?');
    expect(body.card).toMatchObject({ name: 'Imtiaz Supermarket', amount: 4350, date: '2026-12-12', canRename: true });
    expect(await extras(auth, '2026-12-12')).toEqual([]);
    await confirm(auth, body.pendingAction.id);
    expect(await extras(auth, '2026-12-12')).toMatchObject([{ name: 'Imtiaz Supermarket', amount: 4350 }]);
  });

  it.each(['2026-11-30', '2026-12-20', '12/12/2026', null])('uses today for the date %s', async (date) => {
    const auth = await newUser();
    reads({ ...RECEIPT, date });
    expect((await send(auth)).body.card.date).toBe('2026-12-15');
  });

  it('warns when it looks already added', async () => {
    const auth = await newUser();
    await post(auth, '/days/2026-12-12/extras', { name: 'Imtiaz', amount: 4350 });
    reads(RECEIPT);
    expect((await send(auth)).body.pendingAction.summary).toContain('already added');
    reads({ ...RECEIPT, merchant: 'Metro' });
    expect((await send(auth)).body.pendingAction.summary).not.toContain('already added');
  });

  it('saves the changed values, and checks them again', async () => {
    const auth = await newUser();
    reads(RECEIPT);
    const { id } = (await send(auth)).body.pendingAction;
    expect((await confirm(auth, id, { amount: -5 })).status).toBe(400);
    expect((await confirm(auth, id, { amount: 1.5 })).status).toBe(400);
    expect((await confirm(auth, id, { date: '2026-12-16' })).status).toBe(400);
    // A refused change does not use up the card
    expect((await confirm(auth, id, { name: 'Groceries', amount: 4000, date: '2026-12-10' })).status).toBe(200);
    expect(await extras(auth, '2026-12-10')).toMatchObject([{ name: 'Groceries', amount: 4000 }]);
  });

  it("cannot be confirmed with another user's token", async () => {
    const a = await newUser('a@example.com');
    const b = await newUser('b@example.com');
    reads(RECEIPT);
    const { id } = (await send(a)).body.pendingAction;
    expect((await confirm(b, id, { amount: 1 })).status).toBe(404);
    expect(await extras(b, '2026-12-12')).toEqual([]);
    expect((await confirm(a, id)).status).toBe(200);
  });
});

describe('a utility bill', () => {
  it('updates the monthly bill and its due day', async () => {
    const auth = await newUser();
    await addBill(auth, 20);
    reads(BILL);
    const { body } = await send(auth);
    expect(body.pendingAction.summary).toBe(
      'Your Electricity bill is Rs 7,820, due on 24 Dec. Update your monthly plan?',
    );
    expect(body.card.canRename).toBe(false);
    await confirm(auth, body.pendingAction.id);
    expect(await bills(auth)).toMatchObject([{ name: 'Electricity bill', amount: 7820, dueDay: 24 }]);
  });

  it('keeps the old day when that day has passed, so the bill is counted once', async () => {
    const auth = await newUser();
    vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
    await addBill(auth, 10);
    vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
    reads(BILL);
    const reply = await confirm(auth, (await send(auth)).body.pendingAction.id);
    expect(reply.body.reply).toContain('stays on day 10');
    expect(await bills(auth)).toMatchObject([{ amount: 7820, dueDay: 10 }]);
    const month = (await get(auth, '/months/2026-12')).body;
    expect(month.spent).toBe(6000);
    expect(reply.body.summary.monthlyTotal).toBe(7820);
  });

  it('offers to add a bill that is not in the plan', async () => {
    const auth = await newUser();
    reads(BILL);
    const { body } = await send(auth);
    expect(body.pendingAction.summary).toContain('Add it as a monthly item?');
    await confirm(auth, body.pendingAction.id);
    expect(await bills(auth)).toMatchObject([{ name: 'Electricity bill', amount: 7820, dueDay: 24 }]);
  });
});

describe('no action', () => {
  it.each([
    ['an unreadable photo', { ...RECEIPT, kind: 'unreadable', total: null }, 'could not read'],
    ['another picture', { ...RECEIPT, kind: 'other' }, 'could not read'],
    ['a missing total', { ...RECEIPT, total: null }, 'could not read'],
    ['low confidence', { ...RECEIPT, confidence: 'low' }, 'could not read'],
    ['another currency', { ...RECEIPT, currency: 'USD' }, 'not in rupees'],
    ['a broken answer', 'not json', 'could not read'],
  ])('for %s', async (_case, value, message) => {
    const auth = await newUser();
    reads(value);
    const { body } = await send(auth);
    expect(body.reply).toContain(message);
    expect(body.pendingAction).toBeUndefined();
    expect(await PendingAction.countDocuments()).toBe(0);
  });

  it('when the AI is off or fails', async () => {
    const auth = await newUser();
    ai.image.mockRejectedValueOnce(Object.assign(new Error('quota'), { status: 429 }));
    expect((await send(auth)).body.reply).toBe('Photo reading needs the AI. Please type the amount.');
    ai.on = false;
    expect((await send(auth)).body.reply).toBe('Photo reading needs the AI. Please type the amount.');
    expect(ai.image).toHaveBeenCalledTimes(1);
  });
});
