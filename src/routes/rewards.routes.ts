import { Router } from 'express';

import * as rewards from '../controllers/rewards.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { rewardSettingsSchema } from '../validators/reward.validator';

export const rewardsRouter = Router();

rewardsRouter.use(requireAuth);
rewardsRouter.get('/', asyncHandler(rewards.get));
rewardsRouter.patch('/settings', validate(rewardSettingsSchema), asyncHandler(rewards.settings));
rewardsRouter.post('/claim', asyncHandler(rewards.claim));
