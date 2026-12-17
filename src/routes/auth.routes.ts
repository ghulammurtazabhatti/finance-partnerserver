import { Router } from 'express';

import * as auth from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimiters';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { loginSchema, registerSchema } from '../validators/auth.validator';

export const authRouter = Router();

authRouter.use(authLimiter);
authRouter.post('/register', validate(registerSchema), asyncHandler(auth.register));
authRouter.post('/login', validate(loginSchema), asyncHandler(auth.login));
authRouter.get('/me', requireAuth, asyncHandler(auth.me));
