import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as incomeService from '../services/incomeService';
import { monthParamSchema } from '../validators/day.validator';

export async function sources(req: Request, res: Response) {
  res.json(await incomeService.listSources(getUserId(req)));
}

export async function createSource(req: Request, res: Response) {
  res.status(201).json(await incomeService.createSource(getUserId(req), req.body));
}

export async function updateSource(req: Request, res: Response) {
  res.json(await incomeService.updateSource(getUserId(req), String(req.params.id), req.body));
}

export async function removeSource(req: Request, res: Response) {
  res.json(await incomeService.removeSource(getUserId(req), String(req.params.id)));
}

export async function entries(req: Request, res: Response) {
  res.json(await incomeService.listEntries(getUserId(req), monthParamSchema.parse(req.query.month)));
}

export async function createEntry(req: Request, res: Response) {
  res.status(201).json(await incomeService.addEntry(getUserId(req), req.body));
}

export async function removeEntry(req: Request, res: Response) {
  await incomeService.removeEntry(getUserId(req), String(req.params.id));
  res.json({ ok: true });
}

export async function nothingToday(req: Request, res: Response) {
  await incomeService.noIncomeToday(getUserId(req), req.body.sourceId);
  res.json({ ok: true });
}
