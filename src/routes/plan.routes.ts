import { Router } from 'express';

import * as plan from '../controllers/plan.controller';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';

export const planRouter = Router();

planRouter.use(requireAuth);
planRouter.get('/summary', asyncHandler(plan.summary));
