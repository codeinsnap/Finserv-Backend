import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';
import { authRateLimiter } from '../middlewares/rateLimiter';
import { validate } from '../middlewares/validate';
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
} from '../schemas/auth.schema';

export const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimiter,
  validate({ body: registerSchema }),
  authController.register,
);
authRouter.post(
  '/login',
  authRateLimiter,
  validate({ body: loginSchema }),
  authController.login,
);
authRouter.post(
  '/refresh',
  authRateLimiter,
  validate({ body: refreshSchema }),
  authController.refresh,
);
authRouter.post(
  '/logout',
  authenticate,
  validate({ body: logoutSchema }),
  authController.logout,
);
