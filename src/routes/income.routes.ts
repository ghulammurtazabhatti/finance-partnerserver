import { Router } from 'express';

import * as income from '../controllers/income.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { createEntrySchema, createSourceSchema, noIncomeSchema, updateSourceSchema } from '../validators/income.validator';

export const incomeRouter = Router();

incomeRouter.use(requireAuth);
incomeRouter.get('/sources', asyncHandler(income.sources));
incomeRouter.post('/sources', validate(createSourceSchema), asyncHandler(income.createSource));
incomeRouter.patch('/sources/:id', validate(updateSourceSchema), asyncHandler(income.updateSource));
incomeRouter.delete('/sources/:id', asyncHandler(income.removeSource));
incomeRouter.get('/entries', asyncHandler(income.entries));
incomeRouter.post('/entries', validate(createEntrySchema), asyncHandler(income.createEntry));
incomeRouter.delete('/entries/:id', asyncHandler(income.removeEntry));
incomeRouter.post('/nothing-today', validate(noIncomeSchema), asyncHandler(income.nothingToday));
