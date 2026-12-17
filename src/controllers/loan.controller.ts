import type { Request, Response } from 'express';
import { loanService } from '../services/loan.service';
import { getRequestMeta } from '../utils/requestMeta';

export const loanController = {
  async list(req: Request, res: Response): Promise<void> {
    const query = (req.validated?.query ?? req.query) as Record<string, unknown>;
    const result = await loanService.list(req.user!.id, query as never);
    res.status(200).json(result);
  },

  async getById(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await loanService.getById(req.user!.id, id);
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    const created = await loanService.create(req.user!.id, req.body, getRequestMeta(req));
    res.status(201).json(created);
  },

  async update(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const updated = await loanService.update(req.user!.id, id, req.body, getRequestMeta(req));
    res.status(200).json(updated);
  },

  async remove(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const result = await loanService.remove(req.user!.id, id, getRequestMeta(req));
    res.status(200).json(result);
  },

  async addPayment(req: Request, res: Response): Promise<void> {
    const { id } = (req.validated?.params ?? req.params) as { id: string };
    const updated = await loanService.addPayment(req.user!.id, id, req.body, getRequestMeta(req));
    res.status(201).json(updated);
  },

  async updatePayment(req: Request, res: Response): Promise<void> {
    const { id, paymentId } = (req.validated?.params ?? req.params) as {
      id: string;
      paymentId: string;
    };
    const updated = await loanService.updatePayment(
      req.user!.id,
      id,
      paymentId,
      req.body,
      getRequestMeta(req),
    );
    res.status(200).json(updated);
  },

  async getTypes(req: Request, res: Response): Promise<void> {
    const result = await loanService.getTypes(req.user!.id);
    res.status(200).json(result);
  },

  async registerType(req: Request, res: Response): Promise<void> {
    const result = await loanService.registerCustomType(req.user!.id, req.body.type);
    res.status(201).json(result);
  },
};
