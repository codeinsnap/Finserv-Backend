import { Router } from 'express';
import { investmentController } from '../controllers/investment.controller';
import { authenticate } from '../middlewares/auth';
import { priceRefreshRateLimiter } from '../middlewares/rateLimiter';
import { validate } from '../middlewares/validate';
import {
  addContributionSchema,
  createInvestmentSchema,
  createInvestmentTypeSchema,
  investmentQuerySchema,
  refreshPricesSchema,
  updateInvestmentSchema,
} from '../schemas/investment.schema';
import { uuidParamSchema } from '../schemas/zodOpenApi';

export const investmentRouter = Router();
export const investmentTypeRouter = Router();

investmentRouter.use(authenticate);
investmentTypeRouter.use(authenticate);

investmentTypeRouter.get('/', investmentController.getTypes);
investmentTypeRouter.post(
  '/',
  validate({ body: createInvestmentTypeSchema }),
  investmentController.registerType,
);

investmentRouter.post(
  '/refresh-prices',
  priceRefreshRateLimiter,
  validate({ body: refreshPricesSchema }),
  investmentController.refreshPrices,
);
investmentRouter.get(
  '/',
  validate({ query: investmentQuerySchema }),
  investmentController.list,
);
investmentRouter.get(
  '/:id',
  validate({ params: uuidParamSchema }),
  investmentController.getById,
);
investmentRouter.post(
  '/',
  validate({ body: createInvestmentSchema }),
  investmentController.create,
);
investmentRouter.put(
  '/:id',
  validate({ params: uuidParamSchema, body: updateInvestmentSchema }),
  investmentController.update,
);
investmentRouter.delete(
  '/:id',
  validate({ params: uuidParamSchema }),
  investmentController.remove,
);
investmentRouter.post(
  '/:id/contributions',
  validate({ params: uuidParamSchema, body: addContributionSchema }),
  investmentController.addContribution,
);
