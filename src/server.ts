import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { startCronJobs, stopCronJobs } from './jobs';
import { createApp } from './app';

async function bootstrap() {
  await prisma.$connect();
  logger.info('Connected to PostgreSQL via Prisma');

  const app = createApp();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        swaggerUrl: `${env.PUBLIC_URL ?? `http://localhost:${env.PORT}`}/api-docs`,
      },
      `${env.APP_NAME} listening`,
    );
  });

  startCronJobs();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    stopCronJobs();
    server.close(async () => {
      await prisma.$disconnect();
      logger.info('PostgreSQL connection closed. Exiting.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
