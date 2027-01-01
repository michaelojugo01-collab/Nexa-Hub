import '@nexa/mocks/late-december';

import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R11 for sellers: reviews list, one editable reply, badges with the server's progress. */
const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('seller reviews and badges (R11)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('reviews', true);
    useFlagOverrides.getState().setOverride('sellerBadges', true);
    await signInAs(ADAEZE);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('not replied → open one → reply → edit the reply; the review itself is not editable', async () => {
    await openApp('/seller/reviews');
    expect(await screen.findByTestId('seller-reviews-summary-headline', {}, T)).toHaveTextContent(
      /out of 5/,
    );
    await fireEvent.press(screen.getByTestId('seller-reviews-filter-unreplied'));
    const open = await screen.findAllByTestId(/^seller-review-.*-open$/, {}, T);
    await fireEvent.press(open[0]!);
    expect(await screen.findByTestId('seller-review-reply-box', {}, T)).toBeTruthy();
    expect(screen.getByTestId('seller-review-cant-edit')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('seller-review-reply-input'),
      'Thank you for the kind words.',
    );
    await fireEvent.press(screen.getByTestId('seller-review-reply-send'));
    expect(await screen.findByTestId('seller-review-edit-reply', {}, T)).toBeTruthy();
    expect(screen.getByTestId('seller-review-card-reply')).toHaveTextContent(
      /Thank you for the kind words/,
    );
  });

  it('badges: 100+ sold earned, Verified in progress with what is missing', async () => {
    await openApp('/seller/badges');
    expect(await screen.findByTestId('badge-verified', {}, T)).toBeTruthy();
    expect(screen.getByTestId('badge-verified-status')).toHaveTextContent(/In progress/);
    expect(screen.getByTestId('badge-verified-criterion-tenure')).toHaveProp(
      'accessibilityLabel',
      expect.stringMatching(/Not yet/),
    );
    expect(screen.getByTestId('badge-sold_100-status')).toHaveTextContent(/Earned/);
  });

  it('a store page shows the server’s badges and what each one means', async () => {
    await openApp('/store/kolacreates');
    await fireEvent.press(await screen.findByTestId('store-badges-verified', {}, T));
    expect(await screen.findByTestId('store-badges-sheet', {}, T)).toBeTruthy();
  });
});
