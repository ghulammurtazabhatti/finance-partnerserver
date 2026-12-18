import fs from 'node:fs';

import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NEEDS_AI, NOT_HEARD } from '../src/ai/voiceService';
import { app } from '../src/app';
import { ChatMessage } from '../src/models/ChatMessage';
import { PendingAction } from '../src/models/PendingAction';
import { type Auth, get, newUser, post } from './helpers/api';
import { useTestDb } from './helpers/db';

// Gemini is always faked: no real calls
const ai = vi.hoisted(() => ({ generate: vi.fn(), hear: vi.fn(), on: true }));
vi.mock('../src/ai/geminiClient', () => ({
  AI_TIMEOUT_MS: 15_000,
  aiAvailable: () => ai.on,
  generate: ai.generate,
  generateFromAudio: ai.hear,
}));

useTestDb();

const heard = (text: string) => ({ text, promptTokens: 1, outputTokens: 1 });
const proposes = { text: '', calls: [{ name: 'add_extra', args: { date: 'today', name: 'Tea', amount: 50 } }], promptTokens: 1, outputTokens: 1 };

beforeEach(() => {
  ai.on = true;
  ai.generate.mockReset().mockResolvedValue(proposes);
  ai.hear.mockReset().mockResolvedValue(heard('aaj 50 ki chai'));
});

const AUDIO = Buffer.from('pretend-audio-bytes-'.repeat(20));
const send = (auth: Auth, { audio = AUDIO, type = 'audio/m4a', fields = {} as Record<string, string> } = {}) =>
  request(app).post('/api/chat/voice').set(auth).field(fields).attach('audio', audio, { filename: 'v.m4a', contentType: type });

describe('voice upload rules', () => {
  it('rejects no file, a too big file, a wrong type and a missing or wrong token', async () => {
    const auth = await newUser();
    expect((await post(auth, '/chat/voice')).status).toBe(400);
    expect((await send(auth, { audio: Buffer.alloc(2 * 1024 * 1024 + 1) })).status).toBe(413);
    expect((await send(auth, { type: 'image/png' })).status).toBe(415);
    expect((await request(app).post('/api/chat/voice')).status).toBe(401);
    expect((await request(app).post('/api/chat/voice').set({ Authorization: 'Bearer wrong' })).status).toBe(401);
    expect(ai.hear).not.toHaveBeenCalled();
  });

  it('stops after 20 voice messages in an hour', async () => {
    const auth = await newUser();
    ai.hear.mockResolvedValue(heard(''));
    for (let i = 0; i < 20; i++) expect((await send(auth)).status).toBe(200);
    expect((await send(auth)).status).toBe(429);
  });
});

describe('voice flow', () => {
  it('sends the transcript to the agent and saves it as a voice message', async () => {
    const auth = await newUser();
    const res = await send(auth);
    expect(res.body).toMatchObject({ transcript: 'aaj 50 ki chai', pendingAction: { summary: expect.stringContaining('Tea, Rs 50') } });
    expect(ai.hear.mock.calls[0][2]).toBe('audio/m4a');
    expect(JSON.stringify(ai.generate.mock.calls[0][0].contents)).toContain('aaj 50 ki chai');
    const history = (await get(auth, '/chat/history')).body.messages;
    expect(history[0]).toMatchObject({ text: 'aaj 50 ki chai', voice: true, role: 'user' });
  });

  it("keeps another user's card and history private", async () => {
    const a = await newUser('a@example.com');
    const b = await newUser('b@example.com');
    const id = (await send(a)).body.pendingAction.id;
    expect((await post(b, `/chat/actions/${id}/confirm`)).status).toBe(404);
    expect((await get(b, '/chat/history')).body.messages).toEqual([]);
  });

  it('does not call the agent when nothing was heard', async () => {
    const auth = await newUser();
    ai.hear.mockResolvedValue(heard('  ""  '));
    expect((await send(auth)).body).toEqual({ transcript: '', reply: NOT_HEARD });
    expect(ai.generate).not.toHaveBeenCalled();
    expect(await ChatMessage.countDocuments()).toBe(0);
  });

  it('only turns speech into text for a short answer', async () => {
    const auth = await newUser();
    const res = await send(auth, { fields: { transcribeOnly: 'true' } });
    expect(res.body).toEqual({ transcript: 'aaj 50 ki chai', reply: '' });
    expect(ai.generate).not.toHaveBeenCalled();
    expect(await PendingAction.countDocuments()).toBe(0);
  });

  it('gives a clear answer when the AI is off or fails', async () => {
    const auth = await newUser();
    ai.hear.mockRejectedValueOnce(new Error('quota'));
    expect((await send(auth)).body).toEqual({ transcript: '', reply: NEEDS_AI });
    ai.on = false;
    expect((await send(auth)).body).toEqual({ transcript: '', reply: NEEDS_AI });

    // Heard, but the agent fails: the app gets the words for its simple rules
    ai.on = true;
    ai.generate.mockRejectedValueOnce(new Error('timeout'));
    expect((await send(auth)).body).toEqual({ transcript: 'aaj 50 ki chai', reply: '', fallback: true });
    expect((await ChatMessage.findOne())?.voice).toBe(true);
  });

  it('never writes the audio to disk or the database', async () => {
    const auth = await newUser();
    const spies = [
      vi.spyOn(fs, 'createWriteStream'),
      vi.spyOn(fs, 'writeFile'),
      vi.spyOn(fs, 'writeFileSync'),
      vi.spyOn(fs.promises, 'writeFile'),
      vi.spyOn(fs.promises, 'open'),
    ];
    expect((await send(auth)).status).toBe(200);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
    const saved = JSON.stringify([await ChatMessage.find().lean(), await PendingAction.find().lean()]);
    expect(saved).not.toContain('pretend-audio');
    expect(saved).not.toContain(AUDIO.toString('base64').slice(0, 40));
  });
});
