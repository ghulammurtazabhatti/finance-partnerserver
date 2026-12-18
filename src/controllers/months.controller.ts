import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as monthCloseService from '../services/monthCloseService';
import { monthParamSchema } from '../validators/day.validator';

const monthOf = (req: Request) => monthParamSchema.parse(req.params.month);

export async function closeStatus(req: Request, res: Response) {
  res.json(await monthCloseService.closeStatus(getUserId(req), monthOf(req)));
}

export async function close(req: Request, res: Response) {
  const { amount, splits } = req.body;
  res.status(201).json(await monthCloseService.closeMonth(getUserId(req), monthOf(req), amount, splits));
}

export async function undoClose(req: Request, res: Response) {
  await monthCloseService.undoClose(getUserId(req), monthOf(req));
  res.json({ ok: true });
}
