import type {
  ConsentAction,
  Loan,
  LoanInterestType,
  LoanPayment,
  LoanPaymentStatus,
  LoanStatus,
} from '@prisma/client';
import { PREDEFINED_LOAN_TYPES } from '../constants/taxonomies';
import { BadRequestError, NotFoundError } from '../errors/AppError';
import { auditRepository } from '../repositories/audit.repository';
import { loanRepository } from '../repositories/loan.repository';
import { taxonomyRepository } from '../repositories/taxonomy.repository';
import { formatDateOnly, parseDateOnly } from '../utils/date';
import { round2, toNumber } from '../utils/decimal';
import { normalizeTags, normalizeTaxonomyKey } from '../utils/normalize';

type LoanWithPayments = Loan & {
  payments: LoanPayment[];
};

function toApiPaymentStatus(
  status: LoanPaymentStatus,
): 'paid' | 'pending' | 'overdue' | 'partially-paid' {
  return status === 'partially_paid' ? 'partially-paid' : status;
}

function toDbPaymentStatus(
  status: 'paid' | 'pending' | 'overdue' | 'partially-paid',
): LoanPaymentStatus {
  return status === 'partially-paid' ? 'partially_paid' : status;
}

export function serializeLoanPayment(p: LoanPayment) {
  return {
    id: p.id,
    loanId: p.loanId,
    paymentDate: formatDateOnly(p.paymentDate),
    emiAmount: toNumber(p.emiAmount),
    ...(p.principalComponent !== null
      ? { principalComponent: toNumber(p.principalComponent) }
      : {}),
    ...(p.interestComponent !== null
      ? { interestComponent: toNumber(p.interestComponent) }
      : {}),
    status: toApiPaymentStatus(p.status),
    paymentMode: p.paymentMode,
    ...(p.transactionReference ? { transactionReference: p.transactionReference } : {}),
    lateFee: toNumber(p.lateFee),
    ...(p.notes ? { notes: p.notes } : {}),
    ...(p.outstandingAfterPayment !== null
      ? { outstandingAfterPayment: toNumber(p.outstandingAfterPayment) }
      : {}),
    createdAt: p.createdAt.toISOString(),
  };
}

export function serializeLoan(loan: LoanWithPayments) {
  return {
    id: loan.id,
    userId: loan.userId,
    type: loan.type,
    name: loan.name,
    lender: loan.lender,
    ...(loan.consentGiven && loan.loanAccountNumber
      ? { loanAccountNumber: loan.loanAccountNumber }
      : {}),
    ...(loan.consentGiven && loan.loanNumber ? { loanNumber: loan.loanNumber } : {}),
    principalAmount: toNumber(loan.principalAmount),
    currentOutstanding: toNumber(loan.currentOutstanding),
    interestRate: toNumber(loan.interestRate),
    interestType: loan.interestType,
    emiAmount: toNumber(loan.emiAmount),
    emiDueDate: loan.emiDueDate,
    tenureMonths: loan.tenureMonths,
    remainingTenureMonths: loan.remainingTenureMonths,
    startDate: formatDateOnly(loan.startDate),
    endDate: formatDateOnly(loan.endDate),
    status: loan.status,
    totalPaidAmount: toNumber(loan.totalPaidAmount),
    totalInterestPaid: toNumber(loan.totalInterestPaid),
    ...(loan.collateral ? { collateral: loan.collateral } : {}),
    ...(loan.notes ? { notes: loan.notes } : {}),
    tags: loan.tags,
    consentGiven: loan.consentGiven,
    consentGivenAt: loan.consentGivenAt ? loan.consentGivenAt.toISOString() : null,
    autoDebit: loan.autoDebit,
    payments: loan.payments.map(serializeLoanPayment),
    createdAt: loan.createdAt.toISOString(),
    updatedAt: loan.updatedAt.toISOString(),
  };
}

