import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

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

describe('Manage: cancel, resume, update card (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { memberships: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('cancel keeps access to the end of the period; Keep my membership undoes it', async () => {
    await signInAs(CHIDI);
    await openApp('/memberships/sub_fx_chidi_ss');
    expect(await screen.findByTestId('manage-status', {}, T)).toHaveTextContent('Active');
    expect(screen.getByTestId('manage-method')).toHaveTextContent(/transfer/i);

    await fireEvent.press(screen.getByTestId('manage-cancel'));
    await screen.findByTestId('manage-cancel-sheet', {}, T);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('manage-cancel-confirm'));
    await waitFor(
      () => expect(screen.getByTestId('manage-status')).toHaveTextContent('Cancelled'),
      T,
    );
    expect(screen.getByTestId('manage-access-until')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('manage-action-resume'));
    await waitFor(() => expect(screen.getByTestId('manage-status')).toHaveTextContent('Active'), T);
  });

  it('a card that failed is replaced on the provider’s page and the renewal is charged', async () => {
    await signInAs(CHIDI);
    await openApp('/memberships/sub_fx_chidi_ad');
    await screen.findByTestId('manage-notice', {}, T);
    await fireEvent.press(screen.getByTestId('manage-update-card'));
    const save = await screen.findByTestId('mock-card-save', {}, T);
    await elapse(600);
    await fireEvent.press(save);
    await waitFor(() => expect(screen.getByTestId('manage-status')).toHaveTextContent('Active'), T);
    expect(screen.getByTestId('manage-method')).toHaveTextContent(/1881/);
  });
});
