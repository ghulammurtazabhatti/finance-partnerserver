import { Router } from 'express';

import * as goals from '../controllers/goals.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { createGoalSchema, updateGoalSchema } from '../validators/goal.validator';

export const goalsRouter = Router();

goalsRouter.use(requireAuth);
goalsRouter.get('/', asyncHandler(goals.list));
goalsRouter.post('/', validate(createGoalSchema), asyncHandler(goals.create));
goalsRouter.patch('/:id', validate(updateGoalSchema), asyncHandler(goals.update));
goalsRouter.delete('/:id', asyncHandler(goals.remove));
