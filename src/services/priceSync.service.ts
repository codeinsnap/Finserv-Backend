import type { PriceSlot, Prisma } from '@prisma/client';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { auditRepository } from '../repositories/audit.repository';
import { investmentRepository } from '../repositories/investment.repository';
import { formatDateOnly, getIstNowParts, parseDateOnly } from '../utils/date';
import { round2, round4, toNumber } from '../utils/decimal';

export interface PriceSyncReport {
  slot: PriceSlot;
  stocksProcessed: number;
  stocksUpdated: number;
  stocksSkippedByEveningRule: number;
  mfProcessed: number;
  mfUpdated: number;
  errors: Array<{ investmentId: string; symbolOrCode: string; message: string }>;
}

interface StockQuoteResult {
  closePrice: number;
  priceDate: Date;
  source: string;
}

interface MfNavResult {
  nav: number;
  priceDate: Date;
  schemeCode: string;
  source: string;
}

/**
 * Exact morning skip rule:
 * When the 9:00 AM IST stock job runs, if the stock was already updated in
 * yesterday's 4:00 PM IST slot (or within that same post-close window), skip it.
 */
export function shouldSkipMorningStockUpdate(
  lastPriceSlot: PriceSlot | null | undefined,
  lastPriceUpdateAt: Date | null | undefined,
  referenceNow: Date = new Date(),
): boolean {
  if (lastPriceSlot !== 'EVENING_1600' || !lastPriceUpdateAt) {
    return false;
  }

  // Determine yesterday's post-close window start in IST (15:30 IST yesterday = 10:00 UTC yesterday)
  const istNow = getIstNowParts(referenceNow);
  // Start of today in IST (00:00 IST = UTC midnight minus 5h30m)
  const todayIstMidnightUtcMs =
    Date.UTC(istNow.year, istNow.month - 1, istNow.day) - 330 * 60 * 1000;
  // Yesterday 15:30 IST = todayIstMidnightUtcMs - 8.5 hours
  const yesterdayPostCloseStartMs = todayIstMidnightUtcMs - (8 * 60 + 30) * 60 * 1000;

  return lastPriceUpdateAt.getTime() >= yesterdayPostCloseStartMs;
}

