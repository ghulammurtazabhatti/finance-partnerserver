import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as itemService from '../services/itemService';

export async function list(req: Request, res: Response) {
  res.json({ items: await itemService.listItems(getUserId(req)) });
}

export async function bulk(req: Request, res: Response) {
  res.json({ items: await itemService.replaceItems(getUserId(req), req.body) });
}

export async function create(req: Request, res: Response) {
  res.status(201).json({ item: await itemService.createItem(getUserId(req), req.body) });
}

export async function update(req: Request, res: Response) {
  const id = String(req.params.id);
  res.json({ item: await itemService.updateItem(getUserId(req), id, req.body) });
}

export async function remove(req: Request, res: Response) {
  await itemService.deleteItem(getUserId(req), String(req.params.id));
  res.json({ ok: true });
}
