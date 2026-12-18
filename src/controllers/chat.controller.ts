import type { Request, Response } from 'express';

import * as agent from '../ai/agentService';
import { getUserId } from '../middleware/auth';
import { historyQuerySchema } from '../validators/chat.validator';

export async function send(req: Request, res: Response) {
  res.json(await agent.chat(getUserId(req), req.body.message));
}

export async function confirm(req: Request, res: Response) {
  res.json(await agent.confirmAction(getUserId(req), String(req.params.id)));
}

export async function cancel(req: Request, res: Response) {
  res.json(await agent.cancelAction(getUserId(req), String(req.params.id)));
}

export async function history(req: Request, res: Response) {
  res.json(await agent.getHistory(getUserId(req), historyQuerySchema.parse(req.query).limit));
}
