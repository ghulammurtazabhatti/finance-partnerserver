import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as goalService from '../services/goalService';

export async function list(req: Request, res: Response) {
  res.json(await goalService.listGoals(getUserId(req)));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await goalService.createGoal(getUserId(req), req.body));
}

export async function update(req: Request, res: Response) {
  res.json(await goalService.updateGoal(getUserId(req), String(req.params.id), req.body));
}

export async function remove(req: Request, res: Response) {
  res.json(await goalService.removeGoal(getUserId(req), String(req.params.id)));
}
