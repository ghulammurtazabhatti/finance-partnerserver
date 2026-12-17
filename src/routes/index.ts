import { Router } from 'express';

import { authRouter } from './auth.routes';
import { healthRouter } from './health.routes';
import { itemsRouter } from './items.routes';
import { meRouter } from './me.routes';
import { planRouter } from './plan.routes';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/me', meRouter);
apiRouter.use('/items', itemsRouter);
apiRouter.use('/plan', planRouter);
