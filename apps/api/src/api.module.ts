import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

import { ConfigModule } from './config/config.module.js';
import type { Env } from './config/env.js';
import { CheckAnswer } from './contract/check-answer.interceptor.js';
import { ContractModule } from './contract/contract.module.js';
import { DatabaseModule } from './database/database.module.js';
import { DocsController } from './health/docs.controller.js';
import { HealthController } from './health/health.controller.js';
import { ErrorsFilter } from './http/errors.filter.js';
import { SignInGuard } from './http/sign-in.guard.js';
import { domainModules } from './modules/index.js';
import { logging } from './observability/logging.module.js';
import { ExampleJobs, exampleQueue } from './queue/example.queue.js';
import { queues } from './queue/queue.module.js';
import { RedisModule } from './redis/redis.module.js';

/** The program that answers requests. */
@Module({})
export class ApiModule {
  static for(environment: Env['APP_ENV']): DynamicModule {
    return {
      module: ApiModule,
      imports: [
        ConfigModule,
        logging,
        ContractModule,
        DatabaseModule,
        RedisModule,
        queues,
        exampleQueue,
        ...domainModules,
      ],
      controllers: [HealthController, ...(environment === 'production' ? [] : [DocsController])],
      providers: [
        ExampleJobs,
        { provide: APP_FILTER, useClass: ErrorsFilter },
        { provide: APP_GUARD, useClass: SignInGuard },
        { provide: APP_INTERCEPTOR, useClass: CheckAnswer },
      ],
    };
  }
}
