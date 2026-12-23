import type { NextFunction, Request, Response } from 'express';

import { contractOf } from '../contract/contract.js';

import { notBuilt } from './api-problem.js';

/**
 * STUB. Closed on purpose: an action that moves money or stock can't run without this.
 * (That the key is there and 16 to 64 long, the contract check has already seen.)
 *
 * TODO (before the first such action, money review rules apply; docs/backend/ledger-design.md, 6):
 * - save (person, operation, key, a hash of the body) in `idempotency_keys`, first one wins;
 * - same key, same body: the first answer again; another body: 409 IDEMPOTENCY_CONFLICT;
 * - still running: the second waits; refused: the key may be used again;
 * - in the same database transaction as the action.
 */
export function idempotencyStub(req: Request, _res: Response, next: NextFunction) {
  next(contractOf(req)?.keyed ? notBuilt() : undefined);
}
