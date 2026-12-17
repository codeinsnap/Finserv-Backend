import { z } from './zodOpenApi';

export const financeKindSchema = z.enum(['earning', 'expense', 'investment', 'savings', 'loan']);

export const updateDashboardGoalsSchema = z.object({
  goals: z
    .array(
      z.object({
        kind: financeKindSchema,
        name: z.string().min(1).max(100).optional(),
        targetAmount: z.number().nonnegative(),
        isLimit: z.boolean().optional(),
      }),
    )
    .min(1, 'At least one goal update is required'),
});
