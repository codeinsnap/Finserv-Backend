import { EARNING_FREQUENCIES, EARNING_STATUSES } from '../constants/taxonomies';
import { dateStringSchema, z } from './zodOpenApi';

export const salaryDetailsSchema = z.object({
  employer: z.string().min(1, 'Employer is required'),
  payCycle: z.enum(['monthly', 'bi-weekly']),
  grossAmount: z.number().nonnegative(),
  netAmount: z.number().nonnegative(),
  deductions: z
    .object({
      tax: z.number().nonnegative().optional(),
      pf: z.number().nonnegative().optional(),
      other: z.number().nonnegative().optional(),
    })
    .optional(),
});

export const intradayDetailsSchema = z.object({
  symbol: z.string().min(1, 'Symbol is required'),
  quantity: z.number().positive(),
  buyPrice: z.number().nonnegative(),
  sellPrice: z.number().nonnegative(),
  profitLoss: z.number(),
  brokerage: z.number().nonnegative().optional(),
  tradeDate: dateStringSchema,
});

export const freelancingDetailsSchema = z.object({
  clientName: z.string().min(1, 'Client name is required'),
  projectName: z.string().min(1, 'Project name is required'),
  invoiceNumber: z.string().optional(),
  paymentMethod: z.string().min(1, 'Payment method is required'),
});

export const creatorDetailsSchema = z.object({
  platformHandle: z.string().min(1, 'Platform handle is required'),
  contentType: z.string().min(1, 'Content type is required'),
  views: z.number().int().nonnegative().optional(),
  engagement: z.string().optional(),
  brand: z.string().optional(),
});

export const customEarningDetailsSchema = z.record(
  z.union([z.string(), z.number(), z.boolean(), z.undefined()]),
);

const earningHistoryInputSchema = z.object({
  date: dateStringSchema,
  amount: z.number(),
  note: z.string().max(300).optional(),
});

export const earningDetailsSchemas = {
  SALARY: salaryDetailsSchema,
  INTRADAY_TRADING: intradayDetailsSchema,
  FREELANCING: freelancingDetailsSchema,
  YOUTUBE: creatorDetailsSchema,
  INSTAGRAM: creatorDetailsSchema,
} as const;

export const createEarningSchema = z
  .object({
    type: z.string().min(1, 'Earning type is required').max(60),
    title: z.string().min(1, 'Title is required').max(160),
    amount: z.number().finite('Amount must be a finite number'), // Allows negative values for intraday losses
    date: dateStringSchema,
    isRecurring: z.boolean().default(false),
    frequency: z.enum(EARNING_FREQUENCIES).default('one-time'),
    source: z.string().max(160).optional(),
    notes: z.string().max(1000).optional(),
    tags: z.array(z.string().max(40)).optional().default([]),
    status: z.enum(EARNING_STATUSES).default('received'),
    details: z.record(z.unknown()).optional(),
    history: z.array(earningHistoryInputSchema).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.details === undefined) return;
    const upperType = data.type.trim().toUpperCase();
    const schema = earningDetailsSchemas[upperType as keyof typeof earningDetailsSchemas];
    const targetSchema = schema ?? customEarningDetailsSchema;
    const parsed = targetSchema.safeParse(data.details);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          ...issue,
          path: ['details', ...issue.path],
        });
      }
    }
  });

export const updateEarningSchema = z.object({
  type: z.string().min(1).max(60).optional(),
  title: z.string().min(1).max(160).optional(),
  amount: z.number().finite().optional(),
  date: dateStringSchema.optional(),
  isRecurring: z.boolean().optional(),
  frequency: z.enum(EARNING_FREQUENCIES).optional(),
  source: z.string().max(160).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  tags: z.array(z.string().max(40)).optional(),
  status: z.enum(EARNING_STATUSES).optional(),
  details: z.record(z.unknown()).nullable().optional(),
});

export const earningQuerySchema = z.object({
  type: z.string().optional(),
  status: z.enum([...EARNING_STATUSES, 'ALL']).optional(),
  recurring: z.enum(['ALL', 'recurring', 'one-time']).optional(),
  tag: z.string().optional(),
  search: z.string().optional(),
  dateFrom: dateStringSchema.optional(),
  dateTo: dateStringSchema.optional(),
});

export const createEarningTypeSchema = z.object({
  type: z.string().min(1, 'Earning type is required').max(60),
});
