import { rateLimit } from 'express-rate-limit';

import { env } from '../config/env';

export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: { ok: false, error: 'Too many attempts. Please try again in a few minutes.' },
});
