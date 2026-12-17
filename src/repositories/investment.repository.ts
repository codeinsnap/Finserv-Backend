import type { InvestmentStatus, PriceSlot, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { NotFoundError } from '../errors/AppError';
import { round2, round4, toNumber } from '../utils/decimal';

export interface InvestmentRepoFilters {
  type?: string;
  status?: InvestmentStatus;
  startDateFrom?: Date;
  startDateTo?: Date;
}

export const investmentRepository = {
  async findAllByUser(userId: string, filters: InvestmentRepoFilters = {}) {
    const where: Prisma.InvestmentWhereInput = {
      userId,
      deletedAt: null,
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.startDateFrom || filters.startDateTo
        ? {
            startDate: {
              ...(filters.startDateFrom ? { gte: filters.startDateFrom } : {}),
              ...(filters.startDateTo ? { lte: filters.startDateTo } : {}),
            },
          }
        : {}),
    };

    return prisma.investment.findMany({
      where,
      include: {
        contributions: {
          where: { deletedAt: null },
          orderBy: { date: 'asc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
  },

  async findById(userId: string, id: string) {
    return prisma.investment.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        contributions: {
          where: { deletedAt: null },
          orderBy: { date: 'asc' },
        },
      },
    });
  },

  async create(
    userId: string,
    data: {
      type: string;
      name: string;
      investedAmount: number;
      currentValue: number;
      startDate: Date;
      status: InvestmentStatus;
      isRecurring: boolean;
      recurringAmount?: number | null;
      recurringDay?: number | null;
      nextRunDate?: Date | null;
      notes?: string | null;
      details: Prisma.InputJsonValue;
      initialContribution?: {
        amount: number;
        date: Date;
        note?: string;
      };
    },
  ) {
    return prisma.$transaction(async (tx) => {
      const investment = await tx.investment.create({
        data: {
          userId,
          type: data.type,
          name: data.name,
          investedAmount: data.investedAmount,
          currentValue: data.currentValue,
          startDate: data.startDate,
          status: data.status,
          isRecurring: data.isRecurring,
          recurringAmount: data.recurringAmount ?? null,
          recurringDay: data.recurringDay ?? null,
          nextRunDate: data.nextRunDate ?? null,
          notes: data.notes ?? null,
          details: data.details,
        },
      });

      if (data.initialContribution) {
        await tx.investmentContribution.create({
          data: {
            investmentId: investment.id,
            userId,
            date: data.initialContribution.date,
            amount: data.initialContribution.amount,
            note: data.initialContribution.note ?? null,
          },
        });
      }

      return tx.investment.findUniqueOrThrow({
        where: { id: investment.id },
        include: {
          contributions: {
            where: { deletedAt: null },
            orderBy: { date: 'asc' },
          },
        },
      });
    });
  },

  async update(
    userId: string,
    id: string,
    data: Prisma.InvestmentUpdateInput,
  ) {
    const existing = await prisma.investment.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundError('Investment not found');
    }

    return prisma.investment.update({
      where: { id },
      data,
      include: {
        contributions: {
          where: { deletedAt: null },
          orderBy: { date: 'asc' },
        },
      },
    });
  },

  async softDelete(userId: string, id: string): Promise<boolean> {
    const existing = await prisma.investment.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return false;

    const now = new Date();
    await prisma.$transaction([
      prisma.investmentContribution.updateMany({
        where: { investmentId: id, userId, deletedAt: null },
        data: { deletedAt: now },
      }),
      prisma.investment.update({
        where: { id },
        data: { deletedAt: now },
      }),
    ]);

    return true;
  },

  async addContributionTx(
    tx: Prisma.TransactionClient,
    userId: string,
    investmentId: string,
    payload: { amount: number; date: Date; note?: string },
    extraInvestmentUpdate?: Prisma.InvestmentUpdateInput,
  ) {
    const existing = await tx.investment.findFirst({
      where: { id: investmentId, userId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundError('Investment not found');
    }

    const amount = round2(payload.amount);
    const currentInvested = toNumber(existing.investedAmount);
    const currentVal = toNumber(existing.currentValue);
    const newInvested = round2(currentInvested + amount);
    const newCurrentValue = round2(currentVal + amount);

    const existingDetails = (existing.details ?? {}) as Record<string, unknown>;
    let nextDetails: Record<string, unknown> = { ...existingDetails };

    if (existing.type === 'PPF') {
      const currentBalance = toNumber(existingDetails.currentBalance as number | undefined);
      const fyContrib = toNumber(existingDetails.financialYearContribution as number | undefined);
      nextDetails = {
        ...existingDetails,
        currentBalance: round2(currentBalance + amount),
        financialYearContribution: round2(fyContrib + amount),
      };
    } else if (existing.type === 'NPS') {
      const currentCorpus = toNumber(existingDetails.currentCorpus as number | undefined);
      nextDetails = {
        ...existingDetails,
        currentCorpus: round2(currentCorpus + amount),
        contributionAmount: amount,
      };
    } else if (existing.type === 'MF') {
      const nav = toNumber(existingDetails.nav as number | undefined);
      if (nav > 0) {
        const addedUnits = amount / nav;
        const currentUnits = toNumber(existingDetails.units as number | undefined);
        const totalUnits = round4(currentUnits + addedUnits);
        nextDetails = {
          ...existingDetails,
          units: totalUnits,
          averagePurchaseNav: totalUnits > 0 ? round2(newInvested / totalUnits) : 0,
        };
      }
    }

    const contribution = await tx.investmentContribution.create({
      data: {
        investmentId,
        userId,
        date: payload.date,
        amount,
        note: payload.note?.trim() || null,
      },
    });

    const updated = await tx.investment.update({
      where: { id: investmentId },
      data: {
        investedAmount: newInvested,
        currentValue: newCurrentValue,
        details: nextDetails as Prisma.InputJsonValue,
        ...extraInvestmentUpdate,
      },
      include: {
        contributions: {
          where: { deletedAt: null },
          orderBy: { date: 'asc' },
        },
      },
    });

    return { updated, contribution };
  },

  async addContribution(
    userId: string,
    investmentId: string,
    payload: { amount: number; date: Date; note?: string },
  ) {
    return prisma.$transaction((tx) =>
      this.addContributionTx(tx, userId, investmentId, payload),
    );
  },

  async findActiveByTypes(types: string[], userId?: string, investmentId?: string) {
    return prisma.investment.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        type: { in: types },
        ...(userId ? { userId } : {}),
        ...(investmentId ? { id: investmentId } : {}),
      },
    });
  },

  async applyPriceUpdate(data: {
    investmentId: string;
    userId: string;
    symbolOrCode: string;
    assetType: 'STOCK' | 'MF';
    newPrice: number;
    previousPrice: number | null;
    newCurrentValue: number;
    nextDetails: Prisma.InputJsonValue;
    slot: PriceSlot;
    source: string;
    priceDate: Date;
    fetchedAt: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.investment.update({
        where: { id: data.investmentId },
        data: {
          currentValue: data.newCurrentValue,
          details: data.nextDetails,
          lastPriceUpdateAt: data.fetchedAt,
          lastPriceSlot: data.slot,
        },
      });

      await tx.investmentPriceHistory.create({
        data: {
          investmentId: data.investmentId,
          userId: data.userId,
          symbolOrCode: data.symbolOrCode,
          assetType: data.assetType,
          price: data.newPrice,
          previousPrice: data.previousPrice,
          slot: data.slot,
          source: data.source,
          priceDate: data.priceDate,
          fetchedAt: data.fetchedAt,
        },
      });

      return updated;
    });
  },
};
