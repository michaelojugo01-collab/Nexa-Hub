import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockProducts, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const TEMI = '+2348081110000';
const T = { timeout: 10_000 };
const type = (id: string, text: string) => fireEvent.changeText(screen.getByTestId(id), text);

async function next(step: string) {
  await fireEvent.press(screen.getByTestId('service-next'));
  await screen.findByTestId(step, {}, T);
}

describe('listing a campus service (R7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { studentMarketplace: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('uses the one service editor, needs the original-work tick, and explains an academic block', async () => {
    await signInAs(TEMI);
    const draft = await api.createProduct({ typeCode: 'E9', title: 'Final year project writing' });
    await api.updateProduct(draft.id, { categorySlug: 'campus-cv-writing' });
    // The gallery upload is every service's (r9-listing.test.tsx covers it).
    const record = (await mockProducts!.record(draft.id))!;
    const temi = (await mockProducts!.record('prd_c04'))!;
    record.assets.push({ ...temi.assets[0]! });
    record.service!.galleryAssetIds = [temi.assets[0]!.id];
    record.coverUrl = temi.coverUrl;
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push(`/seller/products/${draft.id}`));

    // Only campus categories: the general ones are for the other service types.
    await screen.findByTestId('service-category-campus-hair', {}, T);
    expect(screen.queryByTestId('service-category-design-services')).toBeNull();
    await next('service-gallery');
    await next('packages');
    await type('packages-name-field', 'Basic');
    await fireEvent.press(screen.getByTestId('service-next'));
    expect(await screen.findByTestId('service-notice', {}, T)).toBeTruthy();
    await type('packages-price-field', '3000');
    await type('packages-days-field', '2');
    await next('questions');
    await next('service-publish-step');

    // Publish: the server asks for the tick, then refuses the title.
    await fireEvent.press(screen.getByTestId('service-publish'));
    expect(await screen.findByTestId('service-notice', {}, T)).toHaveTextContent(/original-work/);
    await fireEvent.press(screen.getByTestId('original-work'));
    await fireEvent.press(screen.getByTestId('service-publish'));
    expect(await screen.findByTestId('service-review', {}, T)).toHaveTextContent(
      /We don’t allow writing assignments or projects for others/,
    );

    // A new title goes live, and says that nobody can pay for it yet.
    await type('service-title-field', 'CV writing for internships');
    for (const step of ['service-gallery', 'packages', 'questions', 'service-publish-step']) {
      await next(step);
    }
    await fireEvent.press(screen.getByTestId('service-publish'));
    expect(await screen.findByTestId('product-published-note', {}, T)).toHaveTextContent(
      /Booking opens soon/,
    );
    const live = await api.getOwnProduct(draft.id);
    expect(live.state).toBe('live');
    expect(live.service).toMatchObject({
      campus: true,
      booking: { open: false },
      packages: [{ name: 'Basic', price: { amountKobo: 300_000 }, deliveryDays: 2 }],
    });
  });
});
