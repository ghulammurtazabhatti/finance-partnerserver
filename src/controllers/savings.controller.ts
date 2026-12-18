import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as savingsService from '../services/savingsService';

export async function summary(req: Request, res: Response) {
  res.json(await savingsService.savingsSummary(getUserId(req)));
}

export async function withdraw(req: Request, res: Response) {
  res.status(201).json(await savingsService.withdraw(getUserId(req), req.body));
}
