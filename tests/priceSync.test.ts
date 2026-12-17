import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import {
  priceSyncService,
  shouldSkipMorningStockUpdate,
  type PriceFetcher,
} from '../src/services/priceSync.service';
import { cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Stock & Mutual Fund Price Sync + Morning Skip Rule', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('skips 9:00 AM IST stock update when updated in yesterday 4:00 PM IST slot', () => {
    const yesterdayEveningIst = new Date('2026-12-14T16:02:00+05:30');
    const todayMorningIst = new Date('2026-12-15T09:00:00+05:30');
    const twoDaysAgoEveningIst = new Date('2026-12-12T16:02:00+05:30');

    expect(
      shouldSkipMorningStockUpdate('EVENING_1600', yesterdayEveningIst, todayMorningIst),
    ).toBe(true);

    expect(
      shouldSkipMorningStockUpdate('MORNING_0900', yesterdayEveningIst, todayMorningIst),
    ).toBe(false);

    expect(
      shouldSkipMorningStockUpdate('EVENING_1600', twoDaysAgoEveningIst, todayMorningIst),
    ).toBe(false);
  });

  it('updates stock & MF prices, inserts PriceHistory, and enforces morning skip in DB', async () => {
    const { user } = await createTestUser('prices');
    createdUserIds.push(user.id);

    const stock = await prisma.investment.create({
      data: {
        userId: user.id,
        type: 'STOCK',
        name: 'TCS',
        investedAmount: 34000,
        currentValue: 40000,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        status: 'active',
        isRecurring: false,
        details: {
          symbol: 'TCS',
          exchange: 'NSE',
          quantity: 10,
          averageBuyPrice: 3400,
          currentPrice: 4000,
        },
      },
    });

    const mf = await prisma.investment.create({
      data: {
        userId: user.id,
        type: 'MF',
        name: 'PPFAS',
        investedAmount: 10000,
        currentValue: 10000,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        status: 'active',
        isRecurring: false,
        details: {
          schemeName: 'Parag Parikh Flexi Cap Fund',
          fundHouse: 'PPFAS',
          folioNumber: 'F-123',
          units: 100,
          nav: 100,
          averagePurchaseNav: 100,
          category: 'equity',
          schemeCode: '122639',
        },
      },
    });

    const mockFetcher: PriceFetcher = {
      async fetchStockClose() {
        return {
          closePrice: 4250,
          priceDate: new Date('2026-12-14T00:00:00.000Z'),
          source: 'YAHOO_FINANCE',
        };
      },
      async fetchMutualFundNav() {
        return {
          nav: 112.5,
          priceDate: new Date('2026-12-14T00:00:00.000Z'),
          schemeCode: '122639',
          source: 'MFAPI',
        };
      },
    };

    // Yesterday 4:00 PM IST run
    const eveningReport = await priceSyncService.syncStocks('EVENING_1600', {
      userId: user.id,
      now: new Date('2026-12-14T16:00:00+05:30'),
      fetcher: mockFetcher,
    });
    expect(eveningReport.stocksUpdated).toBe(1);

    const updatedStock = await prisma.investment.findUniqueOrThrow({ where: { id: stock.id } });
    expect(Number(updatedStock.currentValue)).toBe(42500);
    expect(updatedStock.lastPriceSlot).toBe('EVENING_1600');

    // Today 9:00 AM IST run -> must SKIP because updated in yesterday's 4:00 PM slot!
    const morningReport = await priceSyncService.syncStocks('MORNING_0900', {
      userId: user.id,
      now: new Date('2026-12-15T09:00:00+05:30'),
      fetcher: mockFetcher,
    });
    expect(morningReport.stocksSkippedByEveningRule).toBe(1);
    expect(morningReport.stocksUpdated).toBe(0);

    // MF NAV sync
    const mfReport = await priceSyncService.syncMutualFunds('MF_NAV_2300', {
      userId: user.id,
      now: new Date('2026-12-14T23:00:00+05:30'),
      fetcher: mockFetcher,
    });
    expect(mfReport.mfUpdated).toBe(1);

    const updatedMf = await prisma.investment.findUniqueOrThrow({ where: { id: mf.id } });
    expect(Number(updatedMf.currentValue)).toBe(11250);

    const historyCount = await prisma.investmentPriceHistory.count({
      where: { userId: user.id },
    });
    expect(historyCount).toBe(2);
  });
});
