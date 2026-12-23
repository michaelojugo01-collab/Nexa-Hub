import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';

import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { Contract } from '../contract/contract.js';
import { PrismaService } from '../database/prisma.service.js';
import { RedisService } from '../redis/redis.module.js';

const LIMIT_MS = 2000;

async function works(check: Promise<unknown>) {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise((_, no) => (timer = setTimeout(() => no(new Error('late')), LIMIT_MS)));
  try {
    await Promise.race([check, late]);
    return 'ok' as const;
  } catch {
    return 'down' as const;
  } finally {
    clearTimeout(timer);
  }
}

/** For the hosting service, not for apps: that is why it isn't in the contract. */
@Controller()
export class HealthController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(Contract) private readonly contract: Contract,
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  /** Is the program alive? If not: restart it. */
  @Get('health')
  health() {
    return { status: 'ok', environment: this.env.APP_ENV, contract: this.contract.version };
  }

  /** Can it work? If not: send it no requests. Says which part, never why (that is in the log). */
  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const [database, redis] = await Promise.all([
      works(this.db.$queryRaw`SELECT 1`),
      works(this.redis.client.ping()),
    ]);
    const ready = database === 'ok' && redis === 'ok';
    if (!ready) res.status(503);
    return { status: ready ? 'ready' : 'not ready', checks: { database, redis } };
  }
}
