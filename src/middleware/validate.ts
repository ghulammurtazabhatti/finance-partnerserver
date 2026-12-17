import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

// Checks req.body with a zod schema. Bad input goes to the error handler (400).
export const validate =
  (schema: ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) return next(result.error);
    req.body = result.data;
    next();
  };
