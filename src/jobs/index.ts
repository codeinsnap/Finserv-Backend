import type { ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { schedulePriceSyncJobs } from './priceSync.job';
import { scheduleRecurringJob } from './recurring.job';

let activeTasks: ScheduledTask[] = [];

export function startCronJobs(): void {
  if (!env.ENABLE_CRON_JOBS || env.NODE_ENV === 'test') {
    logger.info('Cron jobs disabled by configuration');
    return;
  }

  activeTasks = [scheduleRecurringJob(), ...schedulePriceSyncJobs()];
  logger.info(
    {
      recurringCron: env.RECURRING_TX_CRON,
      stockMorningCron: env.STOCK_MORNING_CRON,
      stockEveningCron: env.STOCK_EVENING_CRON,
      mfNavCron: env.MF_NAV_CRON,
      timezone: 'Asia/Kolkata',
    },
    'Scheduled background cron jobs started',
  );
}

export function stopCronJobs(): void {
  for (const task of activeTasks) {
    task.stop();
  }
  activeTasks = [];
}
