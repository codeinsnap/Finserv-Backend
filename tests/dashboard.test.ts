import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { formatDateOnly, getIstNowParts } from '../src/utils/date';
import { app, cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Dashboard Real-Time Aggregation & Goals', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('aggregates real-time monthly & daily records, KPIs, net worth, and updates goals', async () => {
    const { user, accessToken } = await createTestUser('dash');
    createdUserIds.push(user.id);

    const todayYmd = getIstNowParts().ymd;
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayYmd = formatDateOnly(yesterdayDate);

    // Create Earning (100,000) + Cancelled Earning (50,000, should be excluded)
    await request(app)
      .post('/api/earnings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'SALARY',
        title: 'Monthly Salary',
        amount: 100000,
        date: todayYmd,
        isRecurring: false,
        frequency: 'one-time',
        tags: [],
        status: 'received',
      });

    await request(app)
      .post('/api/earnings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'OTHER',
        title: 'Cancelled Bonus',
        amount: 50000,
        date: todayYmd,
        isRecurring: false,
        frequency: 'one-time',
        tags: [],
        status: 'cancelled',
      });

    // Create Expense (35,000)
    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Living Expenses',
        amount: 35000,
        date: yesterdayYmd,
        category: 'RENT_HOUSING',
        paymentMode: 'UPI',
        isRecurring: false,
        frequency: 'one-time',
        tags: [],
        status: 'paid',
      });

    // Create Active Investment (invested 200,000, currentValue 240,000)
    await request(app)
      .post('/api/investments')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'FD',
        name: 'Dash FD',
        investedAmount: 200000,
        currentValue: 240000,
        startDate: todayYmd,
        status: 'active',
        isRecurring: false,
        details: {
          bankName: 'HDFC Bank',
          interestRate: 7.2,
          tenureMonths: 12,
          maturityDate: '2027-12-01',
          interestPayout: 'on-maturity',
          principalAmount: 200000,
        },
      });

    // Create Active Loan (outstanding 150,000, EMI 12,000)
    await request(app)
      .post('/api/loans')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'PERSONAL_LOAN',
        name: 'Dash Loan',
        lender: 'ICICI Bank',
        principalAmount: 200000,
        currentOutstanding: 150000,
        interestRate: 11,
        interestType: 'fixed',
        emiAmount: 12000,
        emiDueDate: 5,
        tenureMonths: 24,
        remainingTenureMonths: 14,
        startDate: '2026-01-05',
        endDate: '2028-01-05',
        status: 'active',
        consentGiven: false,
      });

    const dashRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(dashRes.status).toBe(200);

    const { records, goals, kpis } = dashRes.body;
    expect(Array.isArray(records)).toBe(true);
    expect(records.some((r: { id: string }) => r.id.includes('-day-'))).toBe(true);
    expect(records.some((r: { id: string }) => !r.id.includes('-day-'))).toBe(true);
    expect(goals.length).toBe(5);
    expect(goals.map((g: { id: string }) => g.id)).toEqual(
      expect.arrayContaining(['earning', 'investment', 'savings', 'expense', 'loan']),
    );

    expect(kpis.thisMonthEarnings).toBe(100000);
    expect(kpis.totalInvestmentsCurrentValue).toBe(240000);
    expect(kpis.totalInvested).toBe(200000);
    expect(kpis.totalInvestmentReturns).toBe(40000);
    expect(kpis.totalOutstandingLoans).toBe(150000);
    expect(kpis.totalMonthlyEmi).toBe(12000);
    expect(kpis.netWorth).toBe(90000); // 240,000 - 150,000

    // Update dashboard goals
    const goalUpdateRes = await request(app)
      .put('/api/dashboard/goals')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        goals: [{ kind: 'earning', targetAmount: 125000 }],
      });
    expect(goalUpdateRes.status).toBe(200);
    const updatedEarningGoal = goalUpdateRes.body.goals.find(
      (g: { kind: string }) => g.kind === 'earning',
    );
    expect(updatedEarningGoal.targetAmount).toBe(125000);
  });
});
