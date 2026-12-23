import { Global, Module } from '@nestjs/common';

import { readEnv } from './env.js';

/** `@Inject(ENV) env: Env` — the checked settings. Nothing else reads `process.env`. */
export const ENV = Symbol('ENV');

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => readEnv() }],
  exports: [ENV],
})
export class ConfigModule {}
