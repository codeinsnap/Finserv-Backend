import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_DASHBOARD_GOALS } from '../src/constants/taxonomies';

const prisma = new PrismaClient();

function d(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

async function main() {
  const email = 'alex.morgan@example.com';

  // Clean existing demo user to keep seed idempotent
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.delete({ where: { id: existing.id } });
  }

  const passwordHash = await bcrypt.hash('Password@123', 10);

  const user = await prisma.user.create({
    data: {
      name: 'Alex Morgan',
      email,
      passwordHash,
      role: 'Personal account',
      initials: 'AM',
      location: 'Mumbai, India',
      joined: 'March 2023',
      accountCreatedAt: new Date('2023-03-01T00:00:00.000Z'),
    },
  });

  await prisma.dashboardGoal.createMany({
    data: DEFAULT_DASHBOARD_GOALS.map((goal) => ({
      userId: user.id,
      kind: goal.kind,
      name: goal.name,
      targetAmount: goal.targetAmount,
      isLimit: goal.isLimit,
    })),
  });

  // Custom taxonomies
  await prisma.customTaxonomy.createMany({
    data: [
      { userId: user.id, kind: 'EARNING_TYPE', name: 'DIVIDEND_INCOME' },
      { userId: user.id, kind: 'EXPENSE_CATEGORY', name: 'PET_CARE' },
      { userId: user.id, kind: 'LOAN_TYPE', name: 'CONSUMER_DURABLE_LOAN' },
      { userId: user.id, kind: 'INVESTMENT_TYPE', name: 'SOVEREIGN_GOLD_BOND' },
    ],
  });

  // 1. Investments (FD, STOCK, MF, PPF, NPS)
  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'FD',
      name: 'HDFC Bank 3-Year Term Deposit',
      investedAmount: 300000,
      currentValue: 356420,
      startDate: d('2024-06-15'),
      status: 'active',
      isRecurring: false,
      notes: 'Auto-renewal disabled. Held as medium-term emergency reserve.',
      details: {
        bankName: 'HDFC Bank',
        interestRate: 7.25,
        tenureMonths: 36,
        maturityDate: '2027-06-15',
        interestPayout: 'on-maturity',
        principalAmount: 300000,
      },
    },
  });

  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'FD',
      name: 'ICICI Bank Quarterly Income FD',
      investedAmount: 150000,
      currentValue: 172560,
      startDate: d('2023-08-01'),
      status: 'matured',
      isRecurring: false,
      notes: 'Matured in August 2025; proceeds ready for reinvestment.',
      details: {
        bankName: 'ICICI Bank',
        interestRate: 7.1,
        tenureMonths: 24,
        maturityDate: '2025-08-01',
        interestPayout: 'quarterly',
        principalAmount: 150000,
      },
    },
  });

  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'STOCK',
      name: 'Tata Consultancy Services',
      investedAmount: 95760,
      currentValue: 115500,
      startDate: d('2023-11-12'),
      status: 'active',
      isRecurring: false,
      notes: 'Core large-cap IT holding for long-term compounding and dividends.',
      details: {
        symbol: 'TCS',
        exchange: 'NSE',
        quantity: 28,
        averageBuyPrice: 3420,
        currentPrice: 4125,
        sector: 'Information Technology',
      },
      contributions: {
        create: [
          {
            userId: user.id,
            date: d('2023-11-12'),
            amount: 51300,
            note: 'Initial 15 shares @ ₹3,420',
          },
          {
            userId: user.id,
            date: d('2024-05-18'),
            amount: 44460,
            note: 'Added 13 shares @ ₹3,420',
          },
        ],
      },
    },
  });

  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'STOCK',
      name: 'HDFC Bank Limited',
      investedAmount: 118500,
      currentValue: 130875,
      startDate: d('2024-03-04'),
      status: 'active',
      isRecurring: false,
      notes: 'Accumulated post-merger dip for long-term banking exposure.',
      details: {
        symbol: 'HDFCBANK',
        exchange: 'NSE',
        quantity: 75,
        averageBuyPrice: 1580,
        currentPrice: 1745,
        sector: 'Banking & Finance',
      },
    },
  });

  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'MF',
      name: 'Parag Parikh Flexi Cap SIP',
      investedAmount: 285000,
      currentValue: 356744,
      startDate: d('2024-07-05'),
      status: 'active',
      isRecurring: true,
      recurringAmount: 15000,
      recurringDay: 5,
      nextRunDate: d('2027-01-05'),
      notes: 'Primary core equity SIP debited on the 5th of every month.',
      details: {
        schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan Growth',
        fundHouse: 'PPFAS Mutual Fund',
        folioNumber: '10294857/14',
        units: 4215.84,
        nav: 84.62,
        averagePurchaseNav: 67.6,
        category: 'equity',
        schemeCode: '122639',
      },
      contributions: {
        create: [
          { userId: user.id, date: d('2026-07-05'), amount: 15000, note: 'Monthly SIP installment' },
          { userId: user.id, date: d('2026-08-05'), amount: 15000, note: 'Monthly SIP installment' },
          { userId: user.id, date: d('2026-09-05'), amount: 15000, note: 'Monthly SIP installment' },
          { userId: user.id, date: d('2026-10-05'), amount: 15000, note: 'Monthly SIP installment' },
          { userId: user.id, date: d('2026-11-05'), amount: 15000, note: 'Monthly SIP installment' },
          { userId: user.id, date: d('2026-12-05'), amount: 15000, note: 'Monthly SIP installment' },
        ],
      },
    },
  });

  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'PPF',
      name: 'SBI Public Provident Fund',
      investedAmount: 420000,
      currentValue: 498500,
      startDate: d('2022-04-10'),
      status: 'active',
      isRecurring: true,
      recurringAmount: 12500,
      recurringDay: 10,
      nextRunDate: d('2027-01-10'),
      notes: 'Tax-free EEE sovereign compounding account.',
      details: {
        accountNumber: 'PPF-SBI-0092841',
        currentBalance: 498500,
        financialYearContribution: 112500,
        interestRate: 7.1,
        maturityDate: '2037-04-10',
        contributionFrequency: 'monthly',
      },
      contributions: {
        create: [
          { userId: user.id, date: d('2026-10-10'), amount: 12500, note: 'Monthly PPF deposit' },
          { userId: user.id, date: d('2026-11-10'), amount: 12500, note: 'Monthly PPF deposit' },
          { userId: user.id, date: d('2026-12-10'), amount: 12500, note: 'Monthly PPF deposit' },
        ],
      },
    },
  });

  await prisma.investment.create({
    data: {
      userId: user.id,
      type: 'NPS',
      name: 'NPS Tier-I Retirement Corpus',
      investedAmount: 240000,
      currentValue: 294800,
      startDate: d('2023-05-15'),
      status: 'active',
      isRecurring: true,
      recurringAmount: 10000,
      recurringDay: 15,
      nextRunDate: d('2027-01-15'),
      notes: 'Section 80CCD(1B) retirement allocation.',
      details: {
        pran: '110092837465',
        tier: 'Tier-I',
        currentCorpus: 294800,
        contributionAmount: 10000,
        fundManager: 'HDFC Pension Management',
        allocation: {
          equity: 60,
          corporate: 25,
          government: 15,
        },
      },
      contributions: {
        create: [
          { userId: user.id, date: d('2026-11-15'), amount: 10000, note: 'Monthly NPS Tier-I' },
          { userId: user.id, date: d('2026-12-14'), amount: 10000, note: 'Monthly NPS Tier-I' },
        ],
      },
    },
  });

  // 2. Earnings
  await prisma.earning.create({
    data: {
      userId: user.id,
      type: 'SALARY',
      title: 'December 2026 Monthly Salary',
      amount: 142000,
      date: d('2026-12-01'),
      isRecurring: true,
      frequency: 'monthly',
      nextRunDate: d('2027-01-01'),
      source: 'Horizon FinTech Pvt Ltd',
      notes: 'Net salary credited after TDS and EPF deductions.',
      tags: ['primary-income', 'payroll', 'tax-deducted'],
      status: 'received',
      details: {
        employer: 'Horizon FinTech Pvt Ltd',
        payCycle: 'monthly',
        grossAmount: 165000,
        netAmount: 142000,
        deductions: { tax: 15800, pf: 7000, other: 200 },
      },
      history: {
        create: [
          { date: d('2026-10-01'), amount: 142000, note: 'October payroll' },
          { date: d('2026-11-01'), amount: 142000, note: 'November payroll' },
          { date: d('2026-12-01'), amount: 142000, note: 'December payroll' },
        ],
      },
    },
  });

  await prisma.earning.createMany({
    data: [
      {
        userId: user.id,
        type: 'SALARY',
        title: 'November 2026 Monthly Salary',
        amount: 142000,
        date: d('2026-11-01'),
        isRecurring: false,
        frequency: 'one_time',
        source: 'Horizon FinTech Pvt Ltd',
        tags: ['primary-income', 'payroll'],
        status: 'received',
      },
      {
        userId: user.id,
        type: 'SALARY',
        title: 'October 2026 Monthly Salary',
        amount: 142000,
        date: d('2026-10-01'),
        isRecurring: false,
        frequency: 'one_time',
        source: 'Horizon FinTech Pvt Ltd',
        tags: ['primary-income', 'payroll'],
        status: 'received',
      },
      {
        userId: user.id,
        type: 'INTRADAY_TRADING',
        title: 'NIFTY Momentum Intraday Trade',
        amount: 8450,
        date: d('2026-12-08'),
        isRecurring: false,
        frequency: 'one_time',
        source: 'Zerodha Kite',
        tags: ['trading', 'intraday'],
        status: 'received',
        details: {
          symbol: 'RELIANCE',
          quantity: 100,
          buyPrice: 2810,
          sellPrice: 2896,
          profitLoss: 8450,
          brokerage: 150,
          tradeDate: '2026-12-08',
        },
      },
      {
        userId: user.id,
        type: 'INTRADAY_TRADING',
        title: 'BankNifty Stop-Loss Hit',
        amount: -3200,
        date: d('2026-12-11'),
        isRecurring: false,
        frequency: 'one_time',
        source: 'Zerodha Kite',
        notes: 'Controlled stop-loss exit during afternoon volatility.',
        tags: ['trading', 'intraday', 'loss'],
        status: 'received',
        details: {
          symbol: 'HDFCBANK',
          quantity: 50,
          buyPrice: 1765,
          sellPrice: 1703,
          profitLoss: -3200,
          brokerage: 100,
          tradeDate: '2026-12-11',
        },
      },
      {
        userId: user.id,
        type: 'FREELANCING',
        title: 'FinTech Architecture Advisory',
        amount: 35000,
        date: d('2026-12-12'),
        isRecurring: false,
        frequency: 'one_time',
        source: 'Apex Labs',
        tags: ['consulting', 'side-income'],
        status: 'pending',
        details: {
          clientName: 'Apex Labs',
          projectName: 'API Performance Audit',
          invoiceNumber: 'INV-2026-042',
          paymentMethod: 'NEFT',
        },
      },
      {
        userId: user.id,
        type: 'YOUTUBE',
        title: 'YouTube AdSense December Payout',
        amount: 14800,
        date: d('2026-11-24'),
        isRecurring: false,
        frequency: 'one_time',
        source: 'Google AdSense',
        tags: ['creator', 'youtube'],
        status: 'received',
        details: {
          platformHandle: '@alexfinancein',
          contentType: 'Long-form personal finance tutorials',
          views: 128400,
          engagement: '5.4%',
        },
      },
    ],
  });

  // 3. Loans + Payments + RBI Consent Logs
  const homeLoan = await prisma.loan.create({
    data: {
      userId: user.id,
      type: 'HOME_LOAN',
      name: 'HDFC Home Loan - Andheri',
      lender: 'HDFC Bank',
      loanAccountNumber: 'HL-9048271650',
      loanNumber: 'SANC-MH-2024-8812',
      principalAmount: 4500000,
      currentOutstanding: 4082500,
      interestRate: 8.55,
      interestType: 'floating',
      emiAmount: 44400,
      emiDueDate: 5,
      tenureMonths: 180,
      remainingTenureMonths: 148,
      startDate: d('2024-04-05'),
      endDate: d('2039-04-05'),
      status: 'active',
      totalPaidAmount: 1420800,
      totalInterestPaid: 1003300,
      collateral: 'Flat 704, Meridian Residency, Andheri West, Mumbai',
      notes: 'Linked to repo-rate benchmark; annual 1x prepayment planned in March.',
      tags: ['housing', 'section-24b', '80c'],
      consentGiven: true,
      consentGivenAt: new Date('2024-04-05T10:15:00.000Z'),
      autoDebit: true,
      payments: {
        create: [
          {
            paymentDate: d('2026-10-05'),
            emiAmount: 44400,
            principalComponent: 15020,
            interestComponent: 29380,
            status: 'paid',
            paymentMode: 'auto-debit',
            transactionReference: 'NACH-2610-3381',
            lateFee: 0,
            notes: 'October 2026 monthly EMI',
            outstandingAfterPayment: 4112870,
          },
          {
            paymentDate: d('2026-11-05'),
            emiAmount: 44400,
            principalComponent: 15130,
            interestComponent: 29270,
            status: 'paid',
            paymentMode: 'auto-debit',
            transactionReference: 'NACH-2611-6290',
            lateFee: 0,
            notes: 'November 2026 monthly EMI',
            outstandingAfterPayment: 4097740,
          },
          {
            paymentDate: d('2026-12-05'),
            emiAmount: 44400,
            principalComponent: 15240,
            interestComponent: 29160,
            status: 'paid',
            paymentMode: 'auto-debit',
            transactionReference: 'NACH-2612-5540',
            lateFee: 0,
            notes: 'December 2026 monthly EMI',
            outstandingAfterPayment: 4082500,
          },
        ],
      },
    },
  });

  const carLoan = await prisma.loan.create({
    data: {
      userId: user.id,
      type: 'CAR_LOAN',
      name: 'ICICI Car Loan - Hyundai Creta',
      lender: 'ICICI Bank',
      loanAccountNumber: 'AL-5541092834',
      loanNumber: 'CAR-MUM-2025-1904',
      principalAmount: 950000,
      currentOutstanding: 648000,
      interestRate: 9.1,
      interestType: 'fixed',
      emiAmount: 19750,
      emiDueDate: 10,
      tenureMonths: 60,
      remainingTenureMonths: 38,
      startDate: d('2025-02-10'),
      endDate: d('2030-02-10'),
      status: 'active',
      totalPaidAmount: 434500,
      totalInterestPaid: 132500,
      collateral: 'Hyundai Creta SX(O) - MH02FG4821',
      tags: ['auto', 'vehicle'],
      consentGiven: true,
      consentGivenAt: new Date('2025-02-10T09:00:00.000Z'),
      autoDebit: true,
      payments: {
        create: [
          {
            paymentDate: d('2026-11-10'),
            emiAmount: 19750,
            principalComponent: 14720,
            interestComponent: 5030,
            status: 'paid',
            paymentMode: 'auto-debit',
            transactionReference: 'ICICI-AL-2611',
            lateFee: 0,
            outstandingAfterPayment: 662840,
          },
          {
            paymentDate: d('2026-12-10'),
            emiAmount: 19750,
            principalComponent: 14840,
            interestComponent: 4910,
            status: 'paid',
            paymentMode: 'auto-debit',
            transactionReference: 'ICICI-AL-2612',
            lateFee: 0,
            outstandingAfterPayment: 648000,
          },
        ],
      },
    },
  });

  await prisma.loan.create({
    data: {
      userId: user.id,
      type: 'PERSONAL_LOAN',
      name: 'Bajaj Finserv Home Renovation Loan',
      lender: 'Bajaj Finserv',
      principalAmount: 250000,
      currentOutstanding: 0,
      interestRate: 12.25,
      interestType: 'fixed',
      emiAmount: 11800,
      emiDueDate: 15,
      tenureMonths: 24,
      remainingTenureMonths: 0,
      startDate: d('2024-01-15'),
      endDate: d('2025-12-15'),
      status: 'closed',
      totalPaidAmount: 283200,
      totalInterestPaid: 33200,
      tags: ['renovation', 'closed'],
      consentGiven: false,
      consentGivenAt: null,
      autoDebit: false,
    },
  });

  await prisma.consentLog.createMany({
    data: [
      {
        userId: user.id,
        loanId: homeLoan.id,
        action: 'GRANTED',
        fieldsCovered: ['loanAccountNumber', 'loanNumber'],
      },
      {
        userId: user.id,
        loanId: carLoan.id,
        action: 'GRANTED',
        fieldsCovered: ['loanAccountNumber', 'loanNumber'],
      },
    ],
  });

  // 4. Expenses across multiple months (including recent days for 7d/14d charts)
  await prisma.expense.createMany({
    data: [
      {
        userId: user.id,
        title: 'Rent - Landlord',
        amount: 18000,
        date: d('2026-12-01'),
        category: 'RENT_HOUSING',
        subcategory: 'Monthly Rent',
        paymentMode: 'Net Banking',
        isRecurring: true,
        frequency: 'monthly',
        nextRunDate: d('2027-01-01'),
        merchant: 'Ramesh Kulkarni',
        notes: 'December apartment rent transferred via NEFT.',
        tags: ['housing', 'fixed', 'essential'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'BigBasket Weekly Groceries',
        amount: 4250,
        date: d('2026-12-10'),
        category: 'FOOD_GROCERIES',
        subcategory: 'Supermarket',
        paymentMode: 'UPI',
        isRecurring: false,
        frequency: 'one_time',
        merchant: 'BigBasket',
        tags: ['groceries', 'essentials'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'Adani Electricity Bill',
        amount: 2680,
        date: d('2026-12-06'),
        category: 'UTILITIES',
        subcategory: 'Electricity',
        paymentMode: 'UPI',
        isRecurring: true,
        frequency: 'monthly',
        nextRunDate: d('2027-01-06'),
        merchant: 'Adani Electricity',
        tags: ['utilities', 'bills'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'Airtel Fiber Broadband',
        amount: 1179,
        date: d('2026-12-12'),
        category: 'SUBSCRIPTIONS',
        subcategory: 'Internet',
        paymentMode: 'Credit Card',
        isRecurring: true,
        frequency: 'monthly',
        nextRunDate: d('2027-01-12'),
        merchant: 'Bharti Airtel',
        tags: ['internet', 'recurring'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'IndianOil Fuel Refill',
        amount: 3400,
        date: d('2026-12-13'),
        category: 'TRANSPORTATION',
        subcategory: 'Fuel',
        paymentMode: 'Credit Card',
        isRecurring: false,
        frequency: 'one_time',
        merchant: 'IndianOil',
        tags: ['fuel', 'car'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'Health Checkup & Pharmacy',
        amount: 2890,
        date: d('2026-12-14'),
        category: 'HEALTHCARE',
        subcategory: 'Diagnostics',
        paymentMode: 'UPI',
        isRecurring: false,
        frequency: 'one_time',
        merchant: 'Apollo Diagnostics',
        tags: ['health'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'Rent - Landlord (Nov)',
        amount: 18000,
        date: d('2026-11-01'),
        category: 'RENT_HOUSING',
        subcategory: 'Monthly Rent',
        paymentMode: 'Net Banking',
        isRecurring: false,
        frequency: 'one_time',
        merchant: 'Ramesh Kulkarni',
        tags: ['housing', 'fixed'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'November Groceries & Dining',
        amount: 11400,
        date: d('2026-11-18'),
        category: 'FOOD_GROCERIES',
        subcategory: 'Groceries',
        paymentMode: 'UPI',
        isRecurring: false,
        frequency: 'one_time',
        merchant: 'DMart',
        tags: ['groceries'],
        status: 'paid',
      },
      {
        userId: user.id,
        title: 'Goa Weekend Flight & Stay',
        amount: 14500,
        date: d('2026-10-22'),
        category: 'TRAVEL',
        subcategory: 'Weekend Trip',
        paymentMode: 'Credit Card',
        isRecurring: false,
        frequency: 'one_time',
        merchant: 'MakeMyTrip',
        tags: ['travel', 'vacation'],
        status: 'paid',
      },
    ],
  });

  console.log(`Seeded Ledgerly database for user ${email} (${user.id})`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
