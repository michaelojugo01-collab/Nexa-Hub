import { LoggerModule } from 'nestjs-pino';
import type { Options } from 'pino-http';

import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

import { requestId } from './request-id.js';

/**
 * One JSON line for each request and event. Never bodies, headers or what follows the "?" in an
 * address: those can hold phone numbers, codes and tokens.
 */
export const logOptions = (env: Env): Options => ({
  level: env.LOG_LEVEL,
  base: { env: env.APP_ENV },
  genReqId: requestId,
  serializers: {
    req: (req: { id: unknown; method: string; url: string }) => ({
      id: req.id,
      method: req.method,
      path: req.url.split('?')[0],
    }),
    res: (res: { statusCode: number }) => ({ status: res.statusCode }),
  },
  autoLogging: { ignore: (req) => /^\/(health|ready)/.test(req.url ?? '') },
});

/** For everything outside a request. Requests get theirs first of all, in `configureApp`. */
export const logging = LoggerModule.forRootAsync({
  inject: [ENV],
  useFactory: (env: Env) => ({ pinoHttp: logOptions(env), useExisting: true as const }),
});
