import { Router } from 'express';

import * as profile from '../controllers/profile.controller';
import { requireAuth } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimiters';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { deleteAccountSchema, updateProfileSchema } from '../validators/profile.validator';

export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.delete('/', authLimiter, validate(deleteAccountSchema), asyncHandler(profile.deleteAccount));
meRouter.patch('/profile', validate(updateProfileSchema), asyncHandler(profile.updateProfile));
