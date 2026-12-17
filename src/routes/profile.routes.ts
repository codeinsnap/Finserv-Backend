import { Router } from 'express';
import { profileController } from '../controllers/profile.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { updateProfileSchema } from '../schemas/profile.schema';

export const profileRouter = Router();

profileRouter.use(authenticate);

profileRouter.get('/', profileController.getProfile);
profileRouter.put('/', validate({ body: updateProfileSchema }), profileController.updateProfile);
