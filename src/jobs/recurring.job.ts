import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { recurringService } from '../services/recurring.service';

export function scheduleRecurringJob(): ScheduledTask {
  return cron.schedule(
    env.RECURRING_TX_CRON,
    async () => {
      logger.info('Starting scheduled recurring transactions job (IST)');
      try {
        await recurringService.runAll();
      } catch (err) {
        logger.error({ err }, 'Recurring transactions cron job failed');
      }
    },
    { timezone: 'Asia/Kolkata' },
  );
}
