import type {
  ConsentAction,
  LoanInterestType,
  LoanPaymentStatus,
  LoanStatus,
  Prisma,
} from '@prisma/client';
import { prisma } from '../config/prisma';
import { NotFoundError } from '../errors/AppError';
import { round2, toNumber } from '../utils/decimal';
import { auditRepository } from './audit.repository';

export interface LoanRepoFilters {
  type?: string;
  status?: LoanStatus;
  lender?: string;
  outstandingMin?: number;
  outstandingMax?: number;
}

export function isSettledPaymentStatus(status: LoanPaymentStatus): boolean {
  return status === 'paid' || status === 'partially_paid';
}

export const loanRepository = {
  async findAllByUser(userId: string, filters: LoanRepoFilters = {}) {
    const where: Prisma.LoanWhereInput = {
      userId,
      deletedAt: null,
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.lender
        ? { lender: { equals: filters.lender, mode: 'insensitive' } }
        : {}),
      ...(filters.outstandingMin !== undefined || filters.outstandingMax !== undefined
        ? {
            currentOutstanding: {
              ...(filters.outstandingMin !== undefined ? { gte: filters.outstandingMin } : {}),
              ...(filters.outstandingMax !== undefined ? { lte: filters.outstandingMax } : {}),
            },
          }
        : {}),
    };

    return prisma.loan.findMany({
      where,
      include: {
        payments: {
          orderBy: { paymentDate: 'asc' },
        },
      },
      orderBy: [{ currentOutstanding: 'desc' }, { updatedAt: 'desc' }],
    });
  },

  async findAllDistinctMetadata(userId: string) {
    return prisma.loan.findMany({
      where: { userId, deletedAt: null },
      select: { type: true, lender: true },
    });
  },

  async findById(userId: string, id: string) {
    return prisma.loan.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        payments: {
          orderBy: { paymentDate: 'asc' },
        },
      },
    });
  },

  async create(
    userId: string,
    data: {
      type: string;
      name: string;
      lender: string;
      loanAccountNumber: string | null;
      loanNumber: string | null;
      principalAmount: number;
      currentOutstanding: number;
      interestRate: number;
      interestType: LoanInterestType;
      emiAmount: number;
      emiDueDate: number;
      tenureMonths: number;
      remainingTenureMonths: number;
      startDate: Date;
      endDate: Date;
      status: LoanStatus;
      totalPaidAmount: number;
      totalInterestPaid: number;
      collateral?: string | null;
      notes?: string | null;
      tags: string[];
      consentGiven: boolean;
      consentGivenAt: Date | null;
      autoDebit: boolean;
      payments?: Array<{
        paymentDate: Date;
        emiAmount: number;
        principalComponent?: number | null;
        interestComponent?: number | null;
        status: LoanPaymentStatus;
        paymentMode: string;
        transactionReference?: string | null;
        lateFee: number;
        notes?: string | null;
        outstandingAfterPayment?: number | null;
      }>;
    },
    consentMeta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    return prisma.$transaction(async (tx) => {
      const loan = await tx.loan.create({
        data: {
          userId,
          type: data.type,
          name: data.name,
          lender: data.lender,
          loanAccountNumber: data.loanAccountNumber,
          loanNumber: data.loanNumber,
          principalAmount: data.principalAmount,
          currentOutstanding: data.currentOutstanding,
          interestRate: data.interestRate,
          interestType: data.interestType,
          emiAmount: data.emiAmount,
          emiDueDate: data.emiDueDate,
          tenureMonths: data.tenureMonths,
          remainingTenureMonths: data.remainingTenureMonths,
          startDate: data.startDate,
          endDate: data.endDate,
          status: data.status,
          totalPaidAmount: data.totalPaidAmount,
          totalInterestPaid: data.totalInterestPaid,
          collateral: data.collateral ?? null,
          notes: data.notes ?? null,
          tags: data.tags,
          consentGiven: data.consentGiven,
          consentGivenAt: data.consentGivenAt,
          autoDebit: data.autoDebit,
          ...(data.payments && data.payments.length > 0
            ? {
                payments: {
                  create: data.payments.map((p) => ({
                    paymentDate: p.paymentDate,
                    emiAmount: p.emiAmount,
                    principalComponent: p.principalComponent ?? null,
                    interestComponent: p.interestComponent ?? null,
                    status: p.status,
                    paymentMode: p.paymentMode,
                    transactionReference: p.transactionReference ?? null,
                    lateFee: p.lateFee,
                    notes: p.notes ?? null,
                    outstandingAfterPayment: p.outstandingAfterPayment ?? null,
                  })),
                },
              }
            : {}),
        },
        include: {
          payments: {
            orderBy: { paymentDate: 'asc' },
          },
        },
      });

      if (data.consentGiven) {
        const fieldsCovered: string[] = [];
        if (data.loanAccountNumber) fieldsCovered.push('loanAccountNumber');
        if (data.loanNumber) fieldsCovered.push('loanNumber');
        if (fieldsCovered.length === 0) fieldsCovered.push('loanAccountNumber', 'loanNumber');

        await auditRepository.logConsent(
          {
            userId,
            loanId: loan.id,
            action: 'GRANTED',
            fieldsCovered,
            ipAddress: consentMeta?.ipAddress,
            userAgent: consentMeta?.userAgent,
          },
          tx,
        );
      }

      return loan;
    });
  },

  async update(
    userId: string,
    id: string,
    data: Prisma.LoanUpdateInput,
    consentEvent?: {
      action: ConsentAction;
      fieldsCovered: string[];
      ipAddress?: string | null;
      userAgent?: string | null;
    } | null,
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.loan.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundError('Loan not found');
      }

      const updated = await tx.loan.update({
        where: { id },
        data,
        include: {
          payments: {
            orderBy: { paymentDate: 'asc' },
          },
        },
      });

      if (consentEvent) {
        await auditRepository.logConsent(
          {
            userId,
            loanId: id,
            action: consentEvent.action,
            fieldsCovered: consentEvent.fieldsCovered,
            ipAddress: consentEvent.ipAddress,
            userAgent: consentEvent.userAgent,
          },
          tx,
        );
      }

      return updated;
    });
  },

  async softDelete(userId: string, id: string): Promise<boolean> {
    const existing = await prisma.loan.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return false;

    await prisma.loan.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return true;
  },

  async addPaymentTx(
    tx: Prisma.TransactionClient,
    userId: string,
    loanId: string,
    payload: {
      paymentDate: Date;
      emiAmount: number;
      principalComponent?: number | null;
      interestComponent?: number | null;
      status: LoanPaymentStatus;
      paymentMode: string;
      transactionReference?: string | null;
      lateFee?: number;
      notes?: string | null;
      outstandingAfterPayment?: number | null;
    },
  ) {
    const existing = await tx.loan.findFirst({
      where: { id: loanId, userId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundError('Loan not found');
    }

    const emiAmount = round2(payload.emiAmount);
    const settled = isSettledPaymentStatus(payload.status);
    const principalReduction = settled
      ? round2(payload.principalComponent ?? emiAmount)
      : 0;
    const interestAdded = settled
      ? round2(payload.interestComponent ?? 0)
      : 0;

    const currentOutstanding = toNumber(existing.currentOutstanding);
    const currentTotalPaid = toNumber(existing.totalPaidAmount);
    const currentTotalInterestPaid = toNumber(existing.totalInterestPaid);

    const nextOutstanding = Math.max(0, round2(currentOutstanding - principalReduction));
    const nextTotalPaid = settled ? round2(currentTotalPaid + emiAmount) : currentTotalPaid;
    const nextTotalInterestPaid = round2(currentTotalInterestPaid + interestAdded);
    const nextRemainingTenure =
      payload.status === 'paid'
        ? Math.max(0, existing.remainingTenureMonths - 1)
        : existing.remainingTenureMonths;
    const nextStatus: LoanStatus =
      nextOutstanding === 0 && existing.status === 'active' ? 'closed' : existing.status;

    const outstandingAfterPayment =
      payload.outstandingAfterPayment !== undefined
        ? payload.outstandingAfterPayment
        : settled
          ? nextOutstanding
          : null;

    const payment = await tx.loanPayment.create({
      data: {
        loanId,
        paymentDate: payload.paymentDate,
        emiAmount,
        principalComponent: payload.principalComponent ?? null,
        interestComponent: payload.interestComponent ?? null,
        status: payload.status,
        paymentMode: payload.paymentMode,
        transactionReference: payload.transactionReference ?? null,
        lateFee: round2(payload.lateFee ?? 0),
        notes: payload.notes ?? null,
        outstandingAfterPayment,
      },
    });

    const updated = await tx.loan.update({
      where: { id: loanId },
      data: {
        currentOutstanding: nextOutstanding,
        totalPaidAmount: nextTotalPaid,
        totalInterestPaid: nextTotalInterestPaid,
        remainingTenureMonths: nextRemainingTenure,
        status: nextStatus,
      },
      include: {
        payments: {
          orderBy: { paymentDate: 'asc' },
        },
      },
    });

    return { updated, payment };
  },

  async addPayment(
    userId: string,
    loanId: string,
    payload: {
      paymentDate: Date;
      emiAmount: number;
      principalComponent?: number | null;
      interestComponent?: number | null;
      status: LoanPaymentStatus;
      paymentMode: string;
      transactionReference?: string | null;
      lateFee?: number;
      notes?: string | null;
      outstandingAfterPayment?: number | null;
    },
  ) {
    return prisma.$transaction((tx) => this.addPaymentTx(tx, userId, loanId, payload));
  },

  async updatePayment(
    userId: string,
    loanId: string,
    paymentId: string,
    payload: {
      paymentDate?: Date;
      emiAmount?: number;
      principalComponent?: number | null;
      interestComponent?: number | null;
      status?: LoanPaymentStatus;
      paymentMode?: string;
      transactionReference?: string | null;
      lateFee?: number;
      notes?: string | null;
      outstandingAfterPayment?: number | null;
    },
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.loan.findFirst({
        where: { id: loanId, userId, deletedAt: null },
        include: { payments: true },
      });
      if (!existing) {
        throw new NotFoundError('Loan not found');
      }

      const target = existing.payments.find((p) => p.id === paymentId);
      if (!target) {
        throw new NotFoundError('Payment record not found');
      }

      const wasSettled = isSettledPaymentStatus(target.status);
      const nextStatus = payload.status ?? target.status;
      const willBeSettled = isSettledPaymentStatus(nextStatus);

      const oldEmi = toNumber(target.emiAmount);
      const nextEmi = payload.emiAmount !== undefined ? round2(payload.emiAmount) : oldEmi;

      const oldPrincipalField =
        target.principalComponent !== null ? toNumber(target.principalComponent) : null;
      const nextPrincipalField =
        payload.principalComponent !== undefined
          ? payload.principalComponent
          : oldPrincipalField;

      const oldInterestField =
        target.interestComponent !== null ? toNumber(target.interestComponent) : null;
      const nextInterestField =
        payload.interestComponent !== undefined
          ? payload.interestComponent
          : oldInterestField;

      const oldPrincipalApplied = wasSettled ? (oldPrincipalField ?? oldEmi) : 0;
      const newPrincipalApplied = willBeSettled ? (nextPrincipalField ?? nextEmi) : 0;

      const oldInterestApplied = wasSettled ? (oldInterestField ?? 0) : 0;
      const newInterestApplied = willBeSettled ? (nextInterestField ?? 0) : 0;

      const oldPaidApplied = wasSettled ? oldEmi : 0;
      const newPaidApplied = willBeSettled ? nextEmi : 0;

      const oldTenureDec = target.status === 'paid' ? 1 : 0;
      const newTenureDec = nextStatus === 'paid' ? 1 : 0;

      const nextOutstanding = Math.max(
        0,
        round2(toNumber(existing.currentOutstanding) + oldPrincipalApplied - newPrincipalApplied),
      );
      const nextTotalPaid = Math.max(
        0,
        round2(toNumber(existing.totalPaidAmount) - oldPaidApplied + newPaidApplied),
      );
      const nextTotalInterestPaid = Math.max(
        0,
        round2(toNumber(existing.totalInterestPaid) - oldInterestApplied + newInterestApplied),
      );
      const nextRemainingTenure = Math.max(
        0,
        existing.remainingTenureMonths + oldTenureDec - newTenureDec,
      );
      const nextLoanStatus: LoanStatus =
        nextOutstanding === 0 && existing.status === 'active'
          ? 'closed'
          : existing.status;

      const nextOutstandingAfter =
        payload.outstandingAfterPayment !== undefined
          ? payload.outstandingAfterPayment
          : willBeSettled
            ? (target.outstandingAfterPayment !== null && wasSettled
                ? toNumber(target.outstandingAfterPayment)
                : nextOutstanding)
            : null;

      await tx.loanPayment.update({
        where: { id: paymentId },
        data: {
          ...(payload.paymentDate !== undefined ? { paymentDate: payload.paymentDate } : {}),
          emiAmount: nextEmi,
          ...(payload.principalComponent !== undefined
            ? { principalComponent: payload.principalComponent }
            : {}),
          ...(payload.interestComponent !== undefined
            ? { interestComponent: payload.interestComponent }
            : {}),
          status: nextStatus,
          ...(payload.paymentMode !== undefined ? { paymentMode: payload.paymentMode } : {}),
          ...(payload.transactionReference !== undefined
            ? { transactionReference: payload.transactionReference }
            : {}),
          ...(payload.lateFee !== undefined ? { lateFee: round2(payload.lateFee) } : {}),
          ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
          outstandingAfterPayment: nextOutstandingAfter,
        },
      });

      return tx.loan.update({
        where: { id: loanId },
        data: {
          currentOutstanding: nextOutstanding,
          totalPaidAmount: nextTotalPaid,
          totalInterestPaid: nextTotalInterestPaid,
          remainingTenureMonths: nextRemainingTenure,
          status: nextLoanStatus,
        },
        include: {
          payments: {
            orderBy: { paymentDate: 'asc' },
          },
        },
      });
    });
  },
};
