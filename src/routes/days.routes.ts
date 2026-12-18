import { Router } from 'express';

import * as days from '../controllers/days.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { extraSchema, skipSchema } from '../validators/day.validator';

export const daysRouter = Router();

daysRouter.use(requireAuth);
daysRouter.get('/:date', asyncHandler(days.day)); // :date may be "today"
daysRouter.post('/:date/skip', validate(skipSchema), asyncHandler(days.skip));
daysRouter.delete('/:date/skip/:itemId', asyncHandler(days.unskip));
daysRouter.post('/:date/extras', validate(extraSchema), asyncHandler(days.addExtra));
daysRouter.delete('/:date/extras/:extraId', asyncHandler(days.removeExtra));
daysRouter.post('/:date/confirm', asyncHandler(days.confirm));
