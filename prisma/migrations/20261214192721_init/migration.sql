-- CreateEnum
CREATE TYPE "InvestmentStatus" AS ENUM ('active', 'matured', 'closed');

-- CreateEnum
CREATE TYPE "PriceSlot" AS ENUM ('MORNING_0900', 'EVENING_1600', 'MF_NAV_2300', 'MANUAL');

-- CreateEnum
CREATE TYPE "EarningStatus" AS ENUM ('received', 'pending', 'cancelled');

-- CreateEnum
CREATE TYPE "EarningFrequency" AS ENUM ('one-time', 'weekly', 'monthly', 'quarterly', 'yearly');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('active', 'closed', 'foreclosed', 'defaulted');

-- CreateEnum
CREATE TYPE "LoanInterestType" AS ENUM ('fixed', 'floating');

-- CreateEnum
CREATE TYPE "LoanPaymentStatus" AS ENUM ('paid', 'pending', 'overdue', 'partially-paid');

-- CreateEnum
CREATE TYPE "ConsentAction" AS ENUM ('GRANTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "ExpenseFrequency" AS ENUM ('one-time', 'weekly', 'monthly', 'yearly');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('paid', 'pending');

-- CreateEnum
CREATE TYPE "TaxonomyKind" AS ENUM ('EARNING_TYPE', 'LOAN_TYPE', 'EXPENSE_CATEGORY', 'INVESTMENT_TYPE');

-- CreateEnum
CREATE TYPE "FinanceKind" AS ENUM ('earning', 'expense', 'investment', 'savings', 'loan');

-- CreateEnum
CREATE TYPE "RecurringEntityType" AS ENUM ('EARNING', 'EXPENSE', 'INVESTMENT_CONTRIBUTION', 'LOAN_EMI');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'Personal account',
    "initials" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "joined" TEXT NOT NULL,
    "accountCreatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedByTokenId" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Investment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "investedAmount" DECIMAL(14,2) NOT NULL,
    "currentValue" DECIMAL(14,2) NOT NULL,
    "startDate" DATE NOT NULL,
    "status" "InvestmentStatus" NOT NULL DEFAULT 'active',
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "recurringAmount" DECIMAL(14,2),
    "recurringDay" INTEGER,
    "nextRunDate" DATE,
    "lastProcessedDate" DATE,
    "notes" TEXT,
    "details" JSONB NOT NULL,
    "lastPriceUpdateAt" TIMESTAMP(3),
    "lastPriceSlot" "PriceSlot",
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Investment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentContribution" (
    "id" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentPriceHistory" (
    "id" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "symbolOrCode" TEXT NOT NULL,
    "assetType" TEXT NOT NULL,
    "price" DECIMAL(18,4) NOT NULL,
    "previousPrice" DECIMAL(18,4),
    "slot" "PriceSlot" NOT NULL,
    "source" TEXT NOT NULL,
    "priceDate" DATE NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentPriceHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Earning" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "frequency" "EarningFrequency" NOT NULL DEFAULT 'one-time',
    "nextRunDate" DATE,
    "lastProcessedDate" DATE,
    "source" TEXT,
    "notes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "EarningStatus" NOT NULL DEFAULT 'received',
    "details" JSONB,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Earning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EarningHistoryEntry" (
    "id" TEXT NOT NULL,
    "earningId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EarningHistoryEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lender" TEXT NOT NULL,
    "loanAccountNumber" TEXT,
    "loanNumber" TEXT,
    "principalAmount" DECIMAL(14,2) NOT NULL,
    "currentOutstanding" DECIMAL(14,2) NOT NULL,
    "interestRate" DECIMAL(6,3) NOT NULL,
    "interestType" "LoanInterestType" NOT NULL DEFAULT 'fixed',
    "emiAmount" DECIMAL(14,2) NOT NULL,
    "emiDueDate" INTEGER NOT NULL,
    "tenureMonths" INTEGER NOT NULL,
    "remainingTenureMonths" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "LoanStatus" NOT NULL DEFAULT 'active',
    "totalPaidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalInterestPaid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "collateral" TEXT,
    "notes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "consentGiven" BOOLEAN NOT NULL DEFAULT false,
    "consentGivenAt" TIMESTAMP(3),
    "autoDebit" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanPayment" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "paymentDate" DATE NOT NULL,
    "emiAmount" DECIMAL(14,2) NOT NULL,
    "principalComponent" DECIMAL(14,2),
    "interestComponent" DECIMAL(14,2),
    "status" "LoanPaymentStatus" NOT NULL DEFAULT 'paid',
    "paymentMode" TEXT NOT NULL,
    "transactionReference" TEXT,
    "lateFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "outstandingAfterPayment" DECIMAL(14,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoanPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "subcategory" TEXT,
    "paymentMode" TEXT NOT NULL,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "frequency" "ExpenseFrequency" NOT NULL DEFAULT 'one-time',
    "nextRunDate" DATE,
    "lastProcessedDate" DATE,
    "merchant" TEXT,
    "notes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ExpenseStatus" NOT NULL DEFAULT 'paid',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomTaxonomy" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "TaxonomyKind" NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomTaxonomy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DashboardGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "FinanceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "targetAmount" DECIMAL(14,2) NOT NULL,
    "isLimit" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringExecutionLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entityType" "RecurringEntityType" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "scheduledDate" DATE NOT NULL,
    "createdEntityId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "details" JSONB,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringExecutionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "action" "ConsentAction" NOT NULL,
    "fieldsCovered" TEXT[],
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_revokedAt_idx" ON "RefreshToken"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE INDEX "Investment_userId_deletedAt_idx" ON "Investment"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "Investment_userId_type_deletedAt_idx" ON "Investment"("userId", "type", "deletedAt");

-- CreateIndex
CREATE INDEX "Investment_userId_status_deletedAt_idx" ON "Investment"("userId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Investment_userId_startDate_idx" ON "Investment"("userId", "startDate");

-- CreateIndex
CREATE INDEX "Investment_isRecurring_status_nextRunDate_deletedAt_idx" ON "Investment"("isRecurring", "status", "nextRunDate", "deletedAt");

-- CreateIndex
CREATE INDEX "InvestmentContribution_investmentId_date_idx" ON "InvestmentContribution"("investmentId", "date");

-- CreateIndex
CREATE INDEX "InvestmentContribution_userId_date_idx" ON "InvestmentContribution"("userId", "date");

-- CreateIndex
CREATE INDEX "InvestmentPriceHistory_investmentId_fetchedAt_idx" ON "InvestmentPriceHistory"("investmentId", "fetchedAt");

-- CreateIndex
CREATE INDEX "InvestmentPriceHistory_symbolOrCode_priceDate_idx" ON "InvestmentPriceHistory"("symbolOrCode", "priceDate");

-- CreateIndex
CREATE INDEX "InvestmentPriceHistory_userId_fetchedAt_idx" ON "InvestmentPriceHistory"("userId", "fetchedAt");

-- CreateIndex
CREATE INDEX "Earning_userId_deletedAt_idx" ON "Earning"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "Earning_userId_date_deletedAt_idx" ON "Earning"("userId", "date", "deletedAt");

-- CreateIndex
CREATE INDEX "Earning_userId_status_deletedAt_idx" ON "Earning"("userId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Earning_userId_type_deletedAt_idx" ON "Earning"("userId", "type", "deletedAt");

-- CreateIndex
CREATE INDEX "Earning_isRecurring_status_nextRunDate_deletedAt_idx" ON "Earning"("isRecurring", "status", "nextRunDate", "deletedAt");

-- CreateIndex
CREATE INDEX "EarningHistoryEntry_earningId_date_idx" ON "EarningHistoryEntry"("earningId", "date");

-- CreateIndex
CREATE INDEX "Loan_userId_deletedAt_idx" ON "Loan"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "Loan_userId_status_deletedAt_idx" ON "Loan"("userId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Loan_userId_type_deletedAt_idx" ON "Loan"("userId", "type", "deletedAt");

-- CreateIndex
CREATE INDEX "Loan_userId_lender_idx" ON "Loan"("userId", "lender");

-- CreateIndex
CREATE INDEX "Loan_status_emiDueDate_deletedAt_idx" ON "Loan"("status", "emiDueDate", "deletedAt");

-- CreateIndex
CREATE INDEX "LoanPayment_loanId_paymentDate_idx" ON "LoanPayment"("loanId", "paymentDate");

-- CreateIndex
CREATE INDEX "LoanPayment_loanId_status_idx" ON "LoanPayment"("loanId", "status");

-- CreateIndex
CREATE INDEX "Expense_userId_deletedAt_idx" ON "Expense"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "Expense_userId_date_deletedAt_idx" ON "Expense"("userId", "date", "deletedAt");

-- CreateIndex
CREATE INDEX "Expense_userId_category_deletedAt_idx" ON "Expense"("userId", "category", "deletedAt");

-- CreateIndex
CREATE INDEX "Expense_userId_status_deletedAt_idx" ON "Expense"("userId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Expense_isRecurring_nextRunDate_deletedAt_idx" ON "Expense"("isRecurring", "nextRunDate", "deletedAt");

-- CreateIndex
CREATE INDEX "CustomTaxonomy_userId_kind_idx" ON "CustomTaxonomy"("userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "CustomTaxonomy_userId_kind_name_key" ON "CustomTaxonomy"("userId", "kind", "name");

-- CreateIndex
CREATE INDEX "DashboardGoal_userId_idx" ON "DashboardGoal"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DashboardGoal_userId_kind_key" ON "DashboardGoal"("userId", "kind");

-- CreateIndex
CREATE INDEX "RecurringExecutionLog_userId_executedAt_idx" ON "RecurringExecutionLog"("userId", "executedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringExecutionLog_entityType_sourceId_scheduledDate_key" ON "RecurringExecutionLog"("entityType", "sourceId", "scheduledDate");

-- CreateIndex
CREATE INDEX "ConsentLog_userId_createdAt_idx" ON "ConsentLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ConsentLog_loanId_createdAt_idx" ON "ConsentLog"("loanId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investment" ADD CONSTRAINT "Investment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentContribution" ADD CONSTRAINT "InvestmentContribution_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentContribution" ADD CONSTRAINT "InvestmentContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentPriceHistory" ADD CONSTRAINT "InvestmentPriceHistory_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentPriceHistory" ADD CONSTRAINT "InvestmentPriceHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Earning" ADD CONSTRAINT "Earning_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EarningHistoryEntry" ADD CONSTRAINT "EarningHistoryEntry_earningId_fkey" FOREIGN KEY ("earningId") REFERENCES "Earning"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanPayment" ADD CONSTRAINT "LoanPayment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomTaxonomy" ADD CONSTRAINT "CustomTaxonomy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardGoal" ADD CONSTRAINT "DashboardGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExecutionLog" ADD CONSTRAINT "RecurringExecutionLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentLog" ADD CONSTRAINT "ConsentLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentLog" ADD CONSTRAINT "ConsentLog_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
