import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as rewardService from '../services/rewardService';

export async function get(req: Request, res: Response) {
  res.json(await rewardService.getRewards(getUserId(req)));
}

export async function settings(req: Request, res: Response) {
  res.json(await rewardService.updateSettings(getUserId(req), req.body));
}

export async function claim(req: Request, res: Response) {
  res.status(201).json(await rewardService.claimReward(getUserId(req)));
}
