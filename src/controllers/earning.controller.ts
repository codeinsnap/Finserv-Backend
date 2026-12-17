import type { Request, Response } from 'express';
import { earningService } from '../services/earning.service';
import { getRequestMeta } from '../utils/requestMeta';

export const earningController = {
  async list(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? req.query) as Record<string, string | undefined>;
    const result = await earningService.list(req.user!.id, query as never);
    res.status(200).json(result);
  },

  async getById(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await earningService.getById(req.user!.id, id);
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    const created = await earningService.create(req.user!.id, req.body, getRequestMeta(req));
    res.status(201).json(created);
  },

  async update(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const updated = await earningService.update(req.user!.id, id, req.body, getRequestMeta(req));
    res.status(200).json(updated);
  },

  async remove(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await earningService.remove(req.user!.id, id, getRequestMeta(req));
    res.status(200).json(result);
  },

  async getTypes(req: Request, res: Response): Promise<void> {
    const result = await earningService.getTypes(req.user!.id);
    res.status(200).json(result);
  },

  async registerType(req: Request, res: Response): Promise<void> {
    const result = await earningService.registerCustomType(req.user!.id, req.body.type);
    res.status(201).json(result);
  },
};
