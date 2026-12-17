import { Prisma } from '@prisma/client';
import { logger } from '../config/logger';
import { prisma } from '../config/prisma';
import { investmentRepository } from '../repositories/investment.repository';
import { loanRepository } from '../repositories/loan.repository';
import {
  addFrequencyToDate,
  computeMonthlyDayDate,
  formatDateOnly,
  getIstNowParts,
} from '../utils/date';
import { round2, toNumber } from '../utils/decimal';

export interface RecurringRunSummary {
  runDate: string;
  earningsCreated: number;
  expensesCreated: number;
  investmentContributionsCreated: number;
  loanEmisCreated: number;
  loanPaymentsMarkedOverdue: number;
  skippedAlreadyExecuted: number;
  errors: Array<{ entityType: string; sourceId: string; error: string }>;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export const recurringService = {
  async runAll(referenceDate: Date = new Date()): Promise<RecurringRunSummary> {
    const ist = getIstNowParts(referenceDate);
    const todayDate = ist.dateOnly;

    const summary: RecurringRunSummary = {
      runDate: ist.ymd,
      earningsCreated: 0,
      expensesCreated: 0,
      investmentContributionsCreated: 0,
      loanEmisCreated: 0,
      loanPaymentsMarkedOverdue: 0,
      skippedAlreadyExecuted: 0,
      errors: [],
    };

    // 1. Recurring Earnings
    const dueEarnings = await prisma.earning.findMany({
      where: {
        deletedAt: null,
        isRecurring: true,
        status: { not: 'cancelled' },
        frequency: { not: 'one_time' },
        nextRunDate: { lte: todayDate },
      },
    });

    for (const earning of dueEarnings) {
      if (!earning.nextRunDate) continue;
      const scheduledDate = earning.nextRunDate;
      try {
        const executed = await prisma.$transaction(async (tx) => {
          await tx.recurringExecutionLog.create({
            data: {
              userId: earning.userId,
              entityType: 'EARNING',
              sourceId: earning.id,
              scheduledDate,
              status: 'SUCCESS',
            },
          });

          const child = await tx.earning.create({
            data: {
              userId: earning.userId,
              type: earning.type,
              title: `${earning.title} (${formatDateOnly(scheduledDate)})`,
              amount: earning.amount,
              date: scheduledDate,
              isRecurring: false,
              frequency: 'one_time',
              source: earning.source,
              notes: earning.notes ?? `Auto-generated recurring earning from ${earning.id}`,
              tags: earning.tags,
              status: earning.status === 'received' ? 'received' : 'pending',
              details: earning.details ?? undefined,
            },
          });

          await tx.earningHistoryEntry.create({
            data: {
              earningId: earning.id,
              date: scheduledDate,
              amount: earning.amount,
              note: 'Auto-generated recurring cycle',
            },
          });

          const apiFreq = earning.frequency === 'one_time' ? 'monthly' : earning.frequency;
          const nextRun = addFrequencyToDate(scheduledDate, apiFreq);

          await tx.earning.update({
            where: { id: earning.id },
            data: {
              lastProcessedDate: scheduledDate,
              nextRunDate: nextRun,
            },
          });

          await tx.recurringExecutionLog.update({
            where: {
              entityType_sourceId_scheduledDate: {
                entityType: 'EARNING',
                sourceId: earning.id,
                scheduledDate,
              },
            },
            data: { createdEntityId: child.id },
          });

          return child;
        });

        if (executed) summary.earningsCreated += 1;
      } catch (err) {
        if (isUniqueViolation(err)) {
          summary.skippedAlreadyExecuted += 1;
        } else {
          summary.errors.push({
            entityType: 'EARNING',
            sourceId: earning.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // 2. Recurring Expenses
    const dueExpenses = await prisma.expense.findMany({
      where: {
        deletedAt: null,
        isRecurring: true,
        frequency: { not: 'one_time' },
        nextRunDate: { lte: todayDate },
      },
    });

    for (const expense of dueExpenses) {
      if (!expense.nextRunDate) continue;
      const scheduledDate = expense.nextRunDate;
      try {
        const executed = await prisma.$transaction(async (tx) => {
          await tx.recurringExecutionLog.create({
            data: {
              userId: expense.userId,
              entityType: 'EXPENSE',
              sourceId: expense.id,
              scheduledDate,
              status: 'SUCCESS',
            },
          });

          const child = await tx.expense.create({
            data: {
              userId: expense.userId,
              title: `${expense.title} (${formatDateOnly(scheduledDate)})`,
              amount: expense.amount,
              date: scheduledDate,
              category: expense.category,
              subcategory: expense.subcategory,
              paymentMode: expense.paymentMode,
              isRecurring: false,
              frequency: 'one_time',
              merchant: expense.merchant,
              notes: expense.notes ?? `Auto-generated recurring expense from ${expense.id}`,
              tags: expense.tags,
              status: expense.status,
            },
          });

          const apiFreq = expense.frequency === 'one_time' ? 'monthly' : expense.frequency;
          const nextRun = addFrequencyToDate(scheduledDate, apiFreq);

          await tx.expense.update({
            where: { id: expense.id },
            data: {
              lastProcessedDate: scheduledDate,
              nextRunDate: nextRun,
            },
          });

          await tx.recurringExecutionLog.update({
            where: {
              entityType_sourceId_scheduledDate: {
                entityType: 'EXPENSE',
                sourceId: expense.id,
                scheduledDate,
              },
            },
            data: { createdEntityId: child.id },
          });

          return child;
        });

        if (executed) summary.expensesCreated += 1;
      } catch (err) {
        if (isUniqueViolation(err)) {
          summary.skippedAlreadyExecuted += 1;
        } else {
          summary.errors.push({
            entityType: 'EXPENSE',
            sourceId: expense.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // 3. Recurring Investment Contributions (SIP / PPF / NPS)
    const dueInvestments = await prisma.investment.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        isRecurring: true,
        recurringAmount: { gt: 0 },
        nextRunDate: { lte: todayDate },
      },
    });

    for (const inv of dueInvestments) {
      if (!inv.nextRunDate || !inv.recurringAmount) continue;
      const scheduledDate = inv.nextRunDate;
      const amount = toNumber(inv.recurringAmount);
      if (amount <= 0) continue;

      try {
        await prisma.$transaction(async (tx) => {
          await tx.recurringExecutionLog.create({
            data: {
              userId: inv.userId,
              entityType: 'INVESTMENT_CONTRIBUTION',
              sourceId: inv.id,
              scheduledDate,
              status: 'SUCCESS',
            },
          });

          const nextRun = addFrequencyToDate(scheduledDate, 'monthly');
          const { contribution } = await investmentRepository.addContributionTx(
            tx,
            inv.userId,
            inv.id,
            {
              amount,
              date: scheduledDate,
              note: 'Automated monthly SIP/recurring contribution',
            },
            {
              lastProcessedDate: scheduledDate,
              nextRunDate: nextRun,
            },
          );

          await tx.recurringExecutionLog.update({
            where: {
              entityType_sourceId_scheduledDate: {
                entityType: 'INVESTMENT_CONTRIBUTION',
                sourceId: inv.id,
                scheduledDate,
              },
            },
            data: { createdEntityId: contribution.id },
          });
        });

        summary.investmentContributionsCreated += 1;
      } catch (err) {
        if (isUniqueViolation(err)) {
          summary.skippedAlreadyExecuted += 1;
        } else {
          summary.errors.push({
            entityType: 'INVESTMENT_CONTRIBUTION',
            sourceId: inv.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // 4. Loan Monthly EMI Auto-Creation & Overdue Check
    const activeLoans = await prisma.loan.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        currentOutstanding: { gt: 0 },
      },
    });

    for (const loan of activeLoans) {
      const scheduledDate = computeMonthlyDayDate(ist.year, ist.month, loan.emiDueDate);
      if (scheduledDate > todayDate || scheduledDate < loan.startDate) {
        continue;
      }

      try {
        await prisma.$transaction(async (tx) => {
          await tx.recurringExecutionLog.create({
            data: {
              userId: loan.userId,
              entityType: 'LOAN_EMI',
              sourceId: loan.id,
              scheduledDate,
              status: 'SUCCESS',
            },
          });

          const outstanding = toNumber(loan.currentOutstanding);
          const monthlyRate = toNumber(loan.interestRate) / 100 / 12;
          const interestComponent = round2(outstanding * monthlyRate);
          const scheduledEmi = toNumber(loan.emiAmount);
          const emiAmount = round2(Math.min(scheduledEmi, outstanding + interestComponent));
          const cappedInterest = round2(Math.min(emiAmount, interestComponent));
          const principalComponent = round2(Math.max(0, emiAmount - cappedInterest));

          const { payment } = await loanRepository.addPaymentTx(tx, loan.userId, loan.id, {
            paymentDate: scheduledDate,
            emiAmount,
            principalComponent,
            interestComponent: cappedInterest,
            status: loan.autoDebit ? 'paid' : 'pending',
            paymentMode: loan.autoDebit ? 'auto-debit' : 'pending',
            notes: 'Automated monthly EMI cycle',
          });

          await tx.recurringExecutionLog.update({
            where: {
              entityType_sourceId_scheduledDate: {
                entityType: 'LOAN_EMI',
                sourceId: loan.id,
                scheduledDate,
              },
            },
            data: { createdEntityId: payment.id },
          });
        });

        summary.loanEmisCreated += 1;
      } catch (err) {
        if (isUniqueViolation(err)) {
          summary.skippedAlreadyExecuted += 1;
        } else {
          summary.errors.push({
            entityType: 'LOAN_EMI',
            sourceId: loan.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Mark past-due pending loan payments (older than 3-day grace window) as overdue
    const graceCutoff = new Date(
      Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), todayDate.getUTCDate() - 3),
    );
    const overdueRes = await prisma.loanPayment.updateMany({
      where: {
        status: 'pending',
        paymentDate: { lt: graceCutoff },
        loan: {
          deletedAt: null,
          status: 'active',
        },
      },
      data: { status: 'overdue' },
    });
    summary.loanPaymentsMarkedOverdue = overdueRes.count;

    logger.info({ summary }, 'Recurring transactions job completed');
    return summary;
  },
};
