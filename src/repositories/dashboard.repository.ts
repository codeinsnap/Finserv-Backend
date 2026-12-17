import type { FinanceKind } from '@prisma/client';
import { prisma } from '../config/prisma';
import { DEFAULT_DASHBOARD_GOALS } from '../constants/taxonomies';

export const dashboardRepository = {
  async getAggregationInputs(userId: string, minDate: Date) {
    const [user, earnings, expenses, investments, loans, loanPayments, goals] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, accountCreatedAt: true },
        }),
        prisma.earning.findMany({
          where: {
            userId,
            deletedAt: null,
            status: { not: 'cancelled' },
            date: { gte: minDate },
          },
          select: { id: true, amount: true, date: true },
        }),
        prisma.expense.findMany({
          where: {
            userId,
            deletedAt: null,
            date: { gte: minDate },
          },
          select: { id: true, amount: true, date: true },
        }),
        prisma.investment.findMany({
          where: {
            userId,
            deletedAt: null,
          },
          select: {
            id: true,
            status: true,
            investedAmount: true,
            currentValue: true,
            startDate: true,
            contributions: {
              where: { deletedAt: null },
              select: { amount: true, date: true },
            },
          },
        }),
        prisma.loan.findMany({
          where: {
            userId,
            deletedAt: null,
          },
          select: {
            id: true,
            status: true,
            currentOutstanding: true,
            emiAmount: true,
          },
        }),
        prisma.loanPayment.findMany({
          where: {
            loan: { userId, deletedAt: null },
            status: { in: ['paid', 'partially_paid'] },
            paymentDate: { gte: minDate },
          },
          select: { emiAmount: true, paymentDate: true },
        }),
        prisma.dashboardGoal.findMany({
          where: { userId },
        }),
      ]);

    return { user, earnings, expenses, investments, loans, loanPayments, goals };
  },

  async ensureDefaultGoals(userId: string) {
    const existing = await prisma.dashboardGoal.findMany({
      where: { userId },
    });
    if (existing.length > 0) return existing;

    await prisma.dashboardGoal.createMany({
      data: DEFAULT_DASHBOARD_GOALS.map((g) => ({
        userId,
        kind: g.kind,
        name: g.name,
        targetAmount: g.targetAmount,
        isLimit: g.isLimit,
      })),
      skipDuplicates: true,
    });

    return prisma.dashboardGoal.findMany({
      where: { userId },
    });
  },

  async upsertGoals(
    userId: string,
    goals: Array<{
      kind: FinanceKind;
      name?: string;
      targetAmount: number;
      isLimit?: boolean;
    }>,
  ) {
    await prisma.$transaction(
      goals.map((g) => {
        const defaultMeta = DEFAULT_DASHBOARD_GOALS.find((d) => d.kind === g.kind);
        return prisma.dashboardGoal.upsert({
          where: {
            userId_kind: { userId, kind: g.kind },
          },
          update: {
            ...(g.name !== undefined ? { name: g.name } : {}),
            targetAmount: g.targetAmount,
            ...(g.isLimit !== undefined ? { isLimit: g.isLimit } : {}),
          },
          create: {
            userId,
            kind: g.kind,
            name: g.name ?? defaultMeta?.name ?? `${g.kind} goal`,
            targetAmount: g.targetAmount,
            isLimit: g.isLimit ?? defaultMeta?.isLimit ?? false,
          },
        });
      }),
    );

    return prisma.dashboardGoal.findMany({
      where: { userId },
    });
  },
};
