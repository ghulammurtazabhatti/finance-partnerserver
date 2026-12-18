import type { Request, Response } from 'express';

import * as agent from '../ai/agentService';
import { photoMessage } from '../ai/photoService';
import { voiceMessage } from '../ai/voiceService';
import { getUserId } from '../middleware/auth';
import { confirmSchema, historyQuerySchema, modeSchema } from '../validators/chat.validator';

export async function send(req: Request, res: Response) {
  res.json(await agent.chat(getUserId(req), req.body.message, { mode: req.body.mode }));
}

export async function voice(req: Request, res: Response) {
  const file = req.file!; // checked by audioUpload
  res.json(
    await voiceMessage(getUserId(req), {
      audio: file.buffer,
      mimeType: file.mimetype,
      transcribeOnly: req.body?.transcribeOnly === 'true',
      mode: modeSchema.parse(req.body?.mode),
    }),
  );
}

export async function photo(req: Request, res: Response) {
  const file = req.file!; // checked by photoUpload
  res.json(await photoMessage(getUserId(req), file.buffer, file.mimetype));
}

export async function confirm(req: Request, res: Response) {
  res.json(await agent.confirmAction(getUserId(req), String(req.params.id), confirmSchema.parse(req.body)));
}

export async function cancel(req: Request, res: Response) {
  res.json(await agent.cancelAction(getUserId(req), String(req.params.id)));
}

export async function history(req: Request, res: Response) {
  const { limit, mode } = historyQuerySchema.parse(req.query);
  res.json(await agent.getHistory(getUserId(req), limit, mode));
}
