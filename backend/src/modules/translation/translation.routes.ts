import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/auth';
import { validateRequest } from '../../middleware/validate';
import { env } from '../../config/env';
import { buildTranslateRequestSchema, translateRequestSchema } from './translation.schema';
import { createTranslateHandler } from './translation.controller';
import type { TranslationService } from './translation.service';

export interface TranslationRouterOptions {
  service?: TranslationService;
  maxRequestsPerMinute?: number;
  skipRateLimit?: boolean;
  maxLength?: number;
}

export function createTranslationRateLimiter(options: { max?: number; skip?: boolean } = {}) {
  return rateLimit({
    windowMs: 60 * 1000,
    max: options.max ?? 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => (options.skip !== undefined ? options.skip : env.NODE_ENV === 'test'),
    keyGenerator: (req: any) => `user:${String(req.user?.id || 'anonymous')}`,
    statusCode: 429,
    message: {
      success: false,
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many translation requests. Please wait a moment before trying again.',
      },
    },
  });
}

export function createTranslationRouter(options: TranslationRouterOptions = {}): Router {
  const router = Router();
  const limiter = createTranslationRateLimiter({
    max: options.maxRequestsPerMinute,
    skip: options.skipRateLimit,
  });
  const schema = options.maxLength
    ? buildTranslateRequestSchema(options.maxLength)
    : translateRequestSchema;

  router.post(
    '/translate',
    authenticate,
    limiter,
    express.json({ limit: '32kb' }),
    validateRequest(schema),
    createTranslateHandler(options.service)
  );

  return router;
}

export default createTranslationRouter();
