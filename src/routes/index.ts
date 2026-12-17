import { Router } from 'express';
import { authRouter } from './auth.routes';
import { dashboardRouter } from './dashboard.routes';
import { earningRouter, earningTypeRouter } from './earning.routes';
import { expenseCategoryRouter, expenseRouter } from './expense.routes';
import { investmentRouter, investmentTypeRouter } from './investment.routes';
import { loanRouter, loanTypeRouter } from './loan.routes';
import { profileRouter } from './profile.routes';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/profile', profileRouter);
apiRouter.use('/investments', investmentRouter);
apiRouter.use('/investment-types', investmentTypeRouter);
apiRouter.use('/earnings', earningRouter);
apiRouter.use('/earning-types', earningTypeRouter);
apiRouter.use('/loans', loanRouter);
apiRouter.use('/loan-types', loanTypeRouter);
apiRouter.use('/expenses', expenseRouter);
apiRouter.use('/expense-categories', expenseCategoryRouter);
apiRouter.use('/dashboard', dashboardRouter);
