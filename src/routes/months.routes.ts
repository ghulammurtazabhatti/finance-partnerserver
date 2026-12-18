import { Router } from 'express';

import * as days from '../controllers/days.controller';
import * as months from '../controllers/months.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { closeMonthSchema } from '../validators/month.validator';

export const monthsRouter = Router();

monthsRouter.use(requireAuth);
monthsRouter.get('/:month', asyncHandler(days.month));
monthsRouter.get('/:month/close-status', asyncHandler(months.closeStatus));
monthsRouter.post('/:month/close', validate(closeMonthSchema), asyncHandler(months.close));
monthsRouter.delete('/:month/close', asyncHandler(months.undoClose));
