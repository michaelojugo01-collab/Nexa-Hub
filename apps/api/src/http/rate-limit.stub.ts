import type { NextFunction, Request, Response } from 'express';

/**
 * STUB: lets everything through.
 *
 * TODO (step 2, before anyone outside the team can reach the server):
 * - count in Redis by person, device and address, with the limits in docs/backend/architecture.md;
 * - answer 429 RATE_LIMITED with `Retry-After`;
 * - if Redis is down: public reading goes on; codes, payments and identity checks stop.
 */
export function rateLimitStub(_req: Request, _res: Response, next: NextFunction) {
  next();
}
