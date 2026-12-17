import { Router } from 'express';
import { loanController } from '../controllers/loan.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createLoanPaymentSchema,
  createLoanSchema,
  createLoanTypeSchema,
  loanPaymentParamsSchema,
  loanQuerySchema,
  updateLoanPaymentSchema,
  updateLoanSchema,
} from '../schemas/loan.schema';
import { uuidParamSchema } from '../schemas/zodOpenApi';

export const loanRouter = Router();
export const loanTypeRouter = Router();

loanRouter.use(authenticate);
loanTypeRouter.use(authenticate);

loanTypeRouter.get('/', loanController.getTypes);
loanTypeRouter.post('/', validate({ body: createLoanTypeSchema }), loanController.registerType);

loanRouter.get('/', validate({ query: loanQuerySchema }), loanController.list);
loanRouter.get('/:id', validate({ params: uuidParamSchema }), loanController.getById);
loanRouter.post('/', validate({ body: createLoanSchema }), loanController.create);
loanRouter.put(
  '/:id',
  validate({ params: uuidParamSchema, body: updateLoanSchema }),
  loanController.update,
);
loanRouter.delete('/:id', validate({ params: uuidParamSchema }), loanController.remove);
loanRouter.post(
  '/:id/payments',
  validate({ params: uuidParamSchema, body: createLoanPaymentSchema }),
  loanController.addPayment,
);
loanRouter.put(
  '/:id/payments/:paymentId',
  validate({ params: loanPaymentParamsSchema, body: updateLoanPaymentSchema }),
  loanController.updatePayment,
);
