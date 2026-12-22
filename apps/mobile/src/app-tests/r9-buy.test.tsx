import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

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

async function start() {
  await resetAppState();
  await mockServer!.reset();
  queryClient.clear();
  useFlagOverrides.setState({ overrides: {} });
  useFlagOverrides.getState().setOverride('services', true);
}

async function finish() {
  await act(async () => {});
  useFlagOverrides.setState({ overrides: {} });
}

describe('ordering a service (R9)', () => {
  beforeEach(start);
  afterEach(finish);

  it('compare, choose, pay, then send the brief', async () => {
    await signInAs(CHIDI);
    const product = await api.getPublicProduct('adaezeprints', 'custom-logo-design');
    await openApp(`/product/${product.storeInfo.slug}/${product.slug}`);
    expect(await screen.findByTestId('service-view', {}, T)).toBeTruthy();
    expect(screen.getByTestId('service-view-bar-price')).toHaveTextContent('₦15,000');
    expect(await screen.findByTestId('service-view-protection', {}, T)).toHaveTextContent(
      /Your money is held until you approve the work/,
    );
    expect(screen.getByTestId('service-view-questions')).toHaveTextContent(/Business or page name/);

    await fireEvent.press(screen.getByTestId('service-view-compare'));
    await elapse(700);
    expect(screen.getByTestId('service-view-compare-sheet')).toHaveTextContent(/₦60,000/);
    const pkg = product.service!.packages[1]!;
    await fireEvent.press(screen.getByTestId(`service-view-compare-sheet-choose-${pkg.id}`));
    await elapse(700);
    expect(screen.getByTestId('service-view-bar-price')).toHaveTextContent('₦30,000');

    await fireEvent.press(screen.getByTestId('service-view-order'));
    await elapse(700);
    // "How buying things works" comes before a first purchase.
    if (screen.queryByTestId('service-buy-trust-continue')) {
      await fireEvent.press(screen.getByTestId('service-buy-trust-continue'));
      await elapse(700);
    }
    expect(await screen.findByTestId('service-buy-protection', {}, T)).toHaveTextContent(
      /held until you approve/,
    );
    await fireEvent.press(await screen.findByTestId('service-buy-pay', {}, T));
    const success = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(success);
    await elapse(1_000);
    expect(await screen.findByTestId('service-success', {}, T)).toBeTruthy();
    expect(screen.getByTestId('service-success-line')).toHaveTextContent(
      /send your brief/,
    );

    await fireEvent.press(screen.getByTestId('service-success-brief'));
    await elapse(300);
    expect(await screen.findByTestId('brief-send', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('brief-q-0-text-field'), 'Chidi’s Chops');

    // Finish later keeps the answers on the server; nothing has started.
    await fireEvent.press(screen.getByTestId('brief-save'));
    await elapse(500);
    expect(await screen.findByTestId('service-order', {}, T)).toBeTruthy();
    expect(screen.getByTestId('service-order-stage')).toHaveTextContent(/Needs brief/);
    await fireEvent.press(screen.getByTestId('service-order-brief'));
    await elapse(300);
    await waitFor(
      () => expect(screen.getByTestId('brief-q-0-text-field').props.value).toBe('Chidi’s Chops'),
      T,
    );

    // The server names the answer it still needs.
    await fireEvent.press(screen.getByTestId('brief-send'));
    await elapse(700);
    await fireEvent.press(await screen.findByTestId('brief-confirm-yes', {}, T));
    await elapse(500);
    expect(await screen.findByTestId('brief-notice', {}, T)).toBeTruthy();
    expect(screen.getByTestId('brief-q-1')).toHaveTextContent(/The seller needs this answer/);

    await fireEvent.changeText(
      screen.getByTestId('brief-q-1-text-field'),
      'We sell small chops. Fun and bold.',
    );
    await fireEvent.press(screen.getByTestId('brief-q-2-choice-1'));
    await fireEvent.press(screen.getByTestId('brief-send'));
    await elapse(700);
    await fireEvent.press(await screen.findByTestId('brief-confirm-yes', {}, T));
    await elapse(700);
    expect(await screen.findByTestId('service-order-due', {}, T)).toHaveTextContent(/Due/);
    expect(screen.getByTestId('service-order-stage')).toHaveTextContent(/In progress/);
    expect(screen.getByTestId('service-order-money-amount')).toHaveTextContent('₦30,000');
    // Not delivered: nothing to approve yet.
    expect(screen.queryByTestId('service-order-approve')).toBeNull();
  });

  it('the seller sees their own service without an Order button', async () => {
    await signInAs('+2348031234567');
    const product = await api.getPublicProduct('adaezeprints', 'custom-logo-design');
    await openApp(`/product/${product.storeInfo.slug}/${product.slug}`);
    expect(await screen.findByTestId('service-own', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('service-view-order')).toBeNull();
  });
});
