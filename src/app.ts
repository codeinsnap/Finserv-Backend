import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { buildOpenApiSpec } from './config/swagger';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { apiRateLimiter } from './middlewares/rateLimiter';
import { requestLogger } from './middlewares/requestLogger';
import { sanitizeInput } from './middlewares/sanitize';
import { apiRouter } from './routes';

function compileOriginMatcher(pattern: string): (origin: string) => boolean {
  if (pattern === '*') return () => true;
  if (!pattern.includes('*')) {
    return (origin) => origin === pattern;
  }
  const escaped = pattern
    .replaceAll(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('\\*', '[a-zA-Z0-9-]+');
  const regex = new RegExp(`^${escaped}$`);
  return (origin) => regex.test(origin);
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
    }),
  );

  const rawOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (env.NODE_ENV === 'development') {
    for (const localOrigin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
      if (!rawOrigins.includes(localOrigin)) rawOrigins.push(localOrigin);
    }
  }

  const originMatchers = rawOrigins.map(compileOriginMatcher);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalizedOrigin = origin.replace(/\/+$/, '');
        if (originMatchers.some((matches) => matches(normalizedOrigin))) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(sanitizeInput);
  app.use(requestLogger);
  app.use('/api', apiRateLimiter);

  const openApiSpec = buildOpenApiSpec();
  app.get('/api-docs.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, { explorer: true }));

  app.get('/', (_req, res) => {
    res.status(200).json({
      service: env.APP_NAME,
      status: 'running',
      environment: env.NODE_ENV,
      docs: '/api-docs',
      health: '/health',
    });
  });

  app.get('/health', async (_req, res) => {
    const start = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: 'ok',
      service: env.APP_NAME,
      environment: env.NODE_ENV,
      database: 'connected',
      dbLatencyMs: Date.now() - start,
      currency: 'INR',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
