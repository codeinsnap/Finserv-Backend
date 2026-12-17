import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { formatDateOnly, getIstNowParts } from '../src/utils/date';
import { app, cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Expenses Month Grouping & Custom Categories', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('groups expenses by month newest-first, computes highestCategory, and registers custom categories', async () => {
    const { user, accessToken } = await createTestUser('exp');
    createdUserIds.push(user.id);

    const ist = getIstNowParts();
    const thisMonthDate = formatDateOnly(new Date(Date.UTC(ist.year, ist.month - 1, 5)));
    const prevMonthDate = formatDateOnly(new Date(Date.UTC(ist.year, ist.month - 2, 12)));

    // Register custom category
    const catRes = await request(app)
      .post('/api/expense-categories')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ category: 'Pet Care & Vet' });
    expect(catRes.status).toBe(201);
    expect(catRes.body.custom).toContain('PET_CARE_VET');

    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Apartment Rent',
        amount: 20000,
        date: thisMonthDate,
        category: 'RENT_HOUSING',
        paymentMode: 'Net Banking',
        isRecurring: true,
        frequency: 'monthly',
        tags: ['Housing'],
        status: 'paid',
      });

    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Vet Visit',
        amount: 5000,
        date: thisMonthDate,
        category: 'PET_CARE_VET',
        paymentMode: 'UPI',
        isRecurring: false,
        frequency: 'monthly', // Should be forced to 'one-time' because isRecurring is false
        tags: ['Pet'],
        status: 'paid',
      });

    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Last Month Groceries',
        amount: 10000,
        date: prevMonthDate,
        category: 'FOOD_GROCERIES',
        paymentMode: 'UPI',
        isRecurring: false,
        frequency: 'one-time',
        tags: [],
        status: 'paid',
      });

    const listRes = await request(app)
      .get('/api/expenses')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.months.length).toBe(2);
    expect(listRes.body.months[0].monthKey > listRes.body.months[1].monthKey).toBe(true);
    expect(listRes.body.summary.thisMonthTotal).toBe(25000);
    expect(listRes.body.summary.lastMonthTotal).toBe(10000);
    expect(listRes.body.summary.averageMonthlyExpense).toBe(17500);
    expect(listRes.body.summary.highestCategory).toEqual({
      category: 'RENT_HOUSING',
      amount: 20000,
      percentage: 80,
    });

    const vetExpense = listRes.body.items.find((i: { title: string }) => i.title === 'Vet Visit');
    expect(vetExpense.frequency).toBe('one-time');
  });
});
