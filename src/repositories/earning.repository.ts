import type { EarningFrequency, EarningStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { NotFoundError } from '../errors/AppError';

export interface EarningRepoFilters {
  type?: string;
  status?: EarningStatus;
  isRecurring?: boolean;
  tag?: string;
  dateFrom?: Date;
  dateTo?: Date;
}

export const earningRepository = {
  async findAllByUser(userId: string, filters: EarningRepoFilters = {}) {
    const where: Prisma.EarningWhereInput = {
      userId,
      deletedAt: null,
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.isRecurring !== undefined ? { isRecurring: filters.isRecurring } : {}),
      ...(filters.tag ? { tags: { has: filters.tag } } : {}),
      ...(filters.dateFrom || filters.dateTo
        ? {
            date: {
              ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
              ...(filters.dateTo ? { lte: filters.dateTo } : {}),
            },
          }
        : {}),
    };

    return prisma.earning.findMany({
      where,
      include: {
        history: {
          orderBy: { date: 'asc' },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
  },

  async findAllDistinctMetadata(userId: string) {
    return prisma.earning.findMany({
      where: { userId, deletedAt: null },
      select: { type: true, tags: true },
    });
  },

  async findById(userId: string, id: string) {
    return prisma.earning.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        history: {
          orderBy: { date: 'asc' },
        },
      },
    });
  },

  async create(
    userId: string,
    data: {
      type: string;
      title: string;
      amount: number;
      date: Date;
      isRecurring: boolean;
      frequency: EarningFrequency;
      nextRunDate?: Date | null;
      source?: string | null;
      notes?: string | null;
      tags: string[];
      status: EarningStatus;
      details?: Prisma.InputJsonValue;
      history?: Array<{ date: Date; amount: number; note?: string }>;
    },
  ) {
    return prisma.earning.create({
      data: {
        userId,
        type: data.type,
        title: data.title,
        amount: data.amount,
        date: data.date,
        isRecurring: data.isRecurring,
        frequency: data.frequency,
        nextRunDate: data.nextRunDate ?? null,
        source: data.source ?? null,
        notes: data.notes ?? null,
        tags: data.tags,
        status: data.status,
        details: data.details ?? undefined,
        ...(data.history && data.history.length > 0
          ? {
              history: {
                create: data.history.map((h) => ({
                  date: h.date,
                  amount: h.amount,
                  note: h.note ?? null,
                })),
              },
            }
          : {}),
      },
      include: {
        history: {
          orderBy: { date: 'asc' },
        },
      },
    });
  },

  async update(userId: string, id: string, data: Prisma.EarningUpdateInput) {
    const existing = await prisma.earning.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError('Earning not found');
    }

    return prisma.earning.update({
      where: { id },
      data,
      include: {
        history: {
          orderBy: { date: 'asc' },
        },
      },
    });
  },

  async softDelete(userId: string, id: string): Promise<boolean> {
    const existing = await prisma.earning.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return false;

    await prisma.earning.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return true;
  },
};
