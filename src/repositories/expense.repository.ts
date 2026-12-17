import type { ExpenseFrequency, ExpenseStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { NotFoundError } from '../errors/AppError';

export interface ExpenseRepoFilters {
  category?: string;
  paymentMode?: string;
  isRecurring?: boolean;
  dateFrom?: Date;
  dateTo?: Date;
}

export const expenseRepository = {
  async findAllByUser(userId: string, filters: ExpenseRepoFilters = {}) {
    const where: Prisma.ExpenseWhereInput = {
      userId,
      deletedAt: null,
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.paymentMode ? { paymentMode: filters.paymentMode } : {}),
      ...(filters.isRecurring !== undefined ? { isRecurring: filters.isRecurring } : {}),
      ...(filters.dateFrom || filters.dateTo
        ? {
            date: {
              ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
              ...(filters.dateTo ? { lte: filters.dateTo } : {}),
            },
          }
        : {}),
    };

    return prisma.expense.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
  },

  async findAllDistinctCategories(userId: string): Promise<string[]> {
    const rows = await prisma.expense.findMany({
      where: { userId, deletedAt: null },
      distinct: ['category'],
      select: { category: true },
    });
    return rows.map((r) => r.category);
  },

  async findById(userId: string, id: string) {
    return prisma.expense.findFirst({
      where: { id, userId, deletedAt: null },
    });
  },

  async create(
    userId: string,
    data: {
      title: string;
      amount: number;
      date: Date;
      category: string;
      subcategory?: string | null;
      paymentMode: string;
      isRecurring: boolean;
      frequency: ExpenseFrequency;
      nextRunDate?: Date | null;
      merchant?: string | null;
      notes?: string | null;
      tags: string[];
      status: ExpenseStatus;
    },
  ) {
    return prisma.expense.create({
      data: {
        userId,
        title: data.title,
        amount: data.amount,
        date: data.date,
        category: data.category,
        subcategory: data.subcategory ?? null,
        paymentMode: data.paymentMode,
        isRecurring: data.isRecurring,
        frequency: data.frequency,
        nextRunDate: data.nextRunDate ?? null,
        merchant: data.merchant ?? null,
        notes: data.notes ?? null,
        tags: data.tags,
        status: data.status,
      },
    });
  },

  async update(userId: string, id: string, data: Prisma.ExpenseUpdateInput) {
    const existing = await prisma.expense.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    return prisma.expense.update({
      where: { id },
      data,
    });
  },

  async softDelete(userId: string, id: string): Promise<boolean> {
    const existing = await prisma.expense.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return false;

    await prisma.expense.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return true;
  },
};
