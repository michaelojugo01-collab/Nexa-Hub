import type { NextFunction, Request, Response } from 'express';

import { ApiProblem, notFound } from '../http/api-problem.js';

import { rememberContract, type Contract } from './contract.js';

/** Not for people or apps, so not in the contract. */
const OWN_PATHS = /^\/(health|ready|docs)(\/|$)/;

/** Only what the contract describes gets further, and only in the shape it describes. */
export const checkRequest =
  (contract: Contract) => (req: Request, _res: Response, next: NextFunction) => {
    if (OWN_PATHS.test(req.path)) return next();
    const match = contract.find(req.method, req.path);
    if (!match) return next(notFound());
    rememberContract(req, match.op);
    const problems = contract.checkRequest(match.op, {
      params: match.params,
      query: req.query,
      headers: req.headers,
      body: req.body as unknown,
    });
    if (!problems.length) return next();
    req.log.info({ operation: match.op.id, problems }, 'request refused by the contract');
    next(
      new ApiProblem(400, 'VALIDATION_ERROR', 'Some of that isn’t right. Check it and try again.'),
    );
  };
