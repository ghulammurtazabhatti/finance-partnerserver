import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      ok: false,
      error: err.issues[0]?.message ?? 'Validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ ok: false, error: err.message, details: err.details });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ ok: false, error: 'Invalid JSON' });
    return;
  }
  logger.error(err);
  res.status(500).json({
    ok: false,
    error: env.NODE_ENV === 'production' ? 'Server error' : String(err?.message ?? err),
  });
};
