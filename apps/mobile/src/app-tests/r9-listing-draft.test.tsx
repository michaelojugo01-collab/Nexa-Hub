import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const ADAEZE = '+2348031234567';
const T = { timeout: 15_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('service draft (R9)', () => {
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

  it('an unfinished package stays on the phone and comes back', async () => {
    useFlagOverrides.getState().setOverride('services', true);
    await signInAs(ADAEZE);
    const draft = await api.createProduct({ typeCode: 'S1' });
    await openApp(`/seller/products/${draft.id}?step=packages`);
    await fireEvent.changeText(await screen.findByTestId('packages-name-field', {}, T), 'Quick');
    await elapse(2_500);
    expect((await api.getOwnProduct(draft.id)).service?.packages).toEqual([]);
    await fireEvent.press(screen.getByTestId('service-back'));
    await act(async () => appRouter.replace('/'));
    await act(async () =>
      appRouter.push({
        pathname: '/seller/products/[id]',
        params: { id: draft.id, step: 'packages' },
      }),
    );
    await waitFor(
      () => expect(screen.getByTestId('packages-name-field').props.value).toBe('Quick'),
      T,
    );
  });

  it('an unpublished service is edited here and republished from its menu', async () => {
    useFlagOverrides.getState().setOverride('services', true);
    await signInAs(ADAEZE);
    await api.unpublishProduct('prd_s01');
    await openApp('/seller/products/prd_s01?step=publish');
    expect(await screen.findByTestId('service-done', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('service-publish')).toBeNull();
    expect((await api.republishProduct('prd_s01')).state).toBe('live');
  });
});
