import type { Investment, InvestmentContribution, InvestmentStatus, Prisma } from '@prisma/client';
import { PREDEFINED_INVESTMENT_TYPES } from '../constants/taxonomies';
import { BadRequestError, NotFoundError } from '../errors/AppError';
import { auditRepository } from '../repositories/audit.repository';
import { investmentRepository } from '../repositories/investment.repository';
import { taxonomyRepository } from '../repositories/taxonomy.repository';
import { investmentDetailsMap } from '../schemas/investment.schema';
import { computeMonthlyDayDate, formatDateOnly, getIstNowParts, parseDateOnly } from '../utils/date';
import { round2, toNumber } from '../utils/decimal';
import { normalizeTaxonomyKey } from '../utils/normalize';

type InvestmentWithContributions = Investment & {
  contributions: InvestmentContribution[];
};

export function serializeInvestment(inv: InvestmentWithContributions) {
  return {
    id: inv.id,
    userId: inv.userId,
    type: inv.type,
    name: inv.name,
    investedAmount: toNumber(inv.investedAmount),
    currentValue: toNumber(inv.currentValue),
    startDate: formatDateOnly(inv.startDate),
    status: inv.status,
    isRecurring: inv.isRecurring,
    ...(inv.recurringAmount !== null ? { recurringAmount: toNumber(inv.recurringAmount) } : {}),
    ...(inv.recurringDay !== null ? { recurringDay: inv.recurringDay } : {}),
    ...(inv.notes ? { notes: inv.notes } : {}),
    details: inv.details as Record<string, unknown>,
    contributions: inv.contributions.map((c) => ({
      id: c.id,
      date: formatDateOnly(c.date),
      amount: toNumber(c.amount),
      ...(c.note ? { note: c.note } : {}),
    })),
    createdAt: inv.createdAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
  };
}

function getInvestmentSearchableText(inv: ReturnType<typeof serializeInvestment>): string {
  const parts: string[] = [inv.name, inv.notes ?? '', inv.type, inv.status];
  const d = inv.details ?? {};

  switch (inv.type) {
    case 'FD':
      parts.push(String(d.bankName ?? ''), String(d.interestPayout ?? ''));
      break;
    case 'STOCK':
      parts.push(String(d.symbol ?? ''), String(d.exchange ?? ''), String(d.sector ?? ''));
      break;
    case 'MF':
      parts.push(
        String(d.schemeName ?? ''),
        String(d.fundHouse ?? ''),
        String(d.folioNumber ?? ''),
        String(d.schemeCode ?? ''),
        String(d.category ?? ''),
      );
      break;
    case 'PPF':
      parts.push(String(d.accountNumber ?? ''));
      break;
    case 'NPS':
      parts.push(String(d.pran ?? ''), String(d.fundManager ?? ''), String(d.tier ?? ''));
      break;
    default:
      for (const val of Object.values(d)) {
        if (typeof val === 'string' || typeof val === 'number') {
          parts.push(String(val));
        }
      }
  }

  return parts.join(' ').toLowerCase();
}

function computeNextInvestmentRunDate(
  isRecurring: boolean,
  startDate: Date,
  recurringDay?: number | null,
): Date | null {
  if (!isRecurring) return null;
  const istToday = getIstNowParts();
  const day = recurringDay ?? Math.min(28, startDate.getUTCDate());
  let candidate = computeMonthlyDayDate(istToday.year, istToday.month, day);
  if (candidate <= istToday.dateOnly) {
    const nextMonth = istToday.month === 12 ? 1 : istToday.month + 1;
    const nextYear = istToday.month === 12 ? istToday.year + 1 : istToday.year;
    candidate = computeMonthlyDayDate(nextYear, nextMonth, day);
  }
  return candidate;
}

