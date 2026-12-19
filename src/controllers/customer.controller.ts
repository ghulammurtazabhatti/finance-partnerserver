import type { Request, Response } from 'express';

import { previewList } from '../ai/listPreview';

import { getUserId } from '../middleware/auth';
import * as customers from '../services/customerService';
import { customerQuerySchema } from '../validators/business.validator';
import { dateParamSchema } from '../validators/day.validator';

const id = (req: Request) => String(req.params.id);
const date = (req: Request) => dateParamSchema.parse(req.params.date);

export async function list(req: Request, res: Response) {
  res.json(await customers.listCustomers(getUserId(req), customerQuerySchema.parse(req.query)));
}
export async function get(req: Request, res: Response) {
  res.json(await customers.getCustomer(getUserId(req), id(req)));
}
export async function create(req: Request, res: Response) {
  res.status(201).json(await customers.addCustomer(getUserId(req), req.body));
}
export async function preview(req: Request, res: Response) {
  res.json(await previewList(getUserId(req), req.body.text, 'customers'));
}
export async function bulk(req: Request, res: Response) {
  res.status(201).json(await customers.addCustomers(getUserId(req), req.body.items));
}
export async function update(req: Request, res: Response) {
  res.json(await customers.updateCustomer(getUserId(req), id(req), req.body));
}
export async function remove(req: Request, res: Response) {
  res.json(await customers.removeCustomer(getUserId(req), id(req)));
}
export async function skip(req: Request, res: Response) {
  await customers.skipDay(getUserId(req), id(req), date(req), req.body.skipped);
  res.json({ ok: true });
}
export async function extra(req: Request, res: Response) {
  await customers.addExtraDelivery(getUserId(req), id(req), date(req), req.body);
  res.status(201).json({ ok: true });
}
export async function removeExtra(req: Request, res: Response) {
  await customers.clearExtra(getUserId(req), id(req), date(req));
  res.json({ ok: true });
}
export async function qty(req: Request, res: Response) {
  await customers.setDayQty(getUserId(req), id(req), date(req), req.body);
  res.json({ ok: true });
}
