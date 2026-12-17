import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { app, cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Investments Contributions & Earnings Negative Losses', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('computes MF units & averagePurchaseNav on contribution and handles negative intraday earnings & cancelled exclusion', async () => {
    const { user, accessToken } = await createTestUser('inv-earn');
    createdUserIds.push(user.id);

    // Create MF investment
    const mfCreate = await request(app)
      .post('/api/investments')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'MF',
        name: 'Index Nifty 50',
        investedAmount: 10000,
        currentValue: 10000,
        startDate: '2026-10-01',
        status: 'active',
        isRecurring: true,
        recurringAmount: 5000,
        details: {
          schemeName: 'UTI Nifty 50 Index Fund',
          fundHouse: 'UTI MF',
          folioNumber: 'UTI-101',
          units: 100,
          nav: 100,
          averagePurchaseNav: 100,
          category: 'index',
          schemeCode: '120716',
        },
      });
    expect(mfCreate.status).toBe(201);
    const mfId = mfCreate.body.id as string;

    // Add contribution of 5000 when NAV is 100 -> +50 units = 150 units
    const contribRes = await request(app)
      .post(`/api/investments/${mfId}/contributions`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        amount: 5000,
        date: '2026-11-01',
        note: 'SIP installment',
      });
    expect(contribRes.status).toBe(201);
    expect(contribRes.body.investedAmount).toBe(15000);
    expect(contribRes.body.currentValue).toBe(15000);
    expect(contribRes.body.details.units).toBe(150);
    expect(contribRes.body.details.averagePurchaseNav).toBe(100);

    // Earnings: positive salary + negative intraday loss + cancelled item
    await request(app)
      .post('/api/earnings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'SALARY',
        title: 'Salary Dec',
        amount: 100000,
        date: '2026-12-01',
        isRecurring: false,
        frequency: 'one-time',
        tags: ['Payroll'],
        status: 'received',
      });

    const lossRes = await request(app)
      .post('/api/earnings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'INTRADAY_TRADING',
        title: 'Loss Trade',
        amount: -4500,
        date: '2026-12-05',
        isRecurring: false,
        frequency: 'one-time',
        tags: ['Trading'],
        status: 'received',
      });
    expect(lossRes.status).toBe(201);
    expect(lossRes.body.amount).toBe(-4500);

    await request(app)
      .post('/api/earnings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'FREELANCING',
        title: 'Cancelled Project',
        amount: 50000,
        date: '2026-12-06',
        isRecurring: false,
        frequency: 'one-time',
        tags: ['Cancelled'],
        status: 'cancelled',
      });

    const listEarnings = await request(app)
      .get('/api/earnings')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listEarnings.status).toBe(200);
    // Cancelled 50,000 excluded: 100,000 - 4,500 = 95,500
    expect(listEarnings.body.summary.totalEarnings).toBe(95500);
  });
});
