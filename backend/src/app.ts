import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { globalLimiter } from './middleware/rateLimiters';
import { apiRouter } from './routes';
import { logger } from './utils/logger';

/** Builds the Express app without starting a server (used by tests too). */
export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind Vercel's proxy the client IP is in X-Forwarded-For; trust exactly one hop
  // so rate limits key on the real visitor, not the proxy.
  if (env.isServerless) app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      // Only origins listed in CORS_ORIGINS may call the API from a browser.
      // Requests with no Origin (curl, server-to-server) are allowed.
      origin: (origin, callback) => callback(null, !origin || env.corsOrigins.includes(origin)),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  // Lightweight request log (method, path, status, duration). Never logs bodies,
  // which could contain passwords or health data.
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      if (env.NODE_ENV !== 'test') logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });
    next();
  });

  app.use('/api', globalLimiter, apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
