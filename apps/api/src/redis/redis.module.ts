import { Global, Inject, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { PinoLogger } from 'nestjs-pino';

import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

/** Limits and short-lived things. Losing it must never lose money or work. */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(@Inject(ENV) env: Env, @Inject(PinoLogger) logger: PinoLogger) {
    // Fail at once when it is away, so a request never hangs on it.
    this.client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
    this.client.on('error', (err: Error) => logger.warn({ err: err.message }, 'redis'));
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}

@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
