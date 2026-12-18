import { Router } from 'express';

import { authRouter } from './auth.routes';
import { businessRouter } from './business.routes';
import { chatRouter } from './chat.routes';
import { daysRouter } from './days.routes';
import { goalsRouter } from './goals.routes';
import { PRIVACY } from '../content/privacy';
import { healthRouter } from './health.routes';
import { savingsRouter } from './savings.routes';
import { incomeRouter } from './income.routes';
import { itemsRouter } from './items.routes';
import { meRouter } from './me.routes';
import { monthsRouter } from './months.routes';
import { planRouter } from './plan.routes';
import { rewardsRouter } from './rewards.routes';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/me', meRouter);
apiRouter.use('/items', itemsRouter);
apiRouter.use('/plan', planRouter);
apiRouter.use('/days', daysRouter);
apiRouter.use('/months', monthsRouter);
apiRouter.use('/goals', goalsRouter);
apiRouter.use('/rewards', rewardsRouter);
apiRouter.use('/chat', chatRouter);
apiRouter.use('/income', incomeRouter);
apiRouter.use('/savings', savingsRouter);
apiRouter.use('/business', businessRouter);
apiRouter.get('/privacy', (_req, res) => {
  res.json({ sections: PRIVACY });
});
