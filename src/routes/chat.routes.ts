import { Router } from 'express';

import * as chat from '../controllers/chat.controller';
import { requireAuth } from '../middleware/auth';
import { chatLimiter } from '../middleware/rateLimiters';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { chatSchema } from '../validators/chat.validator';

export const chatRouter = Router();

chatRouter.use(requireAuth);
chatRouter.post('/', chatLimiter, validate(chatSchema), asyncHandler(chat.send));
chatRouter.post('/actions/:id/confirm', asyncHandler(chat.confirm));
chatRouter.post('/actions/:id/cancel', asyncHandler(chat.cancel));
chatRouter.get('/history', asyncHandler(chat.history));
