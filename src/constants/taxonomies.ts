export const PREDEFINED_INVESTMENT_TYPES = ['FD', 'STOCK', 'MF', 'PPF', 'NPS'] as const;
export type PredefinedInvestmentType = (typeof PREDEFINED_INVESTMENT_TYPES)[number];

export const INVESTMENT_STATUSES = ['active', 'matured', 'closed'] as const;
export type InvestmentStatusType = (typeof INVESTMENT_STATUSES)[number];

export const PREDEFINED_EARNING_TYPES = [
  'SALARY',
  'INTRADAY_TRADING',
  'FREELANCING',
  'YOUTUBE',
  'INSTAGRAM',
  'OTHER',
] as const;
export type PredefinedEarningType = (typeof PREDEFINED_EARNING_TYPES)[number];

export const EARNING_STATUSES = ['received', 'pending', 'cancelled'] as const;
export const EARNING_FREQUENCIES = ['one-time', 'weekly', 'monthly', 'quarterly', 'yearly'] as const;

export const PREDEFINED_LOAN_TYPES = [
  'HOME_LOAN',
  'CAR_LOAN',
  'TWO_WHEELER_LOAN',
  'PERSONAL_LOAN',
  'BUSINESS_LOAN',
  'EDUCATION_LOAN',
  'GOLD_LOAN',
  'OTHER',
] as const;
export type PredefinedLoanType = (typeof PREDEFINED_LOAN_TYPES)[number];

export const LOAN_STATUSES = ['active', 'closed', 'foreclosed', 'defaulted'] as const;
export const LOAN_INTEREST_TYPES = ['fixed', 'floating'] as const;
export const LOAN_PAYMENT_STATUSES = ['paid', 'pending', 'overdue', 'partially-paid'] as const;
export const LOAN_PAYMENT_MODES = ['auto-debit', 'UPI', 'NEFT/RTGS', 'cheque', 'cash', 'card'] as const;

export const PREDEFINED_EXPENSE_CATEGORIES = [
  'RENT_HOUSING',
  'FOOD_GROCERIES',
  'UTILITIES',
  'TRANSPORTATION',
  'ENTERTAINMENT',
  'HEALTHCARE',
  'EDUCATION',
  'SHOPPING',
  'SUBSCRIPTIONS',
  'INSURANCE',
  'TRAVEL',
  'PERSONAL_CARE',
  'MISCELLANEOUS',
] as const;
export type PredefinedExpenseCategory = (typeof PREDEFINED_EXPENSE_CATEGORIES)[number];

export const EXPENSE_PAYMENT_MODES = [
  'UPI',
  'Cash',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'Wallet',
  'Other',
] as const;

export const EXPENSE_FREQUENCIES = ['one-time', 'weekly', 'monthly', 'yearly'] as const;
export const EXPENSE_STATUSES = ['paid', 'pending'] as const;

export const DEFAULT_DASHBOARD_GOALS = [
  { kind: 'earning' as const, name: 'Monthly earning target', targetAmount: 90000, isLimit: false },
  { kind: 'investment' as const, name: 'Investment target', targetAmount: 25000, isLimit: false },
  { kind: 'savings' as const, name: 'Savings target', targetAmount: 30000, isLimit: false },
  { kind: 'expense' as const, name: 'Expense limit', targetAmount: 50000, isLimit: true },
  { kind: 'loan' as const, name: 'Loan repayment target', targetAmount: 15000, isLimit: false },
];