function enforceRbiConsentOnFields(
  consentGiven: boolean,
  consentGivenAt: string | Date | null | undefined,
  loanAccountNumber?: string | null,
  loanNumber?: string | null,
): {
  consentGiven: boolean;
  consentGivenAt: Date | null;
  loanAccountNumber: string | null;
  loanNumber: string | null;
} {
  const acct = loanAccountNumber?.trim() || null;
  const num = loanNumber?.trim() || null;

  if (!consentGiven) {
    if (acct || num) {
      throw new BadRequestError(
        'Explicit consent is required under RBI guidelines before storing loan account or sanction numbers.',
        { fields: [acct ? 'loanAccountNumber' : null, num ? 'loanNumber' : null].filter(Boolean) },
        'RBI_CONSENT_REQUIRED',
      );
    }
    return {
      consentGiven: false,
      consentGivenAt: null,
      loanAccountNumber: null,
      loanNumber: null,
    };
  }

  let resolvedConsentAt: Date;
  if (consentGivenAt instanceof Date) {
    resolvedConsentAt = consentGivenAt;
  } else if (typeof consentGivenAt === 'string' && consentGivenAt.trim()) {
    resolvedConsentAt = new Date(consentGivenAt);
  } else {
    resolvedConsentAt = new Date();
  }

  return {
    consentGiven: true,
    consentGivenAt: resolvedConsentAt,
    loanAccountNumber: acct,
    loanNumber: num,
  };
}

function getLoanSearchableText(loan: ReturnType<typeof serializeLoan>): string {
  const parts: string[] = [
    loan.name,
    loan.lender,
    loan.type,
    loan.status,
    loan.collateral ?? '',
    loan.notes ?? '',
    ...loan.tags,
  ];

  // RBI Compliance: only search sensitive loan identifiers when explicit consent is granted
  if (loan.consentGiven) {
    if (loan.loanAccountNumber) parts.push(loan.loanAccountNumber);
    if (loan.loanNumber) parts.push(loan.loanNumber);
  }

  return parts.join(' ').toLowerCase();
}

