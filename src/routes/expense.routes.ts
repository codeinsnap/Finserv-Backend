import { Router } from 'express';
import { expenseController } from '../controllers/expense.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  expenseQuerySchema,
  updateExpenseSchema,
} from '../schemas/expense.schema';
import { uuidParamSchema } from '../schemas/zodOpenApi';

export const expenseRouter = Router();
export const expenseCategoryRouter = Router();

expenseRouter.use(authenticate);
expenseCategoryRouter.use(authenticate);

expenseCategoryRouter.get('/', expenseController.getCategories);
expenseCategoryRouter.post(
  '/',
  validate({ body: createExpenseCategorySchema }),
  expenseController.registerCategory,
);

expenseRouter.get('/', validate({ query: expenseQuerySchema }), expenseController.list);
expenseRouter.get('/:id', validate({ params: uuidParamSchema }), expenseController.getById);
expenseRouter.post('/', validate({ body: createExpenseSchema }), expenseController.create);
expenseRouter.put(
  '/:id',
  validate({ params: uuidParamSchema, body: updateExpenseSchema }),
  expenseController.update,
);
expenseRouter.delete('/:id', validate({ params: uuidParamSchema }), expenseController.remove);