export const investmentService = {
  async list(
    userId: string,
    filters: {
      type?: string;
      status?: string;
      search?: string;
      startDateFrom?: string;
      startDateTo?: string;
    } = {},
  ) {
    const normalizedType =
      filters.type && filters.type !== 'ALL' ? normalizeTaxonomyKey(filters.type) : undefined;
    const status =
      filters.status && filters.status !== 'ALL'
        ? (filters.status as InvestmentStatus)
        : undefined;

    const rows = await investmentRepository.findAllByUser(userId, {
      type: normalizedType,
      status,
      startDateFrom: filters.startDateFrom ? parseDateOnly(filters.startDateFrom) : undefined,
      startDateTo: filters.startDateTo ? parseDateOnly(filters.startDateTo) : undefined,
    });

    const serialized = rows.map(serializeInvestment);
    const search = filters.search?.trim().toLowerCase() ?? '';
    const filtered = search
      ? serialized.filter((item) => getInvestmentSearchableText(item).includes(search))
      : serialized;

    const totalInvested = round2(filtered.reduce((sum, item) => sum + item.investedAmount, 0));
    const totalCurrentValue = round2(filtered.reduce((sum, item) => sum + item.currentValue, 0));
    const totalReturns = round2(totalCurrentValue - totalInvested);
    const returnPercentage =
      totalInvested > 0 ? round2((totalReturns / totalInvested) * 100) : 0;

    return {
      items: filtered,
      summary: {
        totalInvested,
        totalCurrentValue,
        totalReturns,
        returnPercentage,
        count: filtered.length,
      },
    };
  },

  async getById(userId: string, id: string) {
    const row = await investmentRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Investment not found');
    }
    return serializeInvestment(row);
  },

  async create(
    userId: string,
    input: {
      type: string;
      name: string;
      investedAmount: number;
      currentValue: number;
      startDate: string;
      status: InvestmentStatus;
      isRecurring: boolean;
      recurringAmount?: number;
      recurringDay?: number;
      notes?: string;
      details: Record<string, unknown>;
      initialContribution?: { amount: number; date: string; note?: string };
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const normalizedType = normalizeTaxonomyKey(input.type);
    const startDate = parseDateOnly(input.startDate);
    const recurringDay = input.isRecurring
      ? (input.recurringDay ?? Math.min(28, startDate.getUTCDate()))
      : null;

    if (
      !(PREDEFINED_INVESTMENT_TYPES as readonly string[]).includes(normalizedType)
    ) {
      await taxonomyRepository.upsertCustom(userId, 'INVESTMENT_TYPE', normalizedType);
    }

    const created = await investmentRepository.create(userId, {
      type: normalizedType,
      name: input.name,
      investedAmount: round2(input.investedAmount),
      currentValue: round2(input.currentValue),
      startDate,
      status: input.status,
      isRecurring: input.isRecurring,
      recurringAmount: input.recurringAmount !== undefined ? round2(input.recurringAmount) : null,
      recurringDay,
      nextRunDate: computeNextInvestmentRunDate(input.isRecurring, startDate, recurringDay),
      notes: input.notes ?? null,
      details: input.details as Prisma.InputJsonValue,
      initialContribution: input.initialContribution
        ? {
            amount: round2(input.initialContribution.amount),
            date: parseDateOnly(input.initialContribution.date),
            note: input.initialContribution.note,
          }
        : undefined,
    });

    await auditRepository.log({
      userId,
      entityType: 'Investment',
      entityId: created.id,
      action: 'CREATED',
      metadata: { type: normalizedType, name: created.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeInvestment(created);
  },

  async update(
    userId: string,
    id: string,
    input: {
      name?: string;
      investedAmount?: number;
      currentValue?: number;
      startDate?: string;
      status?: InvestmentStatus;
      isRecurring?: boolean;
      recurringAmount?: number | null;
      recurringDay?: number | null;
      notes?: string | null;
      details?: Record<string, unknown>;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const existing = await investmentRepository.findById(userId, id);
    if (!existing) {
      throw new NotFoundError('Investment not found');
    }

    let mergedDetails = existing.details as Record<string, unknown>;
    if (input.details) {
      mergedDetails = { ...mergedDetails, ...input.details };
      if ((PREDEFINED_INVESTMENT_TYPES as readonly string[]).includes(existing.type)) {
        const schema = investmentDetailsMap[existing.type as keyof typeof investmentDetailsMap];
        const validated = schema.safeParse(mergedDetails);
        if (!validated.success) {
          throw new BadRequestError(
            validated.error.issues[0]?.message ?? 'Invalid investment details',
            validated.error.issues,
          );
        }
        mergedDetails = validated.data as Record<string, unknown>;
      }
    }

    const nextIsRecurring = input.isRecurring ?? existing.isRecurring;
    const nextStartDate = input.startDate ? parseDateOnly(input.startDate) : existing.startDate;
    const nextRecurringDay =
      input.recurringDay !== undefined
        ? input.recurringDay
        : (existing.recurringDay ?? Math.min(28, nextStartDate.getUTCDate()));

    const updated = await investmentRepository.update(userId, id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.investedAmount !== undefined
        ? { investedAmount: round2(input.investedAmount) }
        : {}),
      ...(input.currentValue !== undefined ? { currentValue: round2(input.currentValue) } : {}),
      ...(input.startDate !== undefined ? { startDate: nextStartDate } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.isRecurring !== undefined ? { isRecurring: nextIsRecurring } : {}),
      ...(input.recurringAmount !== undefined
        ? {
            recurringAmount:
              input.recurringAmount !== null ? round2(input.recurringAmount) : null,
          }
        : {}),
      ...(input.recurringDay !== undefined ? { recurringDay: input.recurringDay } : {}),
      ...(input.isRecurring !== undefined ||
      input.recurringDay !== undefined ||
      input.startDate !== undefined
        ? {
            nextRunDate: computeNextInvestmentRunDate(
              nextIsRecurring,
              nextStartDate,
              nextRecurringDay,
            ),
          }
        : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.details !== undefined
        ? { details: mergedDetails as Prisma.InputJsonValue }
        : {}),
    });

    await auditRepository.log({
      userId,
      entityType: 'Investment',
      entityId: id,
      action: 'UPDATED',
      metadata: { status: updated.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeInvestment(updated);
  },

  async remove(
    userId: string,
    id: string,
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const deleted = await investmentRepository.softDelete(userId, id);
    if (!deleted) {
      throw new NotFoundError('Investment not found');
    }

    await auditRepository.log({
      userId,
      entityType: 'Investment',
      entityId: id,
      action: 'DELETED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true, id };
  },

  async addContribution(
    userId: string,
    id: string,
    input: { amount: number; date: string; note?: string },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const { updated, contribution } = await investmentRepository.addContribution(userId, id, {
      amount: input.amount,
      date: parseDateOnly(input.date),
      note: input.note,
    });

    await auditRepository.log({
      userId,
      entityType: 'InvestmentContribution',
      entityId: contribution.id,
      action: 'CONTRIBUTION_ADDED',
      metadata: { investmentId: id, amount: input.amount },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeInvestment(updated);
  },

  async getTypes(userId: string) {
    const predefined = [...PREDEFINED_INVESTMENT_TYPES];
    const predefinedSet = new Set<string>(predefined);
    const [storedCustom, usedRows] = await Promise.all([
      taxonomyRepository.listByKind(userId, 'INVESTMENT_TYPE'),
      investmentRepository.findAllByUser(userId),
    ]);

    const customSet = new Set<string>();
    for (const item of storedCustom) {
      if (!predefinedSet.has(item)) customSet.add(item);
    }
    for (const row of usedRows) {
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
    const predefinedSet = new Set<string>(PREDEFINED_INVESTMENT_TYPES);
    if (!predefinedSet.has(normalized)) {
      await taxonomyRepository.upsertCustom(userId, 'INVESTMENT_TYPE', normalized);
    }
    return this.getTypes(userId);
  },
};
