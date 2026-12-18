import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as dayService from '../services/dayService';
import { dateParamSchema, monthParamSchema } from '../validators/day.validator';

const dateOf = (req: Request) => dateParamSchema.parse(req.params.date);

export async function day(req: Request, res: Response) {
  res.json(await dayService.getDay(getUserId(req), dateOf(req)));
}

export async function month(req: Request, res: Response) {
  res.json(await dayService.getMonth(getUserId(req), monthParamSchema.parse(req.params.month)));
}

export async function skip(req: Request, res: Response) {
  res.json(await dayService.skipItem(getUserId(req), dateOf(req), req.body.itemId));
}

export async function unskip(req: Request, res: Response) {
  res.json(await dayService.unskipItem(getUserId(req), dateOf(req), String(req.params.itemId)));
}

export async function addExtra(req: Request, res: Response) {
  res.status(201).json(await dayService.addExtra(getUserId(req), dateOf(req), req.body));
}

export async function removeExtra(req: Request, res: Response) {
  res.json(await dayService.removeExtra(getUserId(req), dateOf(req), String(req.params.extraId)));
}

export async function confirm(req: Request, res: Response) {
  res.json(await dayService.confirmDay(getUserId(req), dateOf(req)));
}
