import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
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

describe('report a physical listing (R4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('physicalProducts', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('a buyer reports a counterfeit listing: reason, detail, sent', async () => {
    await signInAs(CHIDI);
    await openApp('/product/adaezeprints/ankara-tote-bag');
    expect(await screen.findByTestId('physical-view', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('physical-view-report'));
    await elapse(600);
    expect(screen.getByTestId('physical-view-report-sheet-send')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('physical-view-report-sheet-reason-counterfeit'));
    await fireEvent.changeText(
      screen.getByTestId('physical-view-report-sheet-detail-field'),
      'The logo is fake.',
    );
    const spy = jest.spyOn(api, 'createReport');
    await fireEvent.press(screen.getByTestId('physical-view-report-sheet-send'));
    await elapse(100);
    expect(await screen.findByTestId('physical-view-report-sheet-done', {}, T)).toBeTruthy();
    expect(spy).toHaveBeenCalledWith({
      productId: 'prd_p01',
      reason: 'counterfeit',
      detail: 'The logo is fake.',
    });
    spy.mockRestore();
  });

  it('a guest is asked to sign in before reporting', async () => {
    await openApp('/product/adaezeprints/ankara-tote-bag');
    expect(await screen.findByTestId('physical-view', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('physical-view-report'));
    expect(await screen.findByTestId('sign-up-prompt', {}, T)).toHaveTextContent(
      /Sign in to report/,
    );
  });
});
