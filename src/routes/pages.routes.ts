// Two plain web pages that Google Play asks for: privacy, and account deletion without the app.
import express, { Router } from 'express';

import * as pages from '../controllers/pages.controller';
import { authLimiter } from '../middleware/rateLimiters';
import { asyncHandler } from '../utils/asyncHandler';

export const pagesRouter = Router();

pagesRouter.get('/privacy', pages.privacy);
pagesRouter.get('/delete-account', pages.deleteForm);
pagesRouter.post('/delete-account', authLimiter, express.urlencoded({ extended: false, limit: '2kb' }), asyncHandler(pages.deleteSubmit));
