import { env } from './env';
import { OpenAPIRegistry, OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import { loginSchema, logoutSchema, refreshSchema, registerSchema } from '../schemas/auth.schema';
import { updateDashboardGoalsSchema } from '../schemas/dashboard.schema';
import {
  createEarningSchema,
  createEarningTypeSchema,
  earningQuerySchema,
  updateEarningSchema,
} from '../schemas/earning.schema';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  expenseQuerySchema,
  updateExpenseSchema,
} from '../schemas/expense.schema';
import {
  addContributionSchema,
  createInvestmentSchema,
  createInvestmentTypeSchema,
  investmentQuerySchema,
  refreshPricesSchema,
  updateInvestmentSchema,
} from '../schemas/investment.schema';
import {
  createLoanPaymentSchema,
  createLoanSchema,
  createLoanTypeSchema,
  loanPaymentParamsSchema,
  loanQuerySchema,
  updateLoanPaymentSchema,
  updateLoanSchema,
} from '../schemas/loan.schema';
import { updateProfileSchema } from '../schemas/profile.schema';
import { uuidParamSchema, z } from '../schemas/zodOpenApi';

const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const errorSchema = registry.register(
  'ErrorResponse',
  z.object({
    statusCode: z.number(),
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
);

const jsonError = (description: string) => ({
  description,
  content: { 'application/json': { schema: errorSchema } },
});

const security = [{ bearerAuth: [] }];

// Health
registry.registerPath({
  method: 'get',
  path: '/health',
  tags: ['System'],
  summary: 'Health check',
  responses: { 200: { description: 'Service and database healthy' } },
});

// Auth
registry.registerPath({
  method: 'post',
  path: '/api/auth/register',
  tags: ['Auth'],
  summary: 'Register a new user account',
  request: { body: { content: { 'application/json': { schema: registerSchema } } } },
  responses: {
    201: { description: 'User created with accessToken & refreshToken' },
    400: jsonError('Validation error'),
    409: jsonError('Email already registered'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/login',
  tags: ['Auth'],
  summary: 'Authenticate user and issue JWT tokens',
  request: { body: { content: { 'application/json': { schema: loginSchema } } } },
  responses: {
    200: { description: 'Authenticated user and JWT tokens' },
    401: jsonError('Invalid credentials'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/refresh',
  tags: ['Auth'],
  summary: 'Rotate refresh token and issue new access token',
  request: { body: { content: { 'application/json': { schema: refreshSchema } } } },
  responses: {
    200: { description: 'Rotated accessToken & refreshToken' },
    401: jsonError('Invalid or reused refresh token'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/logout',
  tags: ['Auth'],
  security,
  summary: 'Revoke active refresh token(s)',
  request: { body: { content: { 'application/json': { schema: logoutSchema } } } },
  responses: { 200: { description: 'Logged out' }, 401: jsonError('Unauthorized') },
});

// Profile
registry.registerPath({
  method: 'get',
  path: '/api/profile',
  tags: ['Profile'],
  security,
  summary: 'Get authenticated user profile',
  responses: { 200: { description: 'User profile' }, 401: jsonError('Unauthorized') },
});

registry.registerPath({
  method: 'put',
  path: '/api/profile',
  tags: ['Profile'],
  security,
  summary: 'Update user profile and recompute initials',
  request: { body: { content: { 'application/json': { schema: updateProfileSchema } } } },
  responses: {
    200: { description: 'Updated profile' },
    400: jsonError('Validation error'),
    409: jsonError('Email already in use'),
  },
});

// Investments
registry.registerPath({
  method: 'get',
  path: '/api/investments',
  tags: ['Investments'],
  security,
  summary: 'List investments with filters and portfolio summary (INR)',
  request: { query: investmentQuerySchema },
  responses: { 200: { description: 'Investment list and summary' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/investments/{id}',
  tags: ['Investments'],
  security,
  summary: 'Get single investment with chronological contributions (for XIRR)',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Investment detail' }, 404: jsonError('Not found') },
});

registry.registerPath({
  method: 'post',
  path: '/api/investments',
  tags: ['Investments'],
  security,
  summary: 'Create a new investment (FD, STOCK, MF, PPF, NPS, or custom)',
  request: { body: { content: { 'application/json': { schema: createInvestmentSchema } } } },
  responses: { 201: { description: 'Created investment' }, 400: jsonError('Validation error') },
});

registry.registerPath({
  method: 'put',
  path: '/api/investments/{id}',
  tags: ['Investments'],
  security,
  summary: 'Update an investment',
  request: {
    params: uuidParamSchema,
    body: { content: { 'application/json': { schema: updateInvestmentSchema } } },
  },
  responses: { 200: { description: 'Updated investment' }, 404: jsonError('Not found') },
});

registry.registerPath({
  method: 'delete',
  path: '/api/investments/{id}',
  tags: ['Investments'],
  security,
  summary: 'Soft delete an investment and its contributions',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Deleted confirmation' }, 404: jsonError('Not found') },
});

registry.registerPath({
  method: 'post',
  path: '/api/investments/{id}/contributions',
  tags: ['Investments'],
  security,
  summary: 'Add contribution (transactionally updates investedAmount, currentValue, MF/PPF/NPS details)',
  request: {
    params: uuidParamSchema,
    body: { content: { 'application/json': { schema: addContributionSchema } } },
  },
  responses: { 201: { description: 'Updated investment with new contribution' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/investments/refresh-prices',
  tags: ['Investments'],
  security,
  summary: 'Manually trigger stock closing price & mutual fund NAV refresh',
  request: { body: { content: { 'application/json': { schema: refreshPricesSchema } } } },
  responses: { 200: { description: 'Price sync report' }, 429: jsonError('Rate limit exceeded') },
});

registry.registerPath({
  method: 'get',
  path: '/api/investment-types',
  tags: ['Investments'],
  security,
  summary: 'List predefined and custom investment types',
  responses: { 200: { description: 'Investment types response' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/investment-types',
  tags: ['Investments'],
  security,
  summary: 'Register a custom investment type',
  request: { body: { content: { 'application/json': { schema: createInvestmentTypeSchema } } } },
  responses: { 201: { description: 'Updated investment types response' } },
});

// Earnings
registry.registerPath({
  method: 'get',
  path: '/api/earnings',
  tags: ['Earnings'],
  security,
  summary: 'List earnings with filters, summary, breakdownByType, availableTypes, availableTags',
  request: { query: earningQuerySchema },
  responses: { 200: { description: 'Earnings list response' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/earnings/{id}',
  tags: ['Earnings'],
  security,
  summary: 'Get earning by ID',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Earning detail' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/earnings',
  tags: ['Earnings'],
  security,
  summary: 'Create earning (supports negative amount for intraday trading losses)',
  request: { body: { content: { 'application/json': { schema: createEarningSchema } } } },
  responses: { 201: { description: 'Created earning' } },
});

registry.registerPath({
  method: 'put',
  path: '/api/earnings/{id}',
  tags: ['Earnings'],
  security,
  summary: 'Update earning',
  request: {
    params: uuidParamSchema,
    body: { content: { 'application/json': { schema: updateEarningSchema } } },
  },
  responses: { 200: { description: 'Updated earning' } },
});

registry.registerPath({
  method: 'delete',
  path: '/api/earnings/{id}',
  tags: ['Earnings'],
  security,
  summary: 'Soft delete earning',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Deleted confirmation' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/earning-types',
  tags: ['Earnings'],
  security,
  summary: 'List predefined and custom earning types',
  responses: { 200: { description: 'Earning types response' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/earning-types',
  tags: ['Earnings'],
  security,
  summary: 'Register a custom earning type',
  request: { body: { content: { 'application/json': { schema: createEarningTypeSchema } } } },
  responses: { 201: { description: 'Updated earning types response' } },
});

// Loans
registry.registerPath({
  method: 'get',
  path: '/api/loans',
  tags: ['Loans'],
  security,
  summary: 'List loans with RBI-safe search, summary, availableTypes, availableLenders',
  request: { query: loanQuerySchema },
  responses: { 200: { description: 'Loans list response' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/loans/{id}',
  tags: ['Loans'],
  security,
  summary: 'Get loan by ID with EMI payments',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Loan detail' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/loans',
  tags: ['Loans'],
  security,
  summary: 'Create loan (enforces RBI consent for loanAccountNumber/loanNumber)',
  request: { body: { content: { 'application/json': { schema: createLoanSchema } } } },
  responses: { 201: { description: 'Created loan' }, 400: jsonError('RBI consent or validation error') },
});

registry.registerPath({
  method: 'put',
  path: '/api/loans/{id}',
  tags: ['Loans'],
  security,
  summary: 'Update loan (purges sensitive numbers if consentGiven is revoked)',
  request: {
    params: uuidParamSchema,
    body: { content: { 'application/json': { schema: updateLoanSchema } } },
  },
  responses: { 200: { description: 'Updated loan' } },
});

registry.registerPath({
  method: 'delete',
  path: '/api/loans/{id}',
  tags: ['Loans'],
  security,
  summary: 'Soft delete loan',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Deleted confirmation' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/loans/{id}/payments',
  tags: ['Loans'],
  security,
  summary: 'Record loan EMI payment and update outstanding balance transactionally',
  request: {
    params: uuidParamSchema,
    body: { content: { 'application/json': { schema: createLoanPaymentSchema } } },
  },
  responses: { 201: { description: 'Updated loan with new payment' } },
});

registry.registerPath({
  method: 'put',
  path: '/api/loans/{id}/payments/{paymentId}',
  tags: ['Loans'],
  security,
  summary: 'Update loan payment status/amounts and reconcile outstanding balance',
  request: {
    params: loanPaymentParamsSchema,
    body: { content: { 'application/json': { schema: updateLoanPaymentSchema } } },
  },
  responses: { 200: { description: 'Updated loan' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/loan-types',
  tags: ['Loans'],
  security,
  summary: 'List predefined and custom loan types',
  responses: { 200: { description: 'Loan types response' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/loan-types',
  tags: ['Loans'],
  security,
  summary: 'Register a custom loan type',
  request: { body: { content: { 'application/json': { schema: createLoanTypeSchema } } } },
  responses: { 201: { description: 'Updated loan types response' } },
});

// Expenses
registry.registerPath({
  method: 'get',
  path: '/api/expenses',
  tags: ['Expenses'],
  security,
  summary: 'List expenses grouped by month with category & monthly metrics',
  request: { query: expenseQuerySchema },
  responses: { 200: { description: 'Expense list, month groups, and summary' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/expenses/{id}',
  tags: ['Expenses'],
  security,
  summary: 'Get expense by ID',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Expense detail' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/expenses',
  tags: ['Expenses'],
  security,
  summary: 'Create expense',
  request: { body: { content: { 'application/json': { schema: createExpenseSchema } } } },
  responses: { 201: { description: 'Created expense' } },
});

registry.registerPath({
  method: 'put',
  path: '/api/expenses/{id}',
  tags: ['Expenses'],
  security,
  summary: 'Update expense',
  request: {
    params: uuidParamSchema,
    body: { content: { 'application/json': { schema: updateExpenseSchema } } },
  },
  responses: { 200: { description: 'Updated expense' } },
});

registry.registerPath({
  method: 'delete',
  path: '/api/expenses/{id}',
  tags: ['Expenses'],
  security,
  summary: 'Soft delete expense',
  request: { params: uuidParamSchema },
  responses: { 200: { description: 'Deleted confirmation' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/expense-categories',
  tags: ['Expenses'],
  security,
  summary: 'List predefined and custom expense categories',
  responses: { 200: { description: 'Expense categories response' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/expense-categories',
  tags: ['Expenses'],
  security,
  summary: 'Register a custom expense category',
  request: { body: { content: { 'application/json': { schema: createExpenseCategorySchema } } } },
  responses: { 201: { description: 'Updated expense categories response' } },
});

// Dashboard
registry.registerPath({
  method: 'get',
  path: '/api/dashboard',
  tags: ['Dashboard'],
  security,
  summary: 'Get real-time aggregated dashboard time-series records, monthly goals, and KPIs',
  responses: { 200: { description: 'Dashboard data payload' } },
});

registry.registerPath({
  method: 'put',
  path: '/api/dashboard/goals',
  tags: ['Dashboard'],
  security,
  summary: 'Update monthly dashboard target goals',
  request: { body: { content: { 'application/json': { schema: updateDashboardGoalsSchema } } } },
  responses: { 200: { description: 'Updated goals' } },
});

export function buildOpenApiSpec() {
  const generator = new OpenApiGeneratorV3(registry.definitions);
  return generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Ledgerly Personal Finance API',
      version: '1.0.0',
      description:
        'Multi-user personal finance management backend for Ledgerly. All monetary values are stored in base currency INR.',
    },
    servers: [
      ...(env.PUBLIC_URL
        ? [{ url: env.PUBLIC_URL, description: 'Deployed API Server' }]
        : []),
      { url: '/', description: 'Current Origin' },
      { url: `http://localhost:${env.PORT}`, description: 'Local Development Server' },
    ],
  });
}
