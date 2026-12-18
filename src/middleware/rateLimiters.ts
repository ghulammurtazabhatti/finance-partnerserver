import { rateLimit } from 'express-rate-limit';

import { parseQuickSale } from '../ai/quickSale';
import { env } from '../config/env';
import { getUserId } from './auth';

export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: { ok: false, error: 'Too many attempts. Please try again in a few minutes.' },
});

export const CHAT_MESSAGES_PER_HOUR = 30;

// Counted per user. Over the limit the app answers with its simple rules.
export const chatLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: CHAT_MESSAGES_PER_HOUR,
  // A shop writes many sales: the ones the rules read never reach the AI
  skip: (req) => req.body?.mode === 'business' && parseQuickSale(String(req.body.message ?? '').slice(0, 500)) !== null,
  keyGenerator: (req) => getUserId(req),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.json({ reply: '', fallback: true });
  },
});

export const VOICE_MESSAGES_PER_HOUR = 20;

export const voiceLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: VOICE_MESSAGES_PER_HOUR,
  keyGenerator: (req) => getUserId(req),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: 'Too many voice messages. Please type for a while.' },
});

export const PHOTOS_PER_HOUR = 20;

export const photoLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: PHOTOS_PER_HOUR,
  keyGenerator: (req) => getUserId(req),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: 'Too many photos. Please type for a while.' },
});
