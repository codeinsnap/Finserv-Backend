import {
  LOAN_INTEREST_TYPES,
  LOAN_PAYMENT_STATUSES,
  LOAN_STATUSES,
} from '../constants/taxonomies';
import { dateStringSchema, z } from './zodOpenApi';

export const createLoanPaymentSchema = z.object({
  paymentDate: dateStringSchema,
  emiAmount: z.number().positive('Payment amount must be greater than zero.'),
  principalComponent: z.number().nonnegative().optional(),
  interestComponent: z.number().nonnegative().optional(),
  status: z.enum(LOAN_PAYMENT_STATUSES).default('paid'),
  paymentMode: z.string().min(1, 'Payment mode is required').max(60),
  transactionReference: z.string().max(120).optional(),
  lateFee: z.number().nonnegative().optional().default(0),
  notes: z.string().max(500).optional(),
  outstandingAfterPayment: z.number().nonnegative().optional(),
});

export const updateLoanPaymentSchema = createLoanPaymentSchema.partial();

export const createLoanSchema = z.object({
  type: z.string().min(1, 'Loan type is required').max(60),
  name: z.string().min(1, 'Loan name is required').max(160),
  lender: z.string().min(1, 'Lender is required').max(120),
  loanAccountNumber: z.string().max(64).optional(),
  loanNumber: z.string().max(64).optional(),
  principalAmount: z.number().positive(),
  currentOutstanding: z.number().nonnegative(),
  interestRate: z.number().nonnegative().max(100),
  interestType: z.enum(LOAN_INTEREST_TYPES).default('fixed'),
  emiAmount: z.number().positive(),
  emiDueDate: z.number().int().min(1).max(31),
  tenureMonths: z.number().int().positive(),
  remainingTenureMonths: z.number().int().nonnegative(),
  startDate: dateStringSchema,
  endDate: dateStringSchema,
  status: z.enum(LOAN_STATUSES).default('active'),
  totalPaidAmount: z.number().nonnegative().optional().default(0),
  totalInterestPaid: z.number().nonnegative().optional().default(0),
  collateral: z.string().max(300).optional(),
  notes: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).optional().default([]),
  consentGiven: z.boolean().default(false),
  consentGivenAt: z.string().nullable().optional(),
  autoDebit: z.boolean().optional().default(true),
  payments: z.array(createLoanPaymentSchema).optional(),
});

export const updateLoanSchema = z.object({
  type: z.string().min(1).max(60).optional(),
  name: z.string().min(1).max(160).optional(),
  lender: z.string().min(1).max(120).optional(),
  loanAccountNumber: z.string().max(64).nullable().optional(),
  loanNumber: z.string().max(64).nullable().optional(),
  principalAmount: z.number().positive().optional(),
  currentOutstanding: z.number().nonnegative().optional(),
  interestRate: z.number().nonnegative().max(100).optional(),
  interestType: z.enum(LOAN_INTEREST_TYPES).optional(),
  emiAmount: z.number().positive().optional(),
  emiDueDate: z.number().int().min(1).max(31).optional(),
  tenureMonths: z.number().int().positive().optional(),
  remainingTenureMonths: z.number().int().nonnegative().optional(),
  startDate: dateStringSchema.optional(),
  endDate: dateStringSchema.optional(),
  status: z.enum(LOAN_STATUSES).optional(),
  totalPaidAmount: z.number().nonnegative().optional(),
  totalInterestPaid: z.number().nonnegative().optional(),
  collateral: z.string().max(300).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  tags: z.array(z.string().max(40)).optional(),
  consentGiven: z.boolean().optional(),
  consentGivenAt: z.string().nullable().optional(),
  autoDebit: z.boolean().optional(),
});

export const loanQuerySchema = z.object({
  type: z.string().optional(),
  status: z.enum([...LOAN_STATUSES, 'ALL']).optional(),
  lender: z.string().optional(),
  outstandingMin: z.coerce.number().nonnegative().optional(),
  outstandingMax: z.coerce.number().nonnegative().optional(),
  search: z.string().optional(),
});

export const createLoanTypeSchema = z.object({
  type: z.string().min(1, 'Loan type is required').max(60),
});

export const loanPaymentParamsSchema = z.object({
  id: z.string().uuid('Invalid loan ID'),
  paymentId: z.string().uuid('Invalid payment ID'),
});
