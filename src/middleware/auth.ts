import type { RequestHandler } from 'express';

import { User } from '../models/User';
import { verifyToken } from '../services/authService';
import { ApiError } from '../utils/ApiError';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// Reads "Authorization: Bearer <token>" and puts the user id on req.userId.
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(ApiError.unauthorized('Login required'));
  const userId = verifyToken(header.slice(7));
  if (!userId) return next(ApiError.unauthorized('Invalid or expired token'));
  // A deleted account's token must not work any more
  if (!(await User.exists({ _id: userId }))) return next(ApiError.unauthorized('Account not found'));
  req.userId = userId;
  next();
};

// For controllers behind requireAuth
export function getUserId(req: { userId?: string }): string {
  if (!req.userId) throw ApiError.unauthorized('Login required');
  return req.userId;
}