async function fetchJsonWithTimeout<T>(url: string, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Ledgerly-Finance-Backend/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(env.PRICE_FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }
      return (await response.json()) as T;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export interface PriceFetcher {
  fetchStockClose(symbol: string, exchange: 'NSE' | 'BSE'): Promise<StockQuoteResult>;
  fetchMutualFundNav(schemeCode?: string, schemeName?: string): Promise<MfNavResult>;
}

const defaultPriceFetcher: PriceFetcher = {
  async fetchStockClose(symbol: string, exchange: 'NSE' | 'BSE'): Promise<StockQuoteResult> {
    const cleanSymbol = symbol.trim().toUpperCase();
    const suffix = exchange === 'BSE' ? '.BO' : '.NS';
    const yahooSymbol =
      cleanSymbol.endsWith('.NS') || cleanSymbol.endsWith('.BO')
        ? cleanSymbol
        : `${cleanSymbol}${suffix}`;

    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=5d`;
    const data = await fetchJsonWithTimeout<{
      chart?: {
        result?: Array<{
          meta?: { regularMarketPrice?: number; chartPreviousClose?: number; regularMarketTime?: number };
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    }>(url, 1);

    const result = data.chart?.result?.[0];
    if (!result) {
      throw new Error(`No chart data returned for ${yahooSymbol}`);
    }

    const closes = result.indicators?.quote?.[0]?.close ?? [];
    const timestamps = result.timestamp ?? [];

    // Prefer last completed daily close (or yesterday's close if market is currently open)
    const validPairs: Array<{ close: number; ts: number }> = [];
    for (let i = 0; i < closes.length; i += 1) {
      const val = closes[i];
      const ts = timestamps[i];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0 && typeof ts === 'number') {
        validPairs.push({ close: val, ts });
      }
    }

    if (validPairs.length > 0) {
      const latest = validPairs[validPairs.length - 1];
      const d = new Date(latest.ts * 1000);
      return {
        closePrice: round2(latest.close),
        priceDate: parseDateOnly(formatDateOnly(d)),
        source: 'YAHOO_FINANCE',
      };
    }

    const fallbackPrice = result.meta?.chartPreviousClose ?? result.meta?.regularMarketPrice;
    if (typeof fallbackPrice === 'number' && Number.isFinite(fallbackPrice) && fallbackPrice > 0) {
      return {
        closePrice: round2(fallbackPrice),
        priceDate: getIstNowParts().dateOnly,
        source: 'YAHOO_FINANCE',
      };
    }

    throw new Error(`Unable to extract closing price for ${yahooSymbol}`);
  },

  async fetchMutualFundNav(schemeCode?: string, schemeName?: string): Promise<MfNavResult> {
    let resolvedCode = schemeCode?.trim();

    if (!resolvedCode && schemeName?.trim()) {
      const query = schemeName.trim().split(/\s+/).slice(0, 4).join(' ');
      const searchUrl = `https://api.mfapi.in/mf/search?q=${encodeURIComponent(query)}`;
      const matches = await fetchJsonWithTimeout<
        Array<{ schemeCode: number | string; schemeName: string }>
      >(searchUrl, 1);

      if (Array.isArray(matches) && matches.length > 0) {
        const lowerTarget = schemeName.trim().toLowerCase();
        const exact = matches.find((m) => m.schemeName.toLowerCase() === lowerTarget);
        resolvedCode = String((exact ?? matches[0]).schemeCode);
      }
    }

    if (!resolvedCode) {
      throw new Error('Mutual fund schemeCode or matching schemeName is required for NAV lookup');
    }

    const url = `https://api.mfapi.in/mf/${encodeURIComponent(resolvedCode)}`;
    const payload = await fetchJsonWithTimeout<{
      meta?: { scheme_code?: number | string };
      data?: Array<{ date: string; nav: string }>;
      status?: string;
    }>(url, 1);

    const latest = payload.data?.[0];
    if (!latest || !latest.nav) {
      throw new Error(`No NAV data returned from MFAPI for scheme ${resolvedCode}`);
    }

    const nav = Number(latest.nav);
    if (!Number.isFinite(nav) || nav <= 0) {
      throw new Error(`Invalid NAV value '${latest.nav}' for scheme ${resolvedCode}`);
    }

    // MFAPI date format is DD-MM-YYYY
    const [dd, mm, yyyy] = latest.date.split('-');
    const priceDate =
      dd && mm && yyyy && yyyy.length === 4
        ? parseDateOnly(`${yyyy}-${mm}-${dd}`)
        : getIstNowParts().dateOnly;

    return {
      nav: round4(nav),
      priceDate,
      schemeCode: String(payload.meta?.scheme_code ?? resolvedCode),
      source: 'MFAPI',
    };
  },
};

