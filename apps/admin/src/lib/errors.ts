import { isApiError } from '@nexa/api-contract';

/** The server's message (safe to show), never a raw exception. */
export function errorMessage(error: unknown) {
  if (isApiError(error)) return error.message;
  return 'Something went wrong. Please try again.';
}

export function errorCode(error: unknown) {
  return isApiError(error) ? error.code : null;
}

export function isOffline(error: unknown) {
  return isApiError(error) && error.isNetworkError;
}
