import type { Request, Response } from 'express';

import { previewList } from '../ai/listPreview';
import { getUserId } from '../middleware/auth';
import * as money from '../services/businessMoneyService';
import * as businessService from '../services/businessService';
import * as sales from '../services/salesService';
import { dateParamSchema, monthParamSchema } from '../validators/day.validator';

const id = (req: Request) => String(req.params.id);
const date = (req: Request) => dateParamSchema.optional().parse(req.query.date);
const month = (req: Request) => monthParamSchema.optional().parse(req.query.month);

export async function get(req: Request, res: Response) {
  res.json(await businessService.getBusiness(getUserId(req)));
}
export async function setup(req: Request, res: Response) {
  res.status(201).json(await businessService.setupBusiness(getUserId(req), req.body));
}
export async function update(req: Request, res: Response) {
  res.json(await businessService.updateBusiness(getUserId(req), req.body));
}
export async function dashboard(req: Request, res: Response) {
  res.json(await businessService.dashboard(getUserId(req), date(req)));
}

export async function products(req: Request, res: Response) {
  res.json(await sales.listProducts(getUserId(req)));
}
export async function createProduct(req: Request, res: Response) {
  res.status(201).json(await sales.createProduct(getUserId(req), req.body));
}
export async function updateProduct(req: Request, res: Response) {
  res.json(await sales.updateProduct(getUserId(req), id(req), req.body));
}
export async function removeProduct(req: Request, res: Response) {
  await sales.removeProduct(getUserId(req), id(req));
  res.json({ ok: true });
}
export async function previewProducts(req: Request, res: Response) {
  res.json(await previewList(getUserId(req), req.body.text));
}
export async function setRate(req: Request, res: Response) {
  res.json(await sales.setRate(getUserId(req), id(req), req.body.price, req.body.from));
}

export async function listSales(req: Request, res: Response) {
  res.json(await sales.listSales(getUserId(req), { date: date(req), month: month(req) }));
}
export async function createSale(req: Request, res: Response) {
  res.status(201).json(await sales.addSale(getUserId(req), req.body));
}
export async function removeSale(req: Request, res: Response) {
  await sales.removeSale(getUserId(req), id(req));
  res.json({ ok: true });
}

export async function expenses(req: Request, res: Response) {
  res.json(await money.listExpenses(getUserId(req), month(req)));
}
export async function createExpense(req: Request, res: Response) {
  res.status(201).json(await money.addExpense(getUserId(req), req.body));
}
export async function updateExpense(req: Request, res: Response) {
  res.json(await money.updateExpense(getUserId(req), id(req), req.body));
}
export async function removeExpense(req: Request, res: Response) {
  await money.removeExpense(getUserId(req), id(req));
  res.json({ ok: true });
}

export async function transfers(req: Request, res: Response) {
  res.json(await money.listTransfers(getUserId(req)));
}
export async function createTransfer(req: Request, res: Response) {
  res.status(201).json(await money.transferToHome(getUserId(req), req.body));
}
export async function removeTransfer(req: Request, res: Response) {
  await money.removeTransfer(getUserId(req), id(req));
  res.json({ ok: true });
}
