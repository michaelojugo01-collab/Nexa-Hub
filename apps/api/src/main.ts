import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';

import { ApiModule } from './api.module.js';
import { readEnv } from './config/env.js';
import { APP_OPTIONS, configureApp } from './http/configure-app.js';
import { startSentry } from './observability/sentry.js';

const env = readEnv();
startSentry(env.SENTRY_DSN, env.APP_ENV);
const app = await NestFactory.create<NestExpressApplication>(
  ApiModule.for(env.APP_ENV),
  APP_OPTIONS,
);
app.useLogger(app.get(Logger));
await configureApp(app).listen(env.PORT);
