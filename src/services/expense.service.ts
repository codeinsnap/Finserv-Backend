import type { Expense, ExpenseFrequency, ExpenseStatus } from '@prisma/client';
import { PREDEFINED_EXPENSE_CATEGORIES } from '../constants/taxonomies';
import { NotFoundError } from '../errors/AppError';
import { auditRepository } from '../repositories/audit.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { taxonomyRepository } from '../repositories/taxonomy.repository';
import {
  computeInitialNextRunDate,
  formatDateOnly,
  formatMonthKeyLabel,
  getIstNowParts,
  parseDateOnly,
} from '../utils/date';
import { round2, toNumber } from '../utils/decimal';
import { normalizeTags, normalizeTaxonomyKey } from '../utils/normalize';

function toApiFrequency(freq: ExpenseFrequency): 'one-time' | 'weekly' | 'monthly' | 'yearly' {
  return freq === 'one_time' ? 'one-time' : freq;
}

function toDbFrequency(freq: 'one-time' | 'weekly' | 'monthly' | 'yearly'): ExpenseFrequency {
  return freq === 'one-time' ? 'one_time' : freq;
}

export function serializeExpense(item: Expense) {
  return {
    id: item.id,
    userId: item.userId,
    title: item.title,
    amount: toNumber(item.amount),
    date: formatDateOnly(item.date),
    category: item.category,
    ...(item.subcategory ? { subcategory: item.subcategory } : {}),
    paymentMode: item.paymentMode,
    isRecurring: item.isRecurring,
    frequency: toApiFrequency(item.frequency),
    ...(item.merchant ? { merchant: item.merchant } : {}),
    ...(item.notes ? { notes: item.notes } : {}),
    tags: item.tags,
    status: item.status,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

type SerializedExpense = ReturnType<typeof serializeExpense>;

export interface ExpenseMonthGroup {
  monthKey: string;
  label: string;
  totalAmount: number;
  count: number;
  items: SerializedExpense[];
}

function getExpenseSearchableText(exp: SerializedExpense): string {
  return [
    exp.title,
    exp.merchant ?? '',
    exp.category,
    exp.subcategory ?? '',
    exp.paymentMode,
    exp.notes ?? '',
    ...exp.tags,
  ]
    .join(' ')
    .toLowerCase();
}

function groupExpensesByMonth(items: SerializedExpense[]): ExpenseMonthGroup[] {
  const map = new Map<string, SerializedExpense[]>();

  for (const item of items) {
    const monthKey = item.date.slice(0, 7);
    const bucket = map.get(monthKey);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(monthKey, [item]);
    }
  }

  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([monthKey, monthItems]) => {
      const sortedItems = [...monthItems].sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
      });
      const totalAmount = round2(sortedItems.reduce((sum, entry) => sum + entry.amount, 0));
      return {
        monthKey,
        label: formatMonthKeyLabel(monthKey),
        totalAmount,
        count: sortedItems.length,
        items: sortedItems,
      };
    });
}

function getCurrentAndLastMonthKeys(): { thisMonthKey: string; lastMonthKey: string } {
  const ist = getIstNowParts();
  const prevMonth = ist.month === 1 ? 12 : ist.month - 1;
  const prevYear = ist.month === 1 ? ist.year - 1 : ist.year;

  return {
    thisMonthKey: `${ist.year}-${String(ist.month).padStart(2, '0')}`,
    lastMonthKey: `${prevYear}-${String(prevMonth).padStart(2, '0')}`,
  };
}

