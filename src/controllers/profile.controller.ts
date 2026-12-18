import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as accountService from '../services/accountService';
import * as profileService from '../services/profileService';

export async function updateProfile(req: Request, res: Response) {
  res.json({ user: await profileService.updateProfile(getUserId(req), req.body) });
}

export async function deleteAccount(req: Request, res: Response) {
  await accountService.deleteAccount(getUserId(req), req.body.password);
  res.json({ ok: true });
}
