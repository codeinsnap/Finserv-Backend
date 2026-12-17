import { INVESTMENT_STATUSES, PREDEFINED_INVESTMENT_TYPES } from '../constants/taxonomies';
import { dateStringSchema, z } from './zodOpenApi';

export const fdDetailsSchema = z.object({
  bankName: z.string().min(1, 'Bank name is required'),
  interestRate: z.number().nonnegative().max(100),
  tenureMonths: z.number().int().positive(),
  maturityDate: dateStringSchema,
  interestPayout: z.enum(['monthly', 'quarterly', 'on-maturity']),
  principalAmount: z.number().positive(),
});

export const stockDetailsSchema = z.object({
  symbol: z.string().min(1, 'Stock symbol is required').max(30),
  exchange: z.enum(['NSE', 'BSE']),
  quantity: z.number().positive(),
  averageBuyPrice: z.number().nonnegative(),
  currentPrice: z.number().nonnegative(),
  sector: z.string().max(80).optional(),
});

export const mfDetailsSchema = z.object({
  schemeName: z.string().min(1, 'Scheme name is required'),
  fundHouse: z.string().min(1, 'Fund house is required'),
  folioNumber: z.string().min(1, 'Folio number is required'),
  units: z.number().nonnegative(),
  nav: z.number().nonnegative(),
  averagePurchaseNav: z.number().nonnegative(),
  category: z.enum(['equity', 'debt', 'hybrid', 'elss', 'index', 'liquid']),
  schemeCode: z.string().max(30).optional(),
});

export const ppfDetailsSchema = z.object({
  accountNumber: z.string().min(1, 'PPF account number is required'),
  currentBalance: z.number().nonnegative(),
  financialYearContribution: z.number().nonnegative(),
  interestRate: z.number().nonnegative().max(100),
  maturityDate: dateStringSchema,
  contributionFrequency: z.enum(['monthly', 'quarterly', 'yearly', 'flexible']),
});

export const npsDetailsSchema = z.object({
  pran: z.string().min(1, 'PRAN is required'),
  tier: z.enum(['Tier-I', 'Tier-II']),
  currentCorpus: z.number().nonnegative(),
  contributionAmount: z.number().nonnegative(),
  fundManager: z.string().min(1, 'Fund manager is required'),
  allocation: z
    .object({
      equity: z.number().min(0).max(100),
      corporate: z.number().min(0).max(100),
      government: z.number().min(0).max(100),
    })
    .refine((a) => Math.abs(a.equity + a.corporate + a.government - 100) <= 0.5, {
      message: 'NPS allocation percentages (equity + corporate + government) must total 100%',
    }),
});

export const investmentDetailsMap = {
  FD: fdDetailsSchema,
  STOCK: stockDetailsSchema,
  MF: mfDetailsSchema,
  PPF: ppfDetailsSchema,
  NPS: npsDetailsSchema,
} as const;

export const addContributionSchema = z.object({
  amount: z.number().positive('Contribution amount must be greater than zero.'),
  date: dateStringSchema,
  note: z.string().max(300).optional(),
});

const baseInvestmentFields = {
  name: z.string().min(1, 'Investment name is required').max(160),
  investedAmount: z.number().nonnegative(),
  currentValue: z.number().nonnegative(),
  startDate: dateStringSchema,
  status: z.enum(INVESTMENT_STATUSES).default('active'),
  isRecurring: z.boolean().optional().default(false),
  recurringAmount: z.number().nonnegative().optional(),
  recurringDay: z.number().int().min(1).max(28).optional(),
  notes: z.string().max(1000).optional(),
  initialContribution: addContributionSchema.optional(),
};

export const createInvestmentSchema = z
  .object({
    ...baseInvestmentFields,
    type: z.string().min(1, 'Investment type is required').max(50),
    details: z.record(z.unknown()),
  })
  .superRefine((data, ctx) => {
    const upperType = data.type.trim().toUpperCase();
    if ((PREDEFINED_INVESTMENT_TYPES as readonly string[]).includes(upperType)) {
      const schema = investmentDetailsMap[upperType as keyof typeof investmentDetailsMap];
      const result = schema.safeParse(data.details);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ['details', ...issue.path],
          });
        }
      }
    }
  });

export const updateInvestmentSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  investedAmount: z.number().nonnegative().optional(),
  currentValue: z.number().nonnegative().optional(),
  startDate: dateStringSchema.optional(),
  status: z.enum(INVESTMENT_STATUSES).optional(),
  isRecurring: z.boolean().optional(),
  recurringAmount: z.number().nonnegative().nullable().optional(),
  recurringDay: z.number().int().min(1).max(28).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  details: z.record(z.unknown()).optional(),
});

export const investmentQuerySchema = z.object({
  type: z.string().optional(),
  status: z.enum([...INVESTMENT_STATUSES, 'ALL']).optional(),
  search: z.string().optional(),
  startDateFrom: dateStringSchema.optional(),
  startDateTo: dateStringSchema.optional(),
});

export const createInvestmentTypeSchema = z.object({
  type: z.string().min(1, 'Investment type is required').max(50),
});

export const refreshPricesSchema = z.object({
  force: z.boolean().optional().default(true),
  investmentId: z.string().uuid().optional(),
});