export const expenseService = {
  async list(
    userId: string,
    filters: {
      category?: string;
      paymentMode?: string;
      recurring?: 'ALL' | 'recurring' | 'one-time';
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    } = {},
  ) {
    const normalizedCategory =
      filters.category && filters.category !== 'ALL'
        ? normalizeTaxonomyKey(filters.category, 'MISCELLANEOUS')
        : undefined;
    const paymentMode =
      filters.paymentMode && filters.paymentMode !== 'ALL' ? filters.paymentMode : undefined;
    const isRecurring =
      filters.recurring === 'recurring'
        ? true
        : filters.recurring === 'one-time'
          ? false
          : undefined;

    const [rows, categoriesSummary] = await Promise.all([
      expenseRepository.findAllByUser(userId, {
        category: normalizedCategory,
        paymentMode,
        isRecurring,
        dateFrom: filters.dateFrom ? parseDateOnly(filters.dateFrom) : undefined,
        dateTo: filters.dateTo ? parseDateOnly(filters.dateTo) : undefined,
      }),
      this.getCategories(userId),
    ]);

    const serialized = rows.map(serializeExpense);
    const search = filters.search?.trim().toLowerCase() ?? '';
    const filtered = search
      ? serialized.filter((item) => getExpenseSearchableText(item).includes(search))
      : serialized;

    const sorted = [...filtered].sort((a, b) => b.date.localeCompare(a.date));
    const months = groupExpensesByMonth(sorted);

    const { thisMonthKey, lastMonthKey } = getCurrentAndLastMonthKeys();
    const thisMonthGroup = months.find((m) => m.monthKey === thisMonthKey);
    const lastMonthGroup = months.find((m) => m.monthKey === lastMonthKey);

    const thisMonthTotal = round2(thisMonthGroup?.totalAmount ?? 0);
    const lastMonthTotal = round2(lastMonthGroup?.totalAmount ?? 0);
    const totalFilteredAmount = round2(sorted.reduce((sum, item) => sum + item.amount, 0));
    const averageMonthlyExpense =
      months.length > 0 ? round2(totalFilteredAmount / months.length) : 0;

    let highestCategory: { category: string; amount: number; percentage: number } | null = null;
    const currentMonthItems = thisMonthGroup?.items ?? [];
    if (currentMonthItems.length > 0 && thisMonthTotal > 0) {
      const categoryTotals = new Map<string, number>();
      for (const entry of currentMonthItems) {
        const key = normalizeTaxonomyKey(entry.category, 'MISCELLANEOUS');
        categoryTotals.set(key, round2((categoryTotals.get(key) ?? 0) + entry.amount));
      }

      let topCat = '';
      let topAmt = -1;
      for (const [cat, amt] of categoryTotals.entries()) {
        if (amt > topAmt) {
          topCat = cat;
          topAmt = amt;
        }
      }

      if (topCat) {
        highestCategory = {
          category: topCat,
          amount: topAmt,
          percentage: round2((topAmt / thisMonthTotal) * 100),
        };
      }
    }

    return {
      items: sorted,
      months,
      summary: {
        thisMonthTotal,
        lastMonthTotal,
        averageMonthlyExpense,
        highestCategory,
        totalFilteredAmount,
        totalCount: sorted.length,
        monthCount: months.length,
      },
      availableCategories: categoriesSummary.all,
    };
  },

  async getById(userId: string, id: string) {
    const row = await expenseRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Expense not found');
    }
    return serializeExpense(row);
  },

  async create(
    userId: string,
    input: {
      title: string;
      amount: number;
      date: string;
      category: string;
      subcategory?: string;
      paymentMode: string;
      isRecurring: boolean;
      frequency: 'one-time' | 'weekly' | 'monthly' | 'yearly';
      merchant?: string;
      notes?: string;
      tags?: string[];
      status: ExpenseStatus;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const normalizedCategory = normalizeTaxonomyKey(input.category, 'MISCELLANEOUS');
    const effectiveFrequency = input.isRecurring ? input.frequency : 'one-time';
    const parsedDate = parseDateOnly(input.date);

    if (!(PREDEFINED_EXPENSE_CATEGORIES as readonly string[]).includes(normalizedCategory)) {
      await taxonomyRepository.upsertCustom(userId, 'EXPENSE_CATEGORY', normalizedCategory);
    }

    const nextRunDate = input.isRecurring
      ? computeInitialNextRunDate(parsedDate, effectiveFrequency)
      : null;

    const created = await expenseRepository.create(userId, {
      title: input.title,
      amount: round2(input.amount),
      date: parsedDate,
      category: normalizedCategory,
      subcategory: input.subcategory ?? null,
      paymentMode: input.paymentMode,
      isRecurring: input.isRecurring,
      frequency: toDbFrequency(effectiveFrequency),
      nextRunDate,
      merchant: input.merchant ?? null,
      notes: input.notes ?? null,
      tags: normalizeTags(input.tags),
      status: input.status,
    });

    await auditRepository.log({
      userId,
      entityType: 'Expense',
      entityId: created.id,
      action: 'CREATED',
      metadata: { category: normalizedCategory, amount: input.amount },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeExpense(created);
  },

  async update(
    userId: string,
    id: string,
    input: {
      title?: string;
      amount?: number;
      date?: string;
      category?: string;
      subcategory?: string | null;
      paymentMode?: string;
      isRecurring?: boolean;
      frequency?: 'one-time' | 'weekly' | 'monthly' | 'yearly';
      merchant?: string | null;
      notes?: string | null;
      tags?: string[];
      status?: ExpenseStatus;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const existing = await expenseRepository.findById(userId, id);
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    const nextCategory = input.category
      ? normalizeTaxonomyKey(input.category, 'MISCELLANEOUS')
      : existing.category;
    if (!(PREDEFINED_EXPENSE_CATEGORIES as readonly string[]).includes(nextCategory)) {
      await taxonomyRepository.upsertCustom(userId, 'EXPENSE_CATEGORY', nextCategory);
    }

    const nextIsRecurring = input.isRecurring ?? existing.isRecurring;
    const rawFreq = input.frequency ?? toApiFrequency(existing.frequency);
    const effectiveFrequency = nextIsRecurring ? rawFreq : 'one-time';
    const nextDate = input.date ? parseDateOnly(input.date) : existing.date;

    const shouldRecomputeSchedule =
      input.isRecurring !== undefined ||
      input.frequency !== undefined ||
      input.date !== undefined;

    const updated = await expenseRepository.update(userId, id, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.amount !== undefined ? { amount: round2(input.amount) } : {}),
      ...(input.date !== undefined ? { date: nextDate } : {}),
      category: nextCategory,
      ...(input.subcategory !== undefined ? { subcategory: input.subcategory } : {}),
      ...(input.paymentMode !== undefined ? { paymentMode: input.paymentMode } : {}),
      isRecurring: nextIsRecurring,
      frequency: toDbFrequency(effectiveFrequency),
      ...(shouldRecomputeSchedule
        ? {
            nextRunDate: nextIsRecurring
              ? computeInitialNextRunDate(nextDate, effectiveFrequency)
              : null,
          }
        : {}),
      ...(input.merchant !== undefined ? { merchant: input.merchant } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    });

    await auditRepository.log({
      userId,
      entityType: 'Expense',
      entityId: id,
      action: 'UPDATED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeExpense(updated);
  },

  async remove(
    userId: string,
    id: string,
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const deleted = await expenseRepository.softDelete(userId, id);
    if (!deleted) {
      throw new NotFoundError('Expense not found');
    }

    await auditRepository.log({
      userId,
      entityType: 'Expense',
      entityId: id,
      action: 'DELETED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true, id };
  },

  async getCategories(userId: string) {
    const predefined = [...PREDEFINED_EXPENSE_CATEGORIES];
    const predefinedSet = new Set<string>(predefined);
    const [storedCustom, usedCategories] = await Promise.all([
      taxonomyRepository.listByKind(userId, 'EXPENSE_CATEGORY'),
      expenseRepository.findAllDistinctCategories(userId),
    ]);

    const customSet = new Set<string>();
    for (const item of storedCustom) {
      if (!predefinedSet.has(item)) customSet.add(item);
    }
    for (const cat of usedCategories) {
      const normalized = normalizeTaxonomyKey(cat, 'MISCELLANEOUS');
      if (!predefinedSet.has(normalized)) customSet.add(normalized);
    }

    const custom = [...customSet].sort((a, b) => a.localeCompare(b));
    return {
      predefined,
      custom,
      all: [...predefined, ...custom],
    };
  },

  async registerCustomCategory(userId: string, rawCategory: string) {
    const normalized = normalizeTaxonomyKey(rawCategory, 'MISCELLANEOUS');
    const predefinedSet = new Set<string>(PREDEFINED_EXPENSE_CATEGORIES);
    if (!predefinedSet.has(normalized)) {
      await taxonomyRepository.upsertCustom(userId, 'EXPENSE_CATEGORY', normalized);
    }
    return this.getCategories(userId);
  },
};
