import { Module } from '@nestjs/common';

import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { logging } from './observability/logging.module.js';
import { ExampleProcessor, exampleQueue } from './queue/example.queue.js';
import { queues } from './queue/queue.module.js';
import { RedisModule } from './redis/redis.module.js';

/** The program that does the slow, timed and repeated work. It answers no requests. */
@Module({
  imports: [ConfigModule, logging, DatabaseModule, RedisModule, queues, exampleQueue],
  providers: [ExampleProcessor],
})
export class WorkerModule {}
