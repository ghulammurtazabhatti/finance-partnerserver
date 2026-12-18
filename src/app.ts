import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { apiRouter } from './routes';
import { pagesRouter } from './routes/pages.routes';

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',') }));
app.use(express.json());
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, skip: () => env.NODE_ENV === 'test' }));

app.use('/api', apiRouter);
app.use(pagesRouter);

app.use(notFound);
app.use(errorHandler);
