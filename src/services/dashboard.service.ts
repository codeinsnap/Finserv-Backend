import type { FinanceKind } from '@prisma/client';
import { auditRepository } from '../repositories/audit.repository';
import { dashboardRepository } from '../repositories/dashboard.repository';
import { getIstNowParts } from '../utils/date';
import { round2, toNumber } from '../utils/decimal';

const FINANCE_KINDS: FinanceKind[] = ['earning', 'expense', 'investment', 'savings', 'loan'];

function monthKeyFromDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

function dayKeyFromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function safeMonthlyRecordIso(year: number, month0Based: number, nowMs: number): string {
  const candidateMs = new Date(year, month0Based, 1, 0, 0, 1).getTime();
  return new Date(Math.min(candidateMs, nowMs)).toISOString();
}

function safeDailyRecordIso(year: number, month0Based: number, day: number, nowMs: number): string {
  const candidateMs = new Date(year, month0Based, day, 12, 0, 0).getTime();
  return new Date(Math.min(candidateMs, nowMs)).toISOString();
}

export const dashboardService = {
  async getDashboard(userId: string) {
    const now = new Date();
    const nowMs = now.getTime();
    const ist = getIstNowParts(now);

    // Up to 48 monthly buckets (current month + previous 47 months)
    const lookbackStart = new Date(Date.UTC(ist.year, ist.month - 48, 1));

    const [inputs, ensuredGoals] = await Promise.all([
      dashboardRepository.getAggregationInputs(userId, lookbackStart),
      dashboardRepository.ensureDefaultGoals(userId),
    ]);

    const monthlyTotals = new Map<string, Record<FinanceKind, number>>();
    const dailyTotals = new Map<string, Record<FinanceKind, number>>();

    const addMonthly = (key: string, kind: FinanceKind, amount: number) => {
      let bucket = monthlyTotals.get(key);
      if (!bucket) {
        bucket = { earning: 0, expense: 0, investment: 0, savings: 0, loan: 0 };
        monthlyTotals.set(key, bucket);
      }
      bucket[kind] = round2(bucket[kind] + amount);
    };

    const addDaily = (key: string, kind: FinanceKind, amount: number) => {
      let bucket = dailyTotals.get(key);
      if (!bucket) {
        bucket = { earning: 0, expense: 0, investment: 0, savings: 0, loan: 0 };
        dailyTotals.set(key, bucket);
      }
      bucket[kind] = round2(bucket[kind] + amount);
    };

    for (const e of inputs.earnings) {
      const amt = toNumber(e.amount);
      addMonthly(monthKeyFromDate(e.date), 'earning', amt);
      addDaily(dayKeyFromDate(e.date), 'earning', amt);
    }

    for (const ex of inputs.expenses) {
      const amt = toNumber(ex.amount);
      addMonthly(monthKeyFromDate(ex.date), 'expense', amt);
      addDaily(dayKeyFromDate(ex.date), 'expense', amt);
    }

    // Attribute investment cash inflows without double counting:
    // each contribution goes to its contribution date, and any remaining initial principal goes to startDate
    let totalInvestmentsCurrentValue = 0;
    let totalInvested = 0;

    for (const inv of inputs.investments) {
      if (inv.status !== 'closed') {
        totalInvestmentsCurrentValue = round2(
          totalInvestmentsCurrentValue + toNumber(inv.currentValue),
        );
        totalInvested = round2(totalInvested + toNumber(inv.investedAmount));
      }

      let contributionSum = 0;
      for (const c of inv.contributions) {
        const cAmt = toNumber(c.amount);
        contributionSum = round2(contributionSum + cAmt);
        if (c.date >= lookbackStart) {
          addMonthly(monthKeyFromDate(c.date), 'investment', cAmt);
          addDaily(dayKeyFromDate(c.date), 'investment', cAmt);
        }
      }

      const residualInitial = round2(Math.max(0, toNumber(inv.investedAmount) - contributionSum));
      if (residualInitial > 0 && inv.startDate >= lookbackStart) {
        addMonthly(monthKeyFromDate(inv.startDate), 'investment', residualInitial);
        addDaily(dayKeyFromDate(inv.startDate), 'investment', residualInitial);
      }
    }

    for (const lp of inputs.loanPayments) {
      const amt = toNumber(lp.emiAmount);
      addMonthly(monthKeyFromDate(lp.paymentDate), 'loan', amt);
      addDaily(dayKeyFromDate(lp.paymentDate), 'loan', amt);
    }

    let totalOutstandingLoans = 0;
    let totalMonthlyEmi = 0;
    for (const loan of inputs.loans) {
      if (loan.status === 'active') {
        totalOutstandingLoans = round2(totalOutstandingLoans + toNumber(loan.currentOutstanding));
        totalMonthlyEmi = round2(totalMonthlyEmi + toNumber(loan.emiAmount));
      }
    }

    // Determine start month for monthly series (accountCreatedAt or earliest record, max 48 months)
    let earliestMonthStart = lookbackStart;
    if (inputs.user?.accountCreatedAt) {
      const acctMonth = new Date(
        Date.UTC(
          inputs.user.accountCreatedAt.getUTCFullYear(),
          inputs.user.accountCreatedAt.getUTCMonth(),
          1,
        ),
      );
      if (acctMonth > earliestMonthStart) {
        earliestMonthStart = acctMonth;
      }
    }

    // If there are historical records older than accountCreatedAt (e.g. imported/seeded), include them back to earliest record
    for (const key of monthlyTotals.keys()) {
      const [yStr, mStr] = key.split('-');
      const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
      if (d < earliestMonthStart && d >= lookbackStart) {
        earliestMonthStart = d;
      }
    }

    const records: Array<{ id: string; kind: FinanceKind; amount: number; date: string }> = [];

    // Monthly buckets in chronological ascending order
    const cursor = new Date(
      Date.UTC(earliestMonthStart.getUTCFullYear(), earliestMonthStart.getUTCMonth(), 1),
    );
    const currentMonthUtc = new Date(Date.UTC(ist.year, ist.month - 1, 1));

    while (cursor <= currentMonthUtc) {
      const year = cursor.getUTCFullYear();
      const month0 = cursor.getUTCMonth();
      const key = `${year}-${String(month0 + 1).padStart(2, '0')}`;
      const bucket = monthlyTotals.get(key) ?? {
        earning: 0,
        expense: 0,
        investment: 0,
        savings: 0,
        loan: 0,
      };
      bucket.savings = round2(Math.max(0, bucket.earning - bucket.expense));

      const dateIso = safeMonthlyRecordIso(year, month0, nowMs);
      for (const kind of FINANCE_KINDS) {
        records.push({
          id: `${kind}-${year}-${month0}`,
          kind,
          amount: bucket[kind],
          date: dateIso,
        });
      }

      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    // Daily buckets for the last 14 days (oldest to newest, id includes '-day-' for frontend chart separation)
    for (let dayOffset = 13; dayOffset >= 0; dayOffset -= 1) {
      const d = new Date(Date.UTC(ist.year, ist.month - 1, ist.day - dayOffset));
      const key = dayKeyFromDate(d);
      const bucket = dailyTotals.get(key) ?? {
        earning: 0,
        expense: 0,
        investment: 0,
        savings: 0,
        loan: 0,
      };
      bucket.savings = round2(Math.max(0, bucket.earning - bucket.expense));

      const dateIso = safeDailyRecordIso(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate(),
        nowMs,
      );
      for (const kind of FINANCE_KINDS) {
        records.push({
          id: `${kind}-day-${dayOffset}`,
          kind,
          amount: bucket[kind],
          date: dateIso,
        });
      }
    }

    const thisMonthKey = `${ist.year}-${String(ist.month).padStart(2, '0')}`;
    const thisMonthBucket = monthlyTotals.get(thisMonthKey) ?? {
      earning: 0,
      expense: 0,
      investment: 0,
      savings: 0,
      loan: 0,
    };

    const thisMonthEarnings = round2(thisMonthBucket.earning);
    const thisMonthExpenses = round2(thisMonthBucket.expense);
    const thisMonthSavings = round2(Math.max(0, thisMonthEarnings - thisMonthExpenses));
    const totalInvestmentReturns = round2(totalInvestmentsCurrentValue - totalInvested);
    const netWorth = round2(totalInvestmentsCurrentValue - totalOutstandingLoans);

    const goalsSource = inputs.goals.length > 0 ? inputs.goals : ensuredGoals;
    const goalOrder = new Map(FINANCE_KINDS.map((k, idx) => [k, idx]));
    const goals = [...goalsSource]
      .sort((a, b) => (goalOrder.get(a.kind) ?? 99) - (goalOrder.get(b.kind) ?? 99))
      .map((goal) => ({
        id: goal.kind,
        name: goal.name,
        kind: goal.kind,
        targetAmount: toNumber(goal.targetAmount),
        ...(goal.isLimit ? { isLimit: true } : {}),
      }));

    return {
      records,
      goals,
      kpis: {
        thisMonthEarnings,
        thisMonthExpenses,
        thisMonthSavings,
        totalInvestmentsCurrentValue,
        totalInvested,
        totalInvestmentReturns,
        totalOutstandingLoans,
        totalMonthlyEmi,
        netWorth,
      },
    };
  },

  async updateGoals(
    userId: string,
    goals: Array<{
      kind: FinanceKind;
      name?: string;
      targetAmount: number;
      isLimit?: boolean;
    }>,
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const updated = await dashboardRepository.upsertGoals(userId, goals);

    await auditRepository.log({
      userId,
      entityType: 'DashboardGoal',
      entityId: userId,
      action: 'GOALS_UPDATED',
      metadata: { count: goals.length },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated.map((goal) => ({
      id: goal.kind,
      name: goal.name,
      kind: goal.kind,
      targetAmount: toNumber(goal.targetAmount),
      ...(goal.isLimit ? { isLimit: true } : {}),
    }));
  },
};
