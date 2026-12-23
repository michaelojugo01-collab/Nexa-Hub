import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { readEnv } from './config/env.js';
import { startSentry } from './observability/sentry.js';
import { WorkerModule } from './worker.module.js';

const env = readEnv();
startSentry(env.SENTRY_DSN, env.APP_ENV);
const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
app.useLogger(app.get(Logger));
app.enableShutdownHooks();
