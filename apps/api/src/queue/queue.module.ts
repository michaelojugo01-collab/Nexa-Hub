import { BullModule } from '@nestjs/bullmq';

import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

/** Every job may run twice without harm, tries again more and more slowly, and stays visible if it fails. */
export const queues = BullModule.forRootAsync({
  inject: [ENV],
  useFactory: (env: Env) => ({
    connection: { url: env.REDIS_URL },
    prefix: `nexa-${env.APP_ENV}`,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential' as const, delay: 2000 },
      removeOnComplete: { age: 86_400, count: 1000 },
      removeOnFail: false,
    },
  }),
});
