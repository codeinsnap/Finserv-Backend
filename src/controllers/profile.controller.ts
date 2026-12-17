import type { Request, Response } from 'express';
import { profileService } from '../services/profile.service';
import { getRequestMeta } from '../utils/requestMeta';

export const profileController = {
  async getProfile(req: Request, res: Response): Promise<void> {
    const user = await profileService.getProfile(req.user!.id);
    res.status(200).json(user);
  },

  async updateProfile(req: Request, res: Response): Promise<void> {
    const updated = await profileService.updateProfile(req.user!.id, req.body, getRequestMeta(req));
    res.status(200).json(updated);
  },
};
