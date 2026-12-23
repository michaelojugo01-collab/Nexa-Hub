import * as Sentry from '@sentry/nestjs';

/**
 * Sentry collects all of this unless told not to. `satisfies` stops the build when an update adds a
 * new kind, so that somebody decides.
 */
const NOTHING_PERSONAL = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies Sentry.ExhaustiveDataCollection;

/** Off without SENTRY_DSN. What is sent: the error, where it happened and the request ID. */
export function startSentry(dsn: string | undefined, environment: string) {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment,
    dataCollection: NOTHING_PERSONAL,
    // No request, person or trail of earlier calls: they can hold personal data.
    beforeSend: ({ request: _r, user: _u, breadcrumbs: _b, ...event }) => event,
  });
}

export function reportError(error: unknown, tags: Record<string, string>) {
  if (Sentry.isInitialized()) Sentry.captureException(error, { tags });
}
