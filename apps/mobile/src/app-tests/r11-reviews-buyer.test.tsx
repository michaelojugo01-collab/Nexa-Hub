import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockReviews, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R11 for buyers: the product page summary and list (server's numbers), report as a guest. */
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('reviews on the product page (R11)', () => {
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

  it('flag off: no reviews section', async () => {
    await openApp('/product/adaezeprints/adire-textile-mockups');
    expect(await screen.findByTestId('product-view', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('reviews-section')).toBeNull();
  });

  it('flag on: the server’s headline and bars, three reviews, See all with sort', async () => {
    useFlagOverrides.getState().setOverride('reviews', true);
    await mockReviews!.flushAggregates();
    await openApp('/product/adaezeprints/adire-textile-mockups');
    expect(await screen.findByTestId('reviews-section', {}, T)).toBeTruthy();
    expect(await screen.findByTestId('reviews-section-summary-headline', {}, T)).toHaveTextContent(
      /out of 5 · 13 reviews/,
    );
    expect(screen.getByTestId('reviews-section-summary-bar-5')).toBeTruthy();
    expect(await screen.findAllByTestId(/^review-.*-verified$/, {}, T)).toHaveLength(3);
    await fireEvent.press(screen.getByTestId('reviews-section-see-all'));
    expect(await screen.findByTestId('reviews-list', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reviews-sort-lowest'));
    await waitFor(
      () => expect(screen.getAllByLabelText('1 out of 5').length).toBeGreaterThan(0),
      T,
    );
  });

  it('a guest who taps Report is asked to create an account', async () => {
    useFlagOverrides.getState().setOverride('reviews', true);
    await openApp('/reviews/product/prd_007');
    expect(await screen.findByTestId('reviews-list', {}, T)).toBeTruthy();
    const report = await screen.findAllByTestId(/^review-.*-report$/, {}, T);
    await fireEvent.press(report[0]!);
    expect(await screen.findByTestId('sign-up-prompt', {}, T)).toBeTruthy();
  });
});

describe('My reviews (R11)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('reviews', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('a waiting order opens the sheet; the neutral prompt; posting shows thanks', async () => {
    await signInAs('+2348055550000');
    await openApp('/account/reviews');
    expect(await screen.findByTestId('my-reviews-waiting', {}, T)).toBeTruthy();
    // The refunded order's review is hidden, with the server's words.
    expect(screen.getByText('Hidden because the order was refunded.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('my-reviews-waiting-ord_fx_c_used'));
    expect(await screen.findByTestId('review-sheet-prompt', {}, T)).toHaveTextContent(
      'How was it?',
    );
    // Rating first: sending without one says so.
    await fireEvent.press(screen.getByTestId('review-sheet-send'));
    expect(screen.getByTestId('review-sheet-need-rating')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('review-sheet-stars-4'));
    await fireEvent.changeText(screen.getByTestId('review-sheet-text'), 'Clear colour ideas.');
    await fireEvent.press(screen.getByTestId('review-sheet-send'));
    expect(await screen.findByTestId('review-sheet-done-text', {}, T)).toHaveTextContent(
      'Thanks for your review',
    );
  });

  it('?write= for an order that isn’t complete shows the server’s reason', async () => {
    await signInAs('+2348055550000');
    await openApp('/account/reviews?write=ord_fx_c_inside');
    expect(await screen.findByTestId('review-sheet-not-allowed', {}, T)).toBeTruthy();
  });
});
