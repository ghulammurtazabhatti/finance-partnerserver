import { Router } from 'express';

import * as days from '../controllers/days.controller';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';

export const monthsRouter = Router();

monthsRouter.use(requireAuth);
monthsRouter.get('/:month', asyncHandler(days.month));
