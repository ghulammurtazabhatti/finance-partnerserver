import { Router } from 'express';

import * as savings from '../controllers/savings.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { withdrawSchema } from '../validators/savings.validator';

export const savingsRouter = Router();

savingsRouter.use(requireAuth);
savingsRouter.get('/summary', asyncHandler(savings.summary));
savingsRouter.post('/withdraw', validate(withdrawSchema), asyncHandler(savings.withdraw));
