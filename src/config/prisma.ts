import { PrismaClient } from '@prisma/client';
import { env } from './env';
import { logger } from './logger';

declare global {
  // eslint-disable-next-line no-var
  var __ledgerlyPrisma__: PrismaClient | undefined;
}

export const prisma =
  global.__ledgerlyPrisma__ ??
  new PrismaClient({
    log:
      env.NODE_ENV === 'development'
        ? [
            { emit: 'event', level: 'error' },
            { emit: 'event', level: 'warn' },
          ]
        : [{ emit: 'event', level: 'error' }],
  });

prisma.$on('error' as never, (event: unknown) => {
  logger.error({ prismaError: event }, 'Prisma database error');
});

prisma.$on('warn' as never, (event: unknown) => {
  logger.warn({ prismaWarning: event }, 'Prisma database warning');
});

if (env.NODE_ENV !== 'production') {
  global.__ledgerlyPrisma__ = prisma;
}
