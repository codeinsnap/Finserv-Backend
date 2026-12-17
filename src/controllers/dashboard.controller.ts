import type { Request, Response } from 'express';
import { dashboardService } from '../services/dashboard.service';
import { getRequestMeta } from '../utils/requestMeta';

export const dashboardController = {
  async getDashboard(req: Request, res: Response): Promise<void> {
    const data = await dashboardService.getDashboard(req.user!.id);
    res.status(200).json(data);
  },

  async updateGoals(req: Request, res: Response): Promise<void> {
    const goals = await dashboardService.updateGoals(
      req.user!.id,
      req.body.goals,
      getRequestMeta(req),
    );
    res.status(200).json({ goals });
  },
};
