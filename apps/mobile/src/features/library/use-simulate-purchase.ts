import { ApiError, type ApiErrorBody, type LibraryItem } from '@nexa/api-contract';
import { router } from 'expo-router';

import { mockLibrary } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { config } from '@/lib/config';
import { useAuthStore } from '@/stores/auth-store';

import { simulateTransfer } from './content';
import { prefetchContentAccess } from './use-content-access';
import { prependLibraryItem } from './use-library';
import { startTiming } from './timing';

/** Only in development builds with mock mode on (until checkout, F6, exists). */
export const canSimulatePurchase = __DEV__ && config.useMocks && !!mockLibrary;

/**
 * Dev "Simulate purchase": grants the entitlement in the mock backend as checkout will, puts it
 * at the top of the library and opens it straight away. Times tap → first page/frame.
 */
export async function simulatePurchase(productId: string): Promise<LibraryItem> {
  if (!mockLibrary) throw new Error('Simulate purchase needs mock mode');
  startTiming('Simulate purchase');
  await simulateTransfer(500); // the request a real purchase confirmation would take
  const token = useAuthStore.getState().accessToken;
  const res = await mockLibrary.simulatePurchase(token ? `Bearer ${token}` : undefined, productId);
  if (res.status !== 200) throw new ApiError(res.status, res.body as ApiErrorBody);
  const item = res.body as LibraryItem;
  prependLibraryItem(item);
  void queryClient.invalidateQueries({ queryKey: queryKeys.library });
  if (item.contentKind !== 'link') void prefetchContentAccess(item.id);
  router.push(`/library/${item.id}`);
  return item;
}
