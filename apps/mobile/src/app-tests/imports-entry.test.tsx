import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { hrefFor } from '@/features/notifications/targets';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R2 entry points: only while `imports` is on; the notification opens the report. */
const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };

describe('imports entry points (R2)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('“Your import is ready” opens the import', () => {
    expect(hrefFor({ type: 'import', id: 'imp_1' })).toBe('/seller/imports/imp_1');
    expect(hrefFor({ type: 'import' })).toBe('/seller/imports');
  });

  it('Store tab link, optional checklist item and the fast path link, flag on', async () => {
    useFlagOverrides.getState().setOverride('imports', true);
    await signInAs(AMAKA);
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push('/store' as never));
    expect(await screen.findByTestId('dashboard-imports', {}, T)).toHaveTextContent(
      /Move from another platform/,
    );
    // An optional item from the server (never counted); the first three to-dos show first.
    const items = await api.getOnboarding();
    expect(items.checklist?.items.find((i) => i.id === 'import_products')).toMatchObject({
      done: false,
      optional: true,
    });
    await act(async () => appRouter.push('/seller/launch' as never));
    expect(await screen.findByTestId('launch-import', {}, T)).toHaveTextContent(
      /Moving from another platform/i,
    );
  });
});
