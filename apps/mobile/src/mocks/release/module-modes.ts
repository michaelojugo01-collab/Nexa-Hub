import type { FetchLike } from '@nexa/api-contract';

/** `lib/api/module-modes` in a release build: there is nothing to switch, only the real API. */
export const withRealModules = (send: FetchLike) => send;
