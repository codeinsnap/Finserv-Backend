import { Router } from 'express';
import { earningController } from '../controllers/earning.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createEarningSchema,
  createEarningTypeSchema,
  earningQuerySchema,
  updateEarningSchema,
} from '../schemas/earning.schema';
import { uuidParamSchema } from '../schemas/zodOpenApi';

export const earningRouter = Router();
export const earningTypeRouter = Router();

earningRouter.use(authenticate);
earningTypeRouter.use(authenticate);

earningTypeRouter.get('/', earningController.getTypes);
earningTypeRouter.post(
  '/',
  validate({ body: createEarningTypeSchema }),
  earningController.registerType,
);

earningRouter.get('/', validate({ query: earningQuerySchema }), earningController.list);
earningRouter.get('/:id', validate({ params: uuidParamSchema }), earningController.getById);
earningRouter.post('/', validate({ body: createEarningSchema }), earningController.create);
earningRouter.put(
  '/:id',
  validate({ params: uuidParamSchema, body: updateEarningSchema }),
  earningController.update,
);
earningRouter.delete('/:id', validate({ params: uuidParamSchema }), earningController.remove);
