import { Prisma, type Earning, type EarningFrequency, type EarningHistoryEntry, type EarningStatus } from '@prisma/client';
import { PREDEFINED_EARNING_TYPES } from '../constants/taxonomies';
import { BadRequestError, NotFoundError } from '../errors/AppError';
import { auditRepository } from '../repositories/audit.repository';
import { earningRepository } from '../repositories/earning.repository';
import { taxonomyRepository } from '../repositories/taxonomy.repository';
import { customEarningDetailsSchema, earningDetailsSchemas } from '../schemas/earning.schema';
import {
  computeInitialNextRunDate,
  formatDateOnly,
  getIstNowParts,
  parseDateOnly,
} from '../utils/date';
import { round2, toNumber } from '../utils/decimal';
import { normalizeTags, normalizeTaxonomyKey } from '../utils/normalize';

type EarningWithHistory = Earning & {
  history: EarningHistoryEntry[];
};

function toApiFrequency(freq: EarningFrequency): 'one-time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' {
  return freq === 'one_time' ? 'one-time' : freq;
}

function toDbFrequency(freq: 'one-time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'): EarningFrequency {
  return freq === 'one-time' ? 'one_time' : freq;
}

export function serializeEarning(item: EarningWithHistory) {
  return {
    id: item.id,
    userId: item.userId,
    type: item.type,
    title: item.title,
    amount: toNumber(item.amount),
    date: formatDateOnly(item.date),
    isRecurring: item.isRecurring,
    frequency: toApiFrequency(item.frequency),
    ...(item.source ? { source: item.source } : {}),
    ...(item.notes ? { notes: item.notes } : {}),
    tags: item.tags,
    status: item.status,
    ...(item.details !== null && item.details !== undefined
      ? { details: item.details as Record<string, unknown> }
      : {}),
    history: item.history.map((h) => ({
      id: h.id,
      date: formatDateOnly(h.date),
      amount: toNumber(h.amount),
      ...(h.note ? { note: h.note } : {}),
    })),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function getEarningSearchableText(item: ReturnType<typeof serializeEarning>): string {
  const parts: string[] = [
    item.title,
    item.type,
    item.source ?? '',
    item.notes ?? '',
    ...item.tags,
  ];
  if (item.details && typeof item.details === 'object') {
    for (const val of Object.values(item.details)) {
      if (typeof val === 'string' || typeof val === 'number') {
        parts.push(String(val));
      }
    }
  }
  return parts.join(' ').toLowerCase();
}

export const earningService = {
  async list(
    userId: string,
    filters: {
      type?: string;
      status?: string;
      recurring?: 'ALL' | 'recurring' | 'one-time';
      tag?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
    } = {},
  ) {
    const normalizedType =
      filters.type && filters.type !== 'ALL' ? normalizeTaxonomyKey(filters.type) : undefined;
    const status =
      filters.status && filters.status !== 'ALL' ? (filters.status as EarningStatus) : undefined;
    const isRecurring =
      filters.recurring === 'recurring'
        ? true
        : filters.recurring === 'one-time'
          ? false
          : undefined;
    const normalizedTag =
      filters.tag && filters.tag.trim().toLowerCase() !== 'all'
        ? filters.tag.trim().toLowerCase()
        : undefined;

    const [rows, metadataRows, typesSummary] = await Promise.all([
      earningRepository.findAllByUser(userId, {
        type: normalizedType,
        status,
        isRecurring,
        tag: normalizedTag,
        dateFrom: filters.dateFrom ? parseDateOnly(filters.dateFrom) : undefined,
        dateTo: filters.dateTo ? parseDateOnly(filters.dateTo) : undefined,
      }),
      earningRepository.findAllDistinctMetadata(userId),
      this.getTypes(userId),
    ]);

    const serialized = rows.map(serializeEarning);
    const search = filters.search?.trim().toLowerCase() ?? '';
    const filtered = search
      ? serialized.filter((item) => getEarningSearchableText(item).includes(search))
      : serialized;

    const istNow = getIstNowParts();
    const currentYear = istNow.year;
    const currentMonth = istNow.month;

    // Exclude cancelled earnings from totals and breakdowns
    const activeItems = filtered.filter((item) => item.status !== 'cancelled');
    const totalEarnings = round2(activeItems.reduce((sum, item) => sum + item.amount, 0));

    const thisMonthEarnings = round2(
      activeItems.reduce((sum, item) => {
        const [yStr, mStr] = item.date.split('-');
        if (Number(yStr) === currentYear && Number(mStr) === currentMonth) {
          return sum + item.amount;
        }
        return sum;
      }, 0),
    );

    const pendingItems = filtered.filter((item) => item.status === 'pending');
    const pendingAmount = round2(pendingItems.reduce((sum, item) => sum + item.amount, 0));
    const receivedCount = filtered.filter((item) => item.status === 'received').length;

    const typeTotals = new Map<string, { total: number; count: number }>();
    for (const item of activeItems) {
      const key = normalizeTaxonomyKey(item.type);
      const curr = typeTotals.get(key) ?? { total: 0, count: 0 };
      typeTotals.set(key, {
        total: round2(curr.total + item.amount),
        count: curr.count + 1,
      });
    }

    const positiveSum = [...typeTotals.values()].reduce(
      (sum, entry) => sum + Math.max(0, entry.total),
      0,
    );

    const breakdownByType = [...typeTotals.entries()]
      .map(([type, stats]) => ({
        type,
        total: stats.total,
        count: stats.count,
        percentage:
          positiveSum > 0 && stats.total > 0 ? round2((stats.total / positiveSum) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const tagSet = new Set<string>();
    for (const row of metadataRows) {
      for (const tag of row.tags) {
        if (tag.trim()) tagSet.add(tag.trim().toLowerCase());
      }
    }

    return {
      items: filtered,
      summary: {
        totalEarnings,
        thisMonthEarnings,
        pendingAmount,
        receivedCount,
        pendingCount: pendingItems.length,
        count: filtered.length,
        breakdownByType,
      },
      availableTypes: typesSummary.all,
      availableTags: [...tagSet].sort((a, b) => a.localeCompare(b)),
    };
  },

  async getById(userId: string, id: string) {
    const row = await earningRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Earning not found');
    }
    return serializeEarning(row);
  },

  async create(
    userId: string,
    input: {
      type: string;
      title: string;
      amount: number;
      date: string;
      isRecurring: boolean;
      frequency: 'one-time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
      source?: string;
      notes?: string;
      tags?: string[];
      status: EarningStatus;
      details?: Record<string, unknown>;
      history?: Array<{ date: string; amount: number; note?: string }>;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const normalizedType = normalizeTaxonomyKey(input.type);
    const effectiveFrequency = input.isRecurring ? input.frequency : 'one-time';
    const parsedDate = parseDateOnly(input.date);

    if (!(PREDEFINED_EARNING_TYPES as readonly string[]).includes(normalizedType)) {
      await taxonomyRepository.upsertCustom(userId, 'EARNING_TYPE', normalizedType);
    }

    const nextRunDate = input.isRecurring
      ? computeInitialNextRunDate(parsedDate, effectiveFrequency)
      : null;

    const created = await earningRepository.create(userId, {
      type: normalizedType,
      title: input.title,
      amount: round2(input.amount),
      date: parsedDate,
      isRecurring: input.isRecurring,
      frequency: toDbFrequency(effectiveFrequency),
      nextRunDate,
      source: input.source ?? null,
      notes: input.notes ?? null,
      tags: normalizeTags(input.tags),
      status: input.status,
      details: input.details as Prisma.InputJsonValue | undefined,
      history: input.history?.map((h) => ({
        date: parseDateOnly(h.date),
        amount: round2(h.amount),
        note: h.note,
      })),
    });

    await auditRepository.log({
      userId,
      entityType: 'Earning',
      entityId: created.id,
      action: 'CREATED',
      metadata: { type: normalizedType, amount: input.amount },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeEarning(created);
  },

  async update(
    userId: string,
    id: string,
    input: {
      type?: string;
      title?: string;
      amount?: number;
      date?: string;
      isRecurring?: boolean;
      frequency?: 'one-time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
      source?: string | null;
      notes?: string | null;
      tags?: string[];
      status?: EarningStatus;
      details?: Record<string, unknown> | null;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const existing = await earningRepository.findById(userId, id);
    if (!existing) {
      throw new NotFoundError('Earning not found');
    }

    const nextType = input.type ? normalizeTaxonomyKey(input.type) : existing.type;
    if (!(PREDEFINED_EARNING_TYPES as readonly string[]).includes(nextType)) {
      await taxonomyRepository.upsertCustom(userId, 'EARNING_TYPE', nextType);
    }

    const nextIsRecurring = input.isRecurring ?? existing.isRecurring;
    const rawFreq = input.frequency ?? toApiFrequency(existing.frequency);
    const effectiveFrequency = nextIsRecurring ? rawFreq : 'one-time';
    const nextDate = input.date ? parseDateOnly(input.date) : existing.date;

    if (input.details !== undefined && input.details !== null) {
      const schema =
        earningDetailsSchemas[nextType as keyof typeof earningDetailsSchemas] ??
        customEarningDetailsSchema;
      const parsedDetails = schema.safeParse(input.details);
      if (!parsedDetails.success) {
        throw new BadRequestError(
          parsedDetails.error.issues[0]?.message ?? 'Invalid earning details',
          parsedDetails.error.issues,
        );
      }
    }

    const shouldRecomputeSchedule =
      input.isRecurring !== undefined ||
      input.frequency !== undefined ||
      input.date !== undefined;

    const updated = await earningRepository.update(userId, id, {
      ...(input.type !== undefined ? { type: nextType } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.amount !== undefined ? { amount: round2(input.amount) } : {}),
      ...(input.date !== undefined ? { date: nextDate } : {}),
      isRecurring: nextIsRecurring,
      frequency: toDbFrequency(effectiveFrequency),
      ...(shouldRecomputeSchedule
        ? {
            nextRunDate: nextIsRecurring
              ? computeInitialNextRunDate(nextDate, effectiveFrequency)
              : null,
          }
        : {}),
      ...(input.source !== undefined ? { source: input.source } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.details !== undefined
        ? {
            details:
              input.details === null
                ? Prisma.DbNull
                : (input.details as Prisma.InputJsonValue),
          }
        : {}),
    });

    await auditRepository.log({
      userId,
      entityType: 'Earning',
      entityId: id,
      action: 'UPDATED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeEarning(updated);
  },

  async remove(
    userId: string,
    id: string,
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const deleted = await earningRepository.softDelete(userId, id);
    if (!deleted) {
      throw new NotFoundError('Earning not found');
    }

    await auditRepository.log({
      userId,
      entityType: 'Earning',
      entityId: id,
      action: 'DELETED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true, id };
  },

  async getTypes(userId: string) {
    const predefined = [...PREDEFINED_EARNING_TYPES];
    const predefinedSet = new Set<string>(predefined);
    const [storedCustom, metadataRows] = await Promise.all([
      taxonomyRepository.listByKind(userId, 'EARNING_TYPE'),
      earningRepository.findAllDistinctMetadata(userId),
    ]);

    const customSet = new Set<string>();
    for (const item of storedCustom) {
      if (!predefinedSet.has(item)) customSet.add(item);
    }
    for (const row of metadataRows) {
      const normalized = normalizeTaxonomyKey(row.type);
      if (!predefinedSet.has(normalized)) customSet.add(normalized);
    }

    const custom = [...customSet].sort((a, b) => a.localeCompare(b));
    return {
      predefined,
      custom,
      all: [...predefined, ...custom],
    };
  },

  async registerCustomType(userId: string, rawType: string) {
    const normalized = normalizeTaxonomyKey(rawType);
    const predefinedSet = new Set<string>(PREDEFINED_EARNING_TYPES);
    if (!predefinedSet.has(normalized)) {
      await taxonomyRepository.upsertCustom(userId, 'EARNING_TYPE', normalized);
    }
    return this.getTypes(userId);
  },
};
