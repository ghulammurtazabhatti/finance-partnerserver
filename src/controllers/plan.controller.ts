import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import { getPlanSummary } from '../services/planService';

export async function summary(req: Request, res: Response) {
  res.json(await getPlanSummary(getUserId(req)));
}
