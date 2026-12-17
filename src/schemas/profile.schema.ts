import { z } from './zodOpenApi';

export const updateProfileSchema = z.object({
  name: z.string().min(1, 'Name and location are required.').max(100),
  email: z.string().email('Enter a valid email address.').max(160),
  location: z.string().min(1, 'Name and location are required.').max(120),
  avatarUrl: z
    .string()
    .url('Avatar URL must be a valid URL')
    .max(500)
    .nullable()
    .optional(),
});
