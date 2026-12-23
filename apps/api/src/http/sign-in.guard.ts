import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { contractOf, markReached } from '../contract/contract.js';

import { notBuilt } from './api-problem.js';

/**
 * STUB. Closed on purpose: sign-in isn't built, so nothing that needs it can run.
 *
 * TODO (step 2, needs tests, a second AI review and the owner's sign-off):
 * - `bearerAuth`: check the 15-minute access token, the session and the account's state.
 * - `adminBearer`: the panel's own session, two steps, role and permission. Never a user token.
 * - Only when APP_ENV is `local`: the apps name a sample person in `X-Nexa-Dev-User` (`usr_adaeze`)
 *   while sign-in is still the mock's. Its row is `id('usr_adaeze')` in seed/db.ts. Anywhere else,
 *   ignore the header, and test that.
 * - 401 UNAUTHENTICATED in the contract's words; put the person on the request.
 */
@Injectable()
export class SignInGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    markReached(req);
    const op = contractOf(req);
    if (op?.security.length) throw notBuilt();
    return true;
  }
}
