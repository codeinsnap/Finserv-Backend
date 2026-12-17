import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { recurringService } from '../src/services/recurring.service';
import { cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Recurring Transactions Idempotency', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('executes recurring earnings, expenses, SIP contributions, and loan EMIs idempotently without duplicates', async () => {
    const { user } = await createTestUser('recurring');
    createdUserIds.push(user.id);

    const dueDate = new Date('2026-12-10T00:00:00.000Z');
    const refDate = new Date('2026-12-15T00:15:00+05:30');

    const masterEarning = await prisma.earning.create({
      data: {
        userId: user.id,
        type: 'SALARY',
        title: 'Monthly Salary',
        amount: 80000,
        date: new Date('2026-11-10T00:00:00.000Z'),
        isRecurring: true,
        frequency: 'monthly',
        nextRunDate: dueDate,
        status: 'received',
      },
    });

    const masterExpense = await prisma.expense.create({
      data: {
        userId: user.id,
        title: 'Monthly Rent',
        amount: 20000,
        date: new Date('2026-11-10T00:00:00.000Z'),
        category: 'RENT_HOUSING',
        paymentMode: 'Net Banking',
        isRecurring: true,
        frequency: 'monthly',
        nextRunDate: dueDate,
        status: 'paid',
      },
    });

    const sipInvestment = await prisma.investment.create({
      data: {
        userId: user.id,
        type: 'PPF',
        name: 'PPF Monthly',
        investedAmount: 50000,
        currentValue: 50000,
        startDate: new Date('2026-01-10T00:00:00.000Z'),
        status: 'active',
        isRecurring: true,
        recurringAmount: 5000,
        recurringDay: 10,
        nextRunDate: dueDate,
        details: {
          accountNumber: 'PPF-TEST-1',
          currentBalance: 50000,
          financialYearContribution: 30000,
          interestRate: 7.1,
          maturityDate: '2041-01-10',
          contributionFrequency: 'monthly',
        },
      },
    });

    const activeLoan = await prisma.loan.create({
      data: {
        userId: user.id,
        type: 'CAR_LOAN',
        name: 'Auto EMI Loan',
        lender: 'SBI',
        principalAmount: 300000,
        currentOutstanding: 120000,
        interestRate: 12,
        interestType: 'fixed',
        emiAmount: 10000,
        emiDueDate: 10,
        tenureMonths: 36,
        remainingTenureMonths: 12,
        startDate: new Date('2025-12-10T00:00:00.000Z'),
        endDate: new Date('2028-12-10T00:00:00.000Z'),
        status: 'active',
        consentGiven: false,
        autoDebit: true,
      },
    });

    // Run once
    const run1 = await recurringService.runAll(refDate);
    expect(run1.earningsCreated).toBeGreaterThanOrEqual(1);
    expect(run1.expensesCreated).toBeGreaterThanOrEqual(1);
    expect(run1.investmentContributionsCreated).toBeGreaterThanOrEqual(1);
    expect(run1.loanEmisCreated).toBeGreaterThanOrEqual(1);

    // Verify child rows and balances
    const earningsCountAfter1 = await prisma.earning.count({
      where: { userId: user.id, deletedAt: null },
    });
    const expensesCountAfter1 = await prisma.expense.count({
      where: { userId: user.id, deletedAt: null },
    });
    const updatedInv = await prisma.investment.findUniqueOrThrow({
      where: { id: sipInvestment.id },
      include: { contributions: true },
    });
    const updatedLoan = await prisma.loan.findUniqueOrThrow({
      where: { id: activeLoan.id },
      include: { payments: true },
    });

    expect(earningsCountAfter1).toBe(2);
    expect(expensesCountAfter1).toBe(2);
    expect(Number(updatedInv.investedAmount)).toBe(55000);
    expect(updatedInv.contributions.length).toBe(1);
    expect(updatedLoan.payments.length).toBe(1);
    // Monthly interest on 120,000 @ 12% = 1,200; principal = 8,800 -> outstanding = 111,200
    expect(Number(updatedLoan.currentOutstanding)).toBe(111200);

    // Run again immediately (simulating restart or duplicate cron trigger) -> must NOT create duplicates!
    await recurringService.runAll(refDate);

    // Even if nextRunDate is manually reset to dueDate, RecurringExecutionLog unique constraint blocks duplicate execution!
    await prisma.earning.update({
      where: { id: masterEarning.id },
      data: { nextRunDate: dueDate },
    });
    await prisma.expense.update({
      where: { id: masterExpense.id },
      data: { nextRunDate: dueDate },
    });

    const run3 = await recurringService.runAll(refDate);
    expect(run3.skippedAlreadyExecuted).toBeGreaterThanOrEqual(2);

    const earningsCountAfter3 = await prisma.earning.count({
      where: { userId: user.id, deletedAt: null },
    });
    const expensesCountAfter3 = await prisma.expense.count({
      where: { userId: user.id, deletedAt: null },
    });
    expect(earningsCountAfter3).toBe(2);
    expect(expensesCountAfter3).toBe(2);
  });
});
