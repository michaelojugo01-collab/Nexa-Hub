import { ApiError } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useAnalyticsRange } from '@/features/analytics/range-store';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/*
 * R6 tracking links: list (clicks estimated, orders and revenue exact, as the server sends
 * them), empty, error, create (store or product), detail with QR and archive. Behind
 * `vendorAnalytics`.
 */

const KEMI = '+2348098880000'; // busy physical seller with tracking links
const AMAKA = '+2348077770000'; // seller with no links

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

/** A partial match for a formatted figure. */
const text = (value: string) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const find = (id: string) => screen.findByTestId(id, {}, { timeout: 10_000 });

describe('tracking links (R6)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useAnalyticsRange.setState({ key: '30d', from: null, to: null, compare: true });
    useHideAmounts.setState({ hidden: false, loaded: true });
    useFlagOverrides.setState({ overrides: { vendorAnalytics: true } });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });

  afterAll(async () => {
    useFlagOverrides.setState({ overrides: {} });
    await queryClient.cancelQueries();
    queryClient.clear();
  });

  it('lists the server’s links with estimated clicks and exact orders and revenue', async () => {
    await signInAs(KEMI);
    await openApp('/seller/links');
    const page = await api.listTrackingLinks({ range: '30d' });
    expect(page.data.length).toBeGreaterThan(0);
    const first = page.data[0]!;
    const row = await find(`tracking-link-${first.id}`);
    expect(row).toHaveTextContent(new RegExp(first.name));
    expect(row).toHaveTextContent(new RegExp(first.stats.orders.toLocaleString('en-NG')));
    expect(row).toHaveTextContent(text(formatKobo(first.stats.revenue.amountKobo)));
    expect(row).toHaveTextContent(/Estimated/i);
  });

  it('hides revenue with Hide amounts', async () => {
    useHideAmounts.setState({ hidden: true, loaded: true });
    await signInAs(KEMI);
    await openApp('/seller/links');
    const page = await api.listTrackingLinks({ range: '30d' });
    const first = page.data[0]!;
    const row = await find(`tracking-link-${first.id}`);
    expect(row).not.toHaveTextContent(text(formatKobo(first.stats.revenue.amountKobo)));
  });

  it('empty: a seller with no links is invited to make one', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/links');
    expect(await find('tracking-links-empty')).toBeOnTheScreen();
  });

  it('error: shows the server’s message with retry', async () => {
    await signInAs(KEMI);
    jest
      .spyOn(api, 'listTrackingLinks')
      .mockRejectedValue(
        new ApiError(500, { code: 'INTERNAL_ERROR', message: 'Links couldn’t load.' }),
      );
    await openApp('/seller/links');
    expect(await find('tracking-links-error')).toHaveTextContent(/Links couldn’t load/);
  });

  it('creates a store link and opens its detail with the QR and copy', async () => {
    await signInAs(KEMI);
    await openApp('/seller/links');
    await fireEvent.press(await find('tracking-links-new'));
    await act(async () => jest.advanceTimersByTimeAsync(600));
    await fireEvent.changeText(await find('tracking-link-name'), 'Market flyer');
    await fireEvent.press(screen.getByTestId('tracking-link-submit'));
    expect(await find('tracking-link-qr')).toBeOnTheScreen();
    expect(screen.getByTestId('tracking-link-copy')).toHaveTextContent(/nxl=/);
    const created = (await api.listTrackingLinks({ range: '30d' })).data.find(
      (l) => l.name === 'Market flyer',
    );
    expect(created).toBeDefined();
    // A new link has no orders yet: the server says so, the app shows it.
    expect(screen.getByTestId('tracking-link-orders')).toHaveTextContent(/0/);
  });

  it('a short name is refused before sending', async () => {
    await signInAs(KEMI);
    const create = jest.spyOn(api, 'createTrackingLink');
    await openApp('/seller/links?create=1');
    await act(async () => jest.advanceTimersByTimeAsync(600));
    await fireEvent.changeText(await find('tracking-link-name'), 'x');
    await fireEvent.press(screen.getByTestId('tracking-link-submit'));
    expect(create).not.toHaveBeenCalled();
  });

  it('detail shows the server’s numbers and archiving moves it to Archived', async () => {
    await signInAs(KEMI);
    const detail = await api.getTrackingLink('tl_k_flyer', { range: '30d' });
    await openApp('/seller/links/tl_k_flyer');
    expect(await find('tracking-link-orders')).toHaveTextContent(
      new RegExp(detail.link.stats.orders.toLocaleString('en-NG')),
    );
    expect(screen.getByTestId('tracking-link-revenue')).toHaveTextContent(
      text(formatKobo(detail.link.stats.revenue.amountKobo)),
    );
    expect(screen.getByTestId('tracking-link-clicks')).toHaveTextContent(/Estimated/i);
    await fireEvent.press(screen.getByTestId('tracking-link-archive'));
    await act(async () => jest.advanceTimersByTimeAsync(600));
    await fireEvent.press(await find('tracking-link-archive-confirm'));
    await waitFor(async () => {
      const archived = await api.listTrackingLinks({ range: '30d', archived: true });
      expect(archived.data.some((l) => l.id === 'tl_k_flyer')).toBe(true);
    });
  });
});
