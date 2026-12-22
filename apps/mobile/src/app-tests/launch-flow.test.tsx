import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useLaunch } from '@/features/launch/launch-store';
import { applyMe } from '@/features/profile/use-me';
import { api, mockServer } from '@/lib/api/client';
import { useFunnelLog } from '@/lib/events/funnel-log';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

/** A new person who said "I want to sell", signed in, on the fast path's first screen. */
async function newSellerOnLaunch() {
  await signInAs('+2348091117777');
  applyMe(await api.updateMe({ displayName: 'Bisi Ade', username: 'bisi_ade' }));
  await api.updateOnboarding({ intent: 'sell' });
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  await act(async () => appRouter.push('/seller/launch'));
  expect(await screen.findByTestId('launch-start', {}, { timeout: 10_000 })).toBeOnTheScreen();
  return rendered;
}

async function acceptSellerAgreement() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600); // the sheet opens
  });
  await fireEvent.press(await screen.findByTestId('become-seller-tick-seller_agreement'));
  await fireEvent.press(screen.getByTestId('become-seller-tick-prohibited_items'));
  await fireEvent.press(screen.getByTestId('become-seller-confirm'));
}

describe('seller fast path: Launch your store in 5 minutes', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useLaunch.getState().clear();
    useFunnelLog.getState().clear();
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('what you sell → agreement → one-screen store (prefilled) → first product preset → finish later', async () => {
    const router = await newSellerOnLaunch();

    // Tiles come from the product types; picking one asks for the seller agreement (F13).
    await fireEvent.press(await screen.findByTestId('launch-type-A10'));
    await acceptSellerAgreement();

    // Step 1 of 3: the store, prefilled from the name and the type's category.
    expect(await screen.findByTestId('store-setup', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.getByTestId('launch-header-label')).toHaveTextContent('Step 1 of 3 · Your store');
    expect(screen.getByTestId('setup-name-field').props.value).toBe('Bisi Ade');
    expect(screen.getByTestId('setup-slug-field').props.value).toBe('bisi-ade');
    expect(await screen.findByText('✓ Available', {}, { timeout: 10_000 })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('setup-publish'));

    // Step 2 of 3: the editor, type picker skipped, category preset.
    expect(await screen.findByTestId('product-editor', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.getByTestId('editor-launch-label')).toHaveTextContent(
      'Step 2 of 3 · Your first product · Details',
    );
    expect(screen.getByTestId('editor-type')).toHaveTextContent(/Study guides/i);
    const store = await api.getMyStore();
    expect(store.category?.slug).toBe('education');
    const [draft] = (await api.listMyProducts({ state: 'draft' })).data;
    expect(draft).toMatchObject({ typeCode: 'A10', categorySlug: 'education' });
    expect(await api.getOnboarding()).toMatchObject({
      answers: { firstProductType: 'A10', category: 'education' },
    });

    // Phase 5: the fast path's screens are measured, in order.
    expect(
      useFunnelLog
        .getState()
        .entries.filter((e) => e.event === 'onboarding_step_viewed')
        .map((e) => e.props.step)
        .filter((step) => String(step).startsWith('launch')),
    ).toEqual(['launch_pick', 'launch_1', 'launch_2']);

    // Finish later: saved, back on Home.
    await fireEvent.press(screen.getByTestId('editor-launch-later'));
    await waitFor(() => expect(router.getPathname()).toBe('/'));
  });

  it('presets the first product from an idea (server ideas, by category)', async () => {
    await newSellerOnLaunch();
    await fireEvent.press(await screen.findByTestId('launch-ideas'));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(600);
    });
    await fireEvent.press(await screen.findByTestId('ideas-sheet-cat-food'));
    await fireEvent.press(await screen.findByTestId('ideas-sheet-idea_recipe_ebook'));
    await acceptSellerAgreement();
    expect(await screen.findByTestId('store-setup', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(useLaunch.getState()).toMatchObject({ typeCode: 'A1', categorySlug: 'food' });
  });

  it('ends on step 3 with the server’s share tips and Done to Home', async () => {
    await signInAs('+2348031234567'); // Adaeze, a seller with live products
    const [live] = (await api.listMyProducts()).data;
    const router = await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    await act(async () =>
      appRouter.push({
        pathname: '/seller/products/[id]/published',
        params: { id: live!.id, launch: '1' },
      }),
    );
    expect(
      await screen.findByTestId('published-launch-label', {}, { timeout: 10_000 }),
    ).toHaveTextContent('Step 3 of 3 · Share');
    expect(await screen.findByTestId('published-share-tips')).toHaveTextContent(/WhatsApp status/);
    expect(screen.getByTestId('product-published-share')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('product-published-done'));
    await waitFor(() => expect(router.getPathname()).toBe('/'));
  });
});
