import type { NestExpressApplication } from '@nestjs/platform-express';
import { pinoHttp } from 'pino-http';

import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { checkRequest } from '../contract/check-request.js';
import { Contract } from '../contract/contract.js';
import { logOptions } from '../observability/logging.module.js';

import { idempotencyStub } from './idempotency.stub.js';
import { rateLimitStub } from './rate-limit.stub.js';

/** Create the app with these: the body is read by us, and kept as it came for webhook signatures. */
export const APP_OPTIONS = { bufferLogs: true, bodyParser: false, rawBody: true } as const;

/**
 * What every request passes, in this order: request ID and log → size and JSON → rate limit →
 * contract → repeat protection → sign-in (a guard) → the module → contract again.
 */
export function configureApp(app: NestExpressApplication) {
  const env = app.get<Env>(ENV);
  app.disable('x-powered-by');
  app.use(pinoHttp(logOptions(env)));
  app.enableCors({ origin: env.CORS_ORIGINS, exposedHeaders: ['X-Request-Id', 'Retry-After'] });
  app.useBodyParser('json', { limit: '1mb' });
  app.use(rateLimitStub, checkRequest(app.get(Contract)), idempotencyStub);
  app.enableShutdownHooks();
  return app;
}
