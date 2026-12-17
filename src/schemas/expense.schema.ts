import {
  EXPENSE_FREQUENCIES,
  EXPENSE_PAYMENT_MODES,
  EXPENSE_STATUSES,
} from '../constants/taxonomies';
import { dateStringSchema, z } from './zodOpenApi';

export const createExpenseSchema = z.object({
  title: z.string().min(1, 'Expense title is required').max(160),
  amount: z.number().positive('Amount must be greater than zero'),
  date: dateStringSchema,
  category: z.string().min(1, 'Category is required').max(60),
  subcategory: z.string().max(80).optional(),
  paymentMode: z.enum(EXPENSE_PAYMENT_MODES).default('UPI'),
  isRecurring: z.boolean().default(false),
  frequency: z.enum(EXPENSE_FREQUENCIES).default('one-time'),
  merchant: z.string().max(120).optional(),
  notes: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).optional().default([]),
  status: z.enum(EXPENSE_STATUSES).default('paid'),
});

export const updateExpenseSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  amount: z.number().positive().optional(),
  date: dateStringSchema.optional(),
  category: z.string().min(1).max(60).optional(),
  subcategory: z.string().max(80).nullable().optional(),
  paymentMode: z.enum(EXPENSE_PAYMENT_MODES).optional(),
  isRecurring: z.boolean().optional(),
  frequency: z.enum(EXPENSE_FREQUENCIES).optional(),
  merchant: z.string().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  tags: z.array(z.string().max(40)).optional(),
  status: z.enum(EXPENSE_STATUSES).optional(),
});

export const expenseQuerySchema = z.object({
  category: z.string().optional(),
  paymentMode: z.enum([...EXPENSE_PAYMENT_MODES, 'ALL']).optional(),
  recurring: z.enum(['ALL', 'recurring', 'one-time']).optional(),
  dateFrom: dateStringSchema.optional(),
  dateTo: dateStringSchema.optional(),
  search: z.string().optional(),
});

export const createExpenseCategorySchema = z.object({
  category: z.string().min(1, 'Category is required').max(60),
});
