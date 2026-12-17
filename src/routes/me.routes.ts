import { Router } from 'express';

import * as profile from '../controllers/profile.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { updateProfileSchema } from '../validators/profile.validator';

export const meRouter = Router();

meRouter.use(requireAuth);
meRouter.patch('/profile', validate(updateProfileSchema), asyncHandler(profile.updateProfile));
