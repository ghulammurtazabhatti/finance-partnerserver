import type { Request, Response } from 'express';

import { getUserId } from '../middleware/auth';
import * as profileService from '../services/profileService';

export async function updateProfile(req: Request, res: Response) {
  res.json({ user: await profileService.updateProfile(getUserId(req), req.body) });
}
