import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { map } from 'rxjs';

import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

import { Contract, contractOf } from './contract.js';

/** An answer the contract doesn't allow is our bug: it fails before production, and is logged there. */
@Injectable()
export class CheckAnswer implements NestInterceptor {
  constructor(
    @Inject(Contract) private readonly contract: Contract,
    @Inject(ENV) private readonly env: Env,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    return next.handle().pipe(
      map((body: unknown) => {
        const op = contractOf(req);
        if (!op) return body;
        const status = http.getResponse<Response>().statusCode;
        const problems = this.contract.checkAnswer(op, status, body);
        if (problems.length) {
          const message = `${op.id} answers outside the contract: ${problems.join('; ')}`;
          if (this.env.APP_ENV !== 'production') throw new Error(message);
          req.log.error({ operation: op.id, problems }, 'answer outside the contract');
        }
        return body;
      }),
    );
  }
}
