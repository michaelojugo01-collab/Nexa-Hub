import type { components } from '../generated/contract.js';

export type ErrorBody = components['schemas']['Error'];

/** The only error a module throws on purpose. The message is shown to people as it is. */
export class ApiProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: ErrorBody['details'],
  ) {
    super(message);
    this.name = 'ApiProblem';
  }

  get body(): ErrorBody {
    return {
      code: this.code,
      message: this.message,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export const notFound = () => new ApiProblem(404, 'NOT_FOUND', 'We couldn’t find that.');
export const notBuilt = () =>
  new ApiProblem(501, 'NOT_BUILT', 'This part of the server isn’t built yet.');
export const internalError = () =>
  new ApiProblem(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.');