export const loanService = {
  async list(
    userId: string,
    filters: {
      type?: string;
      status?: string;
      lender?: string;
      outstandingMin?: number;
      outstandingMax?: number;
      search?: string;
    } = {},
  ) {
    const normalizedType =
      filters.type && filters.type !== 'ALL' ? normalizeTaxonomyKey(filters.type) : undefined;
    const status =
      filters.status && filters.status !== 'ALL' ? (filters.status as LoanStatus) : undefined;
    const lender =
      filters.lender && filters.lender !== 'ALL' ? filters.lender.trim() : undefined;

    const [rows, metadataRows, typesSummary] = await Promise.all([
      loanRepository.findAllByUser(userId, {
        type: normalizedType,
        status,
        lender,
        outstandingMin: filters.outstandingMin,
        outstandingMax: filters.outstandingMax,
      }),
      loanRepository.findAllDistinctMetadata(userId),
      this.getTypes(userId),
    ]);

    const serialized = rows.map(serializeLoan);
    const search = filters.search?.trim().toLowerCase() ?? '';
    const filtered = search
      ? serialized.filter((loan) => getLoanSearchableText(loan).includes(search))
      : serialized;

    // Sort active loans first, then currentOutstanding desc
    const sorted = [...filtered].sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return b.currentOutstanding - a.currentOutstanding;
    });

    const activeLoans = sorted.filter((loan) => loan.status === 'active');
    const totalOutstanding = round2(
      activeLoans.reduce((sum, loan) => sum + loan.currentOutstanding, 0),
    );
    const totalMonthlyEmi = round2(activeLoans.reduce((sum, loan) => sum + loan.emiAmount, 0));
    const overdueLoanCount = activeLoans.filter((loan) =>
      loan.payments.some((p) => p.status === 'overdue'),
    ).length;

    const availableLenders = [...new Set(metadataRows.map((row) => row.lender))].sort((a, b) =>
      a.localeCompare(b),
    );

    return {
      items: sorted,
      summary: {
        totalOutstanding,
        totalMonthlyEmi,
        activeCount: activeLoans.length,
        overdueLoanCount,
        totalLoans: sorted.length,
      },
      availableTypes: typesSummary.all,
      availableLenders,
    };
  },

  async getById(userId: string, id: string) {
    const row = await loanRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Loan not found');
    }
    return serializeLoan(row);
  },

  async create(
    userId: string,
    input: {
      type: string;
      name: string;
      lender: string;
      loanAccountNumber?: string;
      loanNumber?: string;
      principalAmount: number;
      currentOutstanding: number;
      interestRate: number;
      interestType: LoanInterestType;
      emiAmount: number;
      emiDueDate: number;
      tenureMonths: number;
      remainingTenureMonths: number;
      startDate: string;
      endDate: string;
      status: LoanStatus;
      totalPaidAmount?: number;
      totalInterestPaid?: number;
      collateral?: string;
      notes?: string;
      tags?: string[];
      consentGiven: boolean;
      consentGivenAt?: string | null;
      autoDebit?: boolean;
      payments?: Array<{
        paymentDate: string;
        emiAmount: number;
        principalComponent?: number;
        interestComponent?: number;
        status: 'paid' | 'pending' | 'overdue' | 'partially-paid';
        paymentMode: string;
        transactionReference?: string;
        lateFee?: number;
        notes?: string;
        outstandingAfterPayment?: number;
      }>;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const normalizedType = normalizeTaxonomyKey(input.type);
    if (!(PREDEFINED_LOAN_TYPES as readonly string[]).includes(normalizedType)) {
      await taxonomyRepository.upsertCustom(userId, 'LOAN_TYPE', normalizedType);
    }

    const consented = enforceRbiConsentOnFields(
      input.consentGiven,
      input.consentGivenAt,
      input.loanAccountNumber,
      input.loanNumber,
    );

    const closedStatus = input.status === 'closed' || input.status === 'foreclosed';

    const created = await loanRepository.create(
      userId,
      {
        type: normalizedType,
        name: input.name,
        lender: input.lender,
        loanAccountNumber: consented.loanAccountNumber,
        loanNumber: consented.loanNumber,
        principalAmount: round2(input.principalAmount),
        currentOutstanding: closedStatus ? 0 : round2(input.currentOutstanding),
        interestRate: input.interestRate,
        interestType: input.interestType,
        emiAmount: round2(input.emiAmount),
        emiDueDate: input.emiDueDate,
        tenureMonths: input.tenureMonths,
        remainingTenureMonths: closedStatus ? 0 : input.remainingTenureMonths,
        startDate: parseDateOnly(input.startDate),
        endDate: parseDateOnly(input.endDate),
        status: input.status,
        totalPaidAmount: round2(input.totalPaidAmount ?? 0),
        totalInterestPaid: round2(input.totalInterestPaid ?? 0),
        collateral: input.collateral ?? null,
        notes: input.notes ?? null,
        tags: normalizeTags(input.tags),
        consentGiven: consented.consentGiven,
        consentGivenAt: consented.consentGivenAt,
        autoDebit: input.autoDebit ?? true,
        payments: input.payments?.map((p) => ({
          paymentDate: parseDateOnly(p.paymentDate),
          emiAmount: round2(p.emiAmount),
          principalComponent:
            p.principalComponent !== undefined ? round2(p.principalComponent) : null,
          interestComponent:
            p.interestComponent !== undefined ? round2(p.interestComponent) : null,
          status: toDbPaymentStatus(p.status),
          paymentMode: p.paymentMode,
          transactionReference: p.transactionReference ?? null,
          lateFee: round2(p.lateFee ?? 0),
          notes: p.notes ?? null,
          outstandingAfterPayment:
            p.outstandingAfterPayment !== undefined ? round2(p.outstandingAfterPayment) : null,
        })),
      },
      meta,
    );

    await auditRepository.log({
      userId,
      entityType: 'Loan',
      entityId: created.id,
      action: 'CREATED',
      metadata: { type: normalizedType, lender: created.lender, consentGiven: created.consentGiven },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeLoan(created);
  },

  async update(
    userId: string,
    id: string,
    input: {
      type?: string;
      name?: string;
      lender?: string;
      loanAccountNumber?: string | null;
      loanNumber?: string | null;
      principalAmount?: number;
      currentOutstanding?: number;
      interestRate?: number;
      interestType?: LoanInterestType;
      emiAmount?: number;
      emiDueDate?: number;
      tenureMonths?: number;
      remainingTenureMonths?: number;
      startDate?: string;
      endDate?: string;
      status?: LoanStatus;
      totalPaidAmount?: number;
      totalInterestPaid?: number;
      collateral?: string | null;
      notes?: string | null;
      tags?: string[];
      consentGiven?: boolean;
      consentGivenAt?: string | null;
      autoDebit?: boolean;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const existing = await loanRepository.findById(userId, id);
    if (!existing) {
      throw new NotFoundError('Loan not found');
    }

    const nextType = input.type ? normalizeTaxonomyKey(input.type) : existing.type;
    if (!(PREDEFINED_LOAN_TYPES as readonly string[]).includes(nextType)) {
      await taxonomyRepository.upsertCustom(userId, 'LOAN_TYPE', nextType);
    }

    const nextConsent = input.consentGiven ?? existing.consentGiven;
    const nextAcct =
      input.loanAccountNumber !== undefined
        ? input.loanAccountNumber
        : existing.loanAccountNumber;
    const nextNum =
      input.loanNumber !== undefined ? input.loanNumber : existing.loanNumber;

    // On consent revocation, automatically purge sensitive identifiers
    const sanitizedAcct = input.consentGiven === false ? null : nextAcct;
    const sanitizedNum = input.consentGiven === false ? null : nextNum;

    const consented = enforceRbiConsentOnFields(
      nextConsent,
      input.consentGivenAt !== undefined ? input.consentGivenAt : existing.consentGivenAt,
      sanitizedAcct,
      sanitizedNum,
    );

    let consentEvent: {
      action: ConsentAction;
      fieldsCovered: string[];
      ipAddress?: string | null;
      userAgent?: string | null;
    } | null = null;

    if (!existing.consentGiven && consented.consentGiven) {
      consentEvent = {
        action: 'GRANTED',
        fieldsCovered: ['loanAccountNumber', 'loanNumber'],
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      };
    } else if (existing.consentGiven && input.consentGiven === false) {
      consentEvent = {
        action: 'REVOKED',
        fieldsCovered: ['loanAccountNumber', 'loanNumber'],
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      };
    }

    const nextStatus = input.status ?? existing.status;
    const isClosed = nextStatus === 'closed' || nextStatus === 'foreclosed';

    const updated = await loanRepository.update(
      userId,
      id,
      {
        ...(input.type !== undefined ? { type: nextType } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.lender !== undefined ? { lender: input.lender } : {}),
        loanAccountNumber: consented.loanAccountNumber,
        loanNumber: consented.loanNumber,
        consentGiven: consented.consentGiven,
        consentGivenAt: consented.consentGivenAt,
        ...(input.principalAmount !== undefined
          ? { principalAmount: round2(input.principalAmount) }
          : {}),
        currentOutstanding: isClosed
          ? 0
          : input.currentOutstanding !== undefined
            ? round2(input.currentOutstanding)
            : existing.currentOutstanding,
        ...(input.interestRate !== undefined ? { interestRate: input.interestRate } : {}),
        ...(input.interestType !== undefined ? { interestType: input.interestType } : {}),
        ...(input.emiAmount !== undefined ? { emiAmount: round2(input.emiAmount) } : {}),
        ...(input.emiDueDate !== undefined ? { emiDueDate: input.emiDueDate } : {}),
        ...(input.tenureMonths !== undefined ? { tenureMonths: input.tenureMonths } : {}),
        remainingTenureMonths: isClosed
          ? 0
          : input.remainingTenureMonths !== undefined
            ? input.remainingTenureMonths
            : existing.remainingTenureMonths,
        ...(input.startDate !== undefined ? { startDate: parseDateOnly(input.startDate) } : {}),
        ...(input.endDate !== undefined ? { endDate: parseDateOnly(input.endDate) } : {}),
        status: nextStatus,
        ...(input.totalPaidAmount !== undefined
          ? { totalPaidAmount: round2(input.totalPaidAmount) }
          : {}),
        ...(input.totalInterestPaid !== undefined
          ? { totalInterestPaid: round2(input.totalInterestPaid) }
          : {}),
        ...(input.collateral !== undefined ? { collateral: input.collateral } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}),
        ...(input.autoDebit !== undefined ? { autoDebit: input.autoDebit } : {}),
      },
      consentEvent,
    );

    await auditRepository.log({
      userId,
      entityType: 'Loan',
      entityId: id,
      action: isClosed && existing.status !== nextStatus ? 'LOAN_CLOSED' : 'UPDATED',
      metadata: { status: nextStatus, consentGiven: consented.consentGiven },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeLoan(updated);
  },

  async remove(
    userId: string,
    id: string,
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const deleted = await loanRepository.softDelete(userId, id);
    if (!deleted) {
      throw new NotFoundError('Loan not found');
    }

    await auditRepository.log({
      userId,
      entityType: 'Loan',
      entityId: id,
      action: 'DELETED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true, id };
  },

  async addPayment(
    userId: string,
    loanId: string,
    input: {
      paymentDate: string;
      emiAmount: number;
      principalComponent?: number;
      interestComponent?: number;
      status: 'paid' | 'pending' | 'overdue' | 'partially-paid';
      paymentMode: string;
      transactionReference?: string;
      lateFee?: number;
      notes?: string;
      outstandingAfterPayment?: number;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const { updated, payment } = await loanRepository.addPayment(userId, loanId, {
      paymentDate: parseDateOnly(input.paymentDate),
      emiAmount: input.emiAmount,
      principalComponent:
        input.principalComponent !== undefined ? round2(input.principalComponent) : null,
      interestComponent:
        input.interestComponent !== undefined ? round2(input.interestComponent) : null,
      status: toDbPaymentStatus(input.status),
      paymentMode: input.paymentMode,
      transactionReference: input.transactionReference ?? null,
      lateFee: input.lateFee ?? 0,
      notes: input.notes ?? null,
      outstandingAfterPayment:
        input.outstandingAfterPayment !== undefined
          ? round2(input.outstandingAfterPayment)
          : undefined,
    });

    await auditRepository.log({
      userId,
      entityType: 'LoanPayment',
      entityId: payment.id,
      action: 'PAYMENT_ADDED',
      metadata: { loanId, emiAmount: input.emiAmount, status: input.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeLoan(updated);
  },

  async updatePayment(
    userId: string,
    loanId: string,
    paymentId: string,
    input: {
      paymentDate?: string;
      emiAmount?: number;
      principalComponent?: number;
      interestComponent?: number;
      status?: 'paid' | 'pending' | 'overdue' | 'partially-paid';
      paymentMode?: string;
      transactionReference?: string;
      lateFee?: number;
      notes?: string;
      outstandingAfterPayment?: number;
    },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const updated = await loanRepository.updatePayment(userId, loanId, paymentId, {
      ...(input.paymentDate !== undefined
        ? { paymentDate: parseDateOnly(input.paymentDate) }
        : {}),
      ...(input.emiAmount !== undefined ? { emiAmount: input.emiAmount } : {}),
      ...(input.principalComponent !== undefined
        ? { principalComponent: round2(input.principalComponent) }
        : {}),
      ...(input.interestComponent !== undefined
        ? { interestComponent: round2(input.interestComponent) }
        : {}),
      ...(input.status !== undefined ? { status: toDbPaymentStatus(input.status) } : {}),
      ...(input.paymentMode !== undefined ? { paymentMode: input.paymentMode } : {}),
      ...(input.transactionReference !== undefined
        ? { transactionReference: input.transactionReference }
        : {}),
      ...(input.lateFee !== undefined ? { lateFee: input.lateFee } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.outstandingAfterPayment !== undefined
        ? { outstandingAfterPayment: round2(input.outstandingAfterPayment) }
        : {}),
    });

    await auditRepository.log({
      userId,
      entityType: 'LoanPayment',
      entityId: paymentId,
      action: 'PAYMENT_UPDATED',
      metadata: { loanId, status: input.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializeLoan(updated);
  },

  async getTypes(userId: string) {
    const predefined = [...PREDEFINED_LOAN_TYPES];
    const predefinedSet = new Set<string>(predefined);
    const [storedCustom, metadataRows] = await Promise.all([
      taxonomyRepository.listByKind(userId, 'LOAN_TYPE'),
      loanRepository.findAllDistinctMetadata(userId),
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
    const predefinedSet = new Set<string>(PREDEFINED_LOAN_TYPES);
    if (!predefinedSet.has(normalized)) {
      await taxonomyRepository.upsertCustom(userId, 'LOAN_TYPE', normalized);
    }
    return this.getTypes(userId);
  },
};
