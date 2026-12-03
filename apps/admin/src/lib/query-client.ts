import { isApiError } from '@nexa/api-contract';
import { QueryClient } from '@tanstack/react-query';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Never retry what the server refused (403, 404, 401): only network and 5xx.
        retry: (count, error) => count < 2 && isApiError(error) && error.isRetryable,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}
