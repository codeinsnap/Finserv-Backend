import { Router } from 'express';
import { dashboardController } from '../controllers/dashboard.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { updateDashboardGoalsSchema } from '../schemas/dashboard.schema';

export const dashboardRouter = Router();

dashboardRouter.use(authenticate);

dashboardRouter.get('/', dashboardController.getDashboard);
dashboardRouter.put(
  '/goals',
  validate({ body: updateDashboardGoalsSchema }),
  dashboardController.updateGoals,
);
