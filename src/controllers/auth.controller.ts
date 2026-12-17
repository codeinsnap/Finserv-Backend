import type { Request, Response } from 'express';
import { authService } from '../services/auth.service';
import { getRequestMeta } from '../utils/requestMeta';

export const authController = {
  async register(req: Request, res: Response): Promise<void> {
    const result = await authService.register(req.body, getRequestMeta(req));
    res.status(201).json(result);
  },

  async login(req: Request, res: Response): Promise<void> {
    const result = await authService.login(req.body, getRequestMeta(req));
    res.status(200).json(result);
  },

  async refresh(req: Request, res: Response): Promise<void> {
    const result = await authService.refresh(req.body.refreshToken, getRequestMeta(req));
    res.status(200).json(result);
  },

  async logout(req: Request, res: Response): Promise<void> {
    const result = await authService.logout(req.user!.id, req.body, getRequestMeta(req));
    res.status(200).json(result);
  },
};
