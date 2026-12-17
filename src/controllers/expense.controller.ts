import type { Request, Response } from 'express';
import { expenseService } from '../services/expense.service';
import { getRequestMeta } from '../utils/requestMeta';

export const expenseController = {
  async list(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? req.query) as Record<string, string | undefined>;
    const result = await expenseService.list(req.user!.id, query as never);
    res.status(200).json(result);
  },

  async getById(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await expenseService.getById(req.user!.id, id);
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    const created = await expenseService.create(req.user!.id, req.body, getRequestMeta(req));
    res.status(201).json(created);
  },

  async update(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const updated = await expenseService.update(req.user!.id, id, req.body, getRequestMeta(req));
    res.status(200).json(updated);
  },

  async remove(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await expenseService.remove(req.user!.id, id, getRequestMeta(req));
    res.status(200).json(result);
  },

  async getCategories(req: Request, res: Response): Promise<void> {
    const result = await expenseService.getCategories(req.user!.id);
    res.status(200).json(result);
  },

  async registerCategory(req: Request, res: Response): Promise<void> {
    const result = await expenseService.registerCustomCategory(req.user!.id, req.body.category);
    res.status(201).json(result);
  },
};
