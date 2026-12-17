import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { priceSyncService } from '../services/priceSync.service';

export function schedulePriceSyncJobs(): ScheduledTask[] {
  const morningStockTask = cron.schedule(
    env.STOCK_MORNING_CRON,
    async () => {
      logger.info('Starting 9:00 AM IST stock price sync job');
      try {
        await priceSyncService.syncStocks('MORNING_0900');
      } catch (err) {
        logger.error({ err }, 'Morning stock price sync failed');
      }
    },
    { timezone: 'Asia/Kolkata' },
  );

  const eveningStockTask = cron.schedule(
    env.STOCK_EVENING_CRON,
    async () => {
      logger.info('Starting 4:00 PM IST stock price sync job');
      try {
        await priceSyncService.syncStocks('EVENING_1600');
      } catch (err) {
        logger.error({ err }, 'Evening stock price sync failed');
      }
    },
    { timezone: 'Asia/Kolkata' },
  );

  const mfNavTask = cron.schedule(
    env.MF_NAV_CRON,
    async () => {
      logger.info('Starting 11:00 PM IST Mutual Fund NAV sync job');
      try {
        await priceSyncService.syncMutualFunds('MF_NAV_2300');
      } catch (err) {
        logger.error({ err }, 'Mutual fund NAV sync failed');
      }
    },
    { timezone: 'Asia/Kolkata' },
  );

  return [morningStockTask, eveningStockTask, mfNavTask];
}
