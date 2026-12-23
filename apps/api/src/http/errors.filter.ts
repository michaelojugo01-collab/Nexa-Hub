import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';

import { contractOf, wasReached } from '../contract/contract.js';
import { reportError } from '../observability/sentry.js';

import { ApiProblem, internalError, notBuilt, notFound } from './api-problem.js';

/** Every failure leaves as `{ code, message }`. The real reason goes to the log only. */
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>();
    const res = host.switchToHttp().getResponse<Response>();
    const problem = toProblem(error, req);
    if (problem.code === 'INTERNAL_ERROR') {
      req.log.error({ err: error }, 'request failed');
      reportError(error, { requestId: String(req.id) });
    }
    if (!res.headersSent) res.status(problem.status).json(problem.body);
  }
}

function toProblem(error: unknown, req: Request): ApiProblem {
  if (error instanceof ApiProblem) return error;
  const status = error instanceof HttpException ? error.getStatus() : statusOf(error);
  // No handler: in the contract it is work to do; anywhere else it doesn't exist.
  if (status === 404) return contractOf(req) && !wasReached(req) ? notBuilt() : notFound();
  if (status === 413) return new ApiProblem(413, 'TOO_LARGE', 'That is too big to send.');
  if (status === 400)
    return new ApiProblem(400, 'VALIDATION_ERROR', 'We couldn’t read that request.');
  return internalError();
}

/** The body reader throws plain errors with a `status`. */
function statusOf(error: unknown) {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : 500;
}