export const priceSyncService = {
  async syncStocks(
    slot: 'MORNING_0900' | 'EVENING_1600' | 'MANUAL',
    options: {
      force?: boolean;
      userId?: string;
      investmentId?: string;
      now?: Date;
      fetcher?: PriceFetcher;
    } = {},
  ): Promise<PriceSyncReport> {
    const now = options.now ?? new Date();
    const fetcher = options.fetcher ?? defaultPriceFetcher;
    const stocks = await investmentRepository.findActiveByTypes(
      ['STOCK'],
      options.userId,
      options.investmentId,
    );

    const report: PriceSyncReport = {
      slot,
      stocksProcessed: stocks.length,
      stocksUpdated: 0,
      stocksSkippedByEveningRule: 0,
      mfProcessed: 0,
      mfUpdated: 0,
      errors: [],
    };

    for (const inv of stocks) {
      const details = (inv.details ?? {}) as Record<string, unknown>;
      const symbol = String(details.symbol ?? '').trim();
      const exchange = (String(details.exchange ?? 'NSE').toUpperCase() === 'BSE'
        ? 'BSE'
        : 'NSE') as 'NSE' | 'BSE';
      const quantity = toNumber(details.quantity as number | undefined);
      const previousPrice =
        details.currentPrice !== undefined ? toNumber(details.currentPrice as number) : null;

      if (
        slot === 'MORNING_0900' &&
        !options.force &&
        shouldSkipMorningStockUpdate(inv.lastPriceSlot, inv.lastPriceUpdateAt, now)
      ) {
        report.stocksSkippedByEveningRule += 1;
        continue;
      }

      if (!symbol || quantity <= 0) {
        report.errors.push({
          investmentId: inv.id,
          symbolOrCode: symbol || inv.name,
          message: 'Missing stock symbol or invalid quantity',
        });
        continue;
      }

      try {
        const quote = await fetcher.fetchStockClose(symbol, exchange);
        const newCurrentValue = round2(quantity * quote.closePrice);
        const nextDetails: Record<string, unknown> = {
          ...details,
          currentPrice: quote.closePrice,
        };

        await investmentRepository.applyPriceUpdate({
          investmentId: inv.id,
          userId: inv.userId,
          symbolOrCode: `${symbol}.${exchange === 'BSE' ? 'BO' : 'NS'}`,
          assetType: 'STOCK',
          newPrice: quote.closePrice,
          previousPrice,
          newCurrentValue,
          nextDetails: nextDetails as Prisma.InputJsonValue,
          slot,
          source: quote.source,
          priceDate: quote.priceDate,
          fetchedAt: now,
        });

        report.stocksUpdated += 1;
      } catch (err) {
        report.errors.push({
          investmentId: inv.id,
          symbolOrCode: symbol,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    await auditRepository.log({
      userId: options.userId ?? null,
      entityType: 'PriceSync',
      action: `STOCK_SYNC_${slot}`,
      metadata: {
        processed: report.stocksProcessed,
        updated: report.stocksUpdated,
        skipped: report.stocksSkippedByEveningRule,
        errorCount: report.errors.length,
      },
    });

    logger.info({ report }, 'Stock price sync completed');
    return report;
  },

  async syncMutualFunds(
    slot: 'MF_NAV_2300' | 'MANUAL' = 'MF_NAV_2300',
    options: {
      userId?: string;
      investmentId?: string;
      now?: Date;
      fetcher?: PriceFetcher;
    } = {},
  ): Promise<PriceSyncReport> {
    const now = options.now ?? new Date();
    const fetcher = options.fetcher ?? defaultPriceFetcher;
    const mfs = await investmentRepository.findActiveByTypes(
      ['MF'],
      options.userId,
      options.investmentId,
    );

    const report: PriceSyncReport = {
      slot,
      stocksProcessed: 0,
      stocksUpdated: 0,
      stocksSkippedByEveningRule: 0,
      mfProcessed: mfs.length,
      mfUpdated: 0,
      errors: [],
    };

    for (const inv of mfs) {
      const details = (inv.details ?? {}) as Record<string, unknown>;
      const schemeCode = details.schemeCode ? String(details.schemeCode) : undefined;
      const schemeName = details.schemeName ? String(details.schemeName) : inv.name;
      const units = toNumber(details.units as number | undefined);
      const previousPrice =
        details.nav !== undefined ? toNumber(details.nav as number) : null;

      if (units <= 0) {
        report.errors.push({
          investmentId: inv.id,
          symbolOrCode: schemeCode ?? schemeName,
          message: 'Mutual fund units must be greater than zero',
        });
        continue;
      }

      try {
        const navRes = await fetcher.fetchMutualFundNav(schemeCode, schemeName);
        const newCurrentValue = round2(units * navRes.nav);
        const nextDetails: Record<string, unknown> = {
          ...details,
          nav: navRes.nav,
          schemeCode: navRes.schemeCode,
        };

        await investmentRepository.applyPriceUpdate({
          investmentId: inv.id,
          userId: inv.userId,
          symbolOrCode: navRes.schemeCode,
          assetType: 'MF',
          newPrice: navRes.nav,
          previousPrice,
          newCurrentValue,
          nextDetails: nextDetails as Prisma.InputJsonValue,
          slot,
          source: navRes.source,
          priceDate: navRes.priceDate,
          fetchedAt: now,
        });

        report.mfUpdated += 1;
      } catch (err) {
        report.errors.push({
          investmentId: inv.id,
          symbolOrCode: schemeCode ?? schemeName,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    await auditRepository.log({
      userId: options.userId ?? null,
      entityType: 'PriceSync',
      action: `MF_SYNC_${slot}`,
      metadata: {
        processed: report.mfProcessed,
        updated: report.mfUpdated,
        errorCount: report.errors.length,
      },
    });

    logger.info({ report }, 'Mutual fund NAV sync completed');
    return report;
  },

  async refreshForUser(
    userId: string,
    options: { force?: boolean; investmentId?: string; fetcher?: PriceFetcher } = {},
  ) {
    const [stockReport, mfReport] = await Promise.all([
      this.syncStocks('MANUAL', {
        force: options.force ?? true,
        userId,
        investmentId: options.investmentId,
        fetcher: options.fetcher,
      }),
      this.syncMutualFunds('MANUAL', {
        userId,
        investmentId: options.investmentId,
        fetcher: options.fetcher,
      }),
    ]);

    return {
      stocks: stockReport,
      mutualFunds: mfReport,
      refreshedAt: new Date().toISOString(),
    };
  },
};
