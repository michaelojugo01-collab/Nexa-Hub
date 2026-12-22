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

  it('needs a finished package and the original-work tick, and explains an academic block', async () => {
    await signInAs(TEMI);
    const draft = await api.createProduct({ typeCode: 'E9', title: 'Final year project writing' });
    // The cover is the same field as every other product (create-product-flow covers it).
    (await mockProducts!.record(draft.id))!.coverUrl = 'https://example.com/cover.jpg';
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push(`/seller/products/${draft.id}`));

    // Details: only campus service categories, and no single price.
    await screen.findByTestId('product-category-campus-cv-writing', {}, T);
    expect(screen.queryByTestId('product-price-field')).toBeNull();
    await fireEvent.press(screen.getByTestId('editor-next'));

    // Packages: an unfinished one stops here.
    await fireEvent.press(await screen.findByTestId('service-format-in_person', {}, T));
    await type('package-1-name-field', 'Basic');
    await fireEvent.press(screen.getByTestId('editor-next'));
    expect(screen.getByTestId('editor-notice')).toHaveTextContent(/Package 1: add a price/);
    await type('package-1-price-field', '3000');
    await type('package-1-includes-field', 'One hour\nPractice questions');
    await type('package-1-days-field', '2');
    await fireEvent.press(screen.getByTestId('editor-next'));
    await screen.findByTestId('step-cover', {}, T);
    await fireEvent.press(screen.getByTestId('editor-next'));

    // Publish: the server asks for the tick, then refuses the title.
    await fireEvent.press(await screen.findByTestId('editor-publish', {}, T));
    expect(await screen.findByTestId('editor-notice', {}, T)).toHaveTextContent(/original-work/);
    await fireEvent.press(screen.getByTestId('original-work'));
    await fireEvent.press(screen.getByTestId('editor-publish'));
    expect(await screen.findByTestId('editor-review', {}, T)).toHaveTextContent(
      /We don’t allow writing assignments or projects for others/,
    );

    // A new title goes live, with the packages as typed.
    await type('product-title-field', 'CV writing for internships');
    for (const step of ['step-packages', 'step-cover', 'step-publish']) {
      await fireEvent.press(screen.getByTestId('editor-next'));
      await screen.findByTestId(step, {}, T);
    }
    await fireEvent.press(screen.getByTestId('editor-publish'));
    expect(await screen.findByTestId('product-published-note', {}, T)).toHaveTextContent(
      /Booking opens soon/,
    );
    const live = await api.getOwnProduct(draft.id);
    expect(live.state).toBe('live');
    expect(live.service).toMatchObject({
      format: 'in_person',
      packages: [{ name: 'Basic', price: { amountKobo: 300_000 }, deliveryDays: 2 }],
    });
  });
});
