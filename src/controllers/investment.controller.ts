import type { Request, Response } from 'express';
import { investmentService } from '../services/investment.service';
import { priceSyncService } from '../services/priceSync.service';
import { getRequestMeta } from '../utils/requestMeta';

export const investmentController = {
  async list(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? req.query) as Record<string, string | undefined>;
    const result = await investmentService.list(req.user!.id, query);
    res.status(200).json(result);
  },

  async getById(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await investmentService.getById(req.user!.id, id);
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    const created = await investmentService.create(req.user!.id, req.body, getRequestMeta(req));
    res.status(201).json(created);
  },

  async update(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const updated = await investmentService.update(req.user!.id, id, req.body, getRequestMeta(req));
    res.status(200).json(updated);
  },

  async remove(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await investmentService.remove(req.user!.id, id, getRequestMeta(req));
    res.status(200).json(result);
  },

  async addContribution(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const updated = await investmentService.addContribution(
      req.user!.id,
      id,
      req.body,
      getRequestMeta(req),
    );
    res.status(201).json(updated);
  },

  async getTypes(req: Request, res: Response): Promise<void> {
    const types = await investmentService.getTypes(req.user!.id);
    res.status(200).json(types);
  },

  async registerType(req: Request, res: Response): Promise<void> {
    const types = await investmentService.registerCustomType(req.user!.id, req.body.type);
    res.status(201).json(types);
  },

  async refreshPrices(req: Request, res: Response): Promise<void> {
    const result = await priceSyncService.refreshForUser(req.user!.id, req.body);
    res.status(200).json(result);
  },
};
