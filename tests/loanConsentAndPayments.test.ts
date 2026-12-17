import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { app, cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Loans RBI Consent & EMI Payment Math', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('enforces RBI consent on loan identifiers, purges on revocation, logs ConsentLog, and updates payment math', async () => {
    const { user, accessToken } = await createTestUser('loan');
    createdUserIds.push(user.id);

    // 1. Reject creating loan with loanAccountNumber when consentGiven !== true
    const rejectCreate = await request(app)
      .post('/api/loans')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'PERSONAL_LOAN',
        name: 'Test Loan',
        lender: 'HDFC Bank',
        loanAccountNumber: 'PL-999111',
        principalAmount: 100000,
        currentOutstanding: 100000,
        interestRate: 11,
        interestType: 'fixed',
        emiAmount: 10000,
        emiDueDate: 5,
        tenureMonths: 12,
        remainingTenureMonths: 12,
        startDate: '2026-01-05',
        endDate: '2027-01-05',
        status: 'active',
        consentGiven: false,
      });
    expect(rejectCreate.status).toBe(400);

    // 2. Create loan with explicit consentGiven = true
    const createRes = await request(app)
      .post('/api/loans')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'PERSONAL_LOAN',
        name: 'HDFC Personal Loan',
        lender: 'HDFC Bank',
        loanAccountNumber: 'PL-999111',
        loanNumber: 'SANC-2026-01',
        principalAmount: 100000,
        currentOutstanding: 20000,
        interestRate: 11,
        interestType: 'fixed',
        emiAmount: 10000,
        emiDueDate: 5,
        tenureMonths: 12,
        remainingTenureMonths: 2,
        startDate: '2026-01-05',
        endDate: '2027-01-05',
        status: 'active',
        consentGiven: true,
      });
    expect(createRes.status).toBe(201);
    const loanId = createRes.body.id as string;
    expect(createRes.body.loanAccountNumber).toBe('PL-999111');

    // ConsentLog should contain GRANTED
    const logsAfterGrant = await prisma.consentLog.findMany({
      where: { loanId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logsAfterGrant.length).toBe(1);
    expect(logsAfterGrant[0].action).toBe('GRANTED');

    // Search should match loanAccountNumber while consentGiven is true
    const searchWithConsent = await request(app)
      .get('/api/loans?search=PL-999111')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(searchWithConsent.status).toBe(200);
    expect(searchWithConsent.body.items.length).toBe(1);

    // 3. Add a pending payment, then update to paid -> checks payment math & reversal
    const addPending = await request(app)
      .post(`/api/loans/${loanId}/payments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        paymentDate: '2026-12-05',
        emiAmount: 10500,
        principalComponent: 10000,
        interestComponent: 500,
        status: 'pending',
        paymentMode: 'auto-debit',
      });
    expect(addPending.status).toBe(201);
    expect(addPending.body.currentOutstanding).toBe(20000); // Pending does not reduce outstanding
    const paymentId = addPending.body.payments[0].id as string;

    // Update pending -> paid
    const markPaid = await request(app)
      .put(`/api/loans/${loanId}/payments/${paymentId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'paid' });
    expect(markPaid.status).toBe(200);
    expect(markPaid.body.currentOutstanding).toBe(10000);
    expect(markPaid.body.totalPaidAmount).toBe(10500);
    expect(markPaid.body.totalInterestPaid).toBe(500);
    expect(markPaid.body.remainingTenureMonths).toBe(1);

    // Add final payment -> auto-closes loan when outstanding hits 0
    const finalPayment = await request(app)
      .post(`/api/loans/${loanId}/payments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        paymentDate: '2026-12-10',
        emiAmount: 10200,
        principalComponent: 10000,
        interestComponent: 200,
        status: 'paid',
        paymentMode: 'UPI',
      });
    expect(finalPayment.status).toBe(201);
    expect(finalPayment.body.currentOutstanding).toBe(0);
    expect(finalPayment.body.remainingTenureMonths).toBe(0);
    expect(finalPayment.body.status).toBe('closed');

    // 4. Revoke consent -> purges loanAccountNumber & loanNumber and records REVOKED
    const revokeRes = await request(app)
      .put(`/api/loans/${loanId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ consentGiven: false });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.consentGiven).toBe(false);
    expect(revokeRes.body.consentGivenAt).toBeNull();
    expect(revokeRes.body.loanAccountNumber).toBeUndefined();
    expect(revokeRes.body.loanNumber).toBeUndefined();

    const logsAfterRevoke = await prisma.consentLog.findMany({
      where: { loanId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logsAfterRevoke.length).toBe(2);
    expect(logsAfterRevoke[1].action).toBe('REVOKED');
  });
});
