import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import type { Type } from '@nestjs/common';

import { ApiModule } from '../src/api.module.js';
import { ENV } from '../src/config/config.module.js';
import { readEnv, type Env } from '../src/config/env.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { APP_OPTIONS, configureApp } from '../src/http/configure-app.js';
import { EXAMPLE_QUEUE } from '../src/queue/example.queue.js';
import { RedisService } from '../src/redis/redis.module.js';

export const TEST_ENV = {
  APP_ENV: 'local',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://nobody@localhost:1/none',
  REDIS_URL: 'redis://localhost:1',
  S3_ENDPOINT: 'http://localhost:1',
  S3_BUCKET: 'test',
  S3_ACCESS_KEY_ID: 'test',
  S3_SECRET_ACCESS_KEY: 'test',
};

/** The real app on a free port, without Postgres and Redis (their answers are given here). */
export async function startApp({
  controllers = [],
  db = async () => 1,
  redis = async () => 'PONG',
  appEnv = 'local',
}: {
  controllers?: Type[];
  db?: () => Promise<unknown>;
  redis?: () => Promise<unknown>;
  appEnv?: Env['APP_ENV'];
} = {}) {
  const env: Env = { ...readEnv(TEST_ENV), APP_ENV: appEnv };
  // nestjs-pino and BullMQ read the settings while loading.
  const module = await Test.createTestingModule({
    imports: [ApiModule.for(appEnv)],
    controllers,
  })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(PrismaService)
    .useValue({ $queryRaw: db })
    .overrideProvider(RedisService)
    .useValue({ client: { ping: redis } })
    .overrideProvider(getQueueToken(EXAMPLE_QUEUE))
    .useValue({ add: async () => ({}) })
    .compile();
  const app = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  return {
    close: () => app.close(),
    call: async (path: string, init?: RequestInit) => {
      const res = await fetch(url + path, init);
      const text = await res.text();
      const isJson = res.headers.get('content-type')?.includes('json');
      return {
        status: res.status,
        headers: res.headers,
        text,
        body: (isJson ? JSON.parse(text) : null) as Record<string, unknown> | null,
      };
    },
  };
}
