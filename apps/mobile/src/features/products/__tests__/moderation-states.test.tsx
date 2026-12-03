import { fireEvent, screen } from '@testing-library/react-native';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { rejectListingAsModerator } from '@/test/admin-helpers';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { StoreTabScreen } from '@/features/profile/StoreTabScreen';

import { productBadge, reviewText } from '../product-ui';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));

const NOTE = 'The cover shows another store’s logo. Use your own artwork.';

describe('moderation states for the seller (F12 Part B)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  it('words come from the server’s review, never worked out here', () => {
    expect(productBadge({ state: 'pending_review', review: null }).label).toBe('In review');
    expect(
      productBadge({
        state: 'unpublished',
        review: { status: 'not_approved', note: NOTE, decidedAt: '2026-12-03T09:00:00Z' },
      }),
    ).toEqual({ label: 'Not approved', variant: 'error' });
    expect(reviewText({ review: null })).toBeNull();
    expect(
      reviewText({ review: { status: 'not_approved', note: NOTE, decidedAt: null } }),
    ).toContain(NOTE);
  });

  it('a rejected listing shows "Not approved" with the moderator’s note', async () => {
    await signInAs('+2348031234567'); // Adaeze
    const { api } = require('@/lib/api/client') as typeof import('@/lib/api/client');
    const live = await api.listMyProducts({ state: 'live', limit: 20 });
    const product = live.data.find((p) => p.state === 'live')!;
    await rejectListingAsModerator(product.id, NOTE);

    await renderWithProviders(<StoreTabScreen />, { queryClient });
    await fireEvent.press(await screen.findByTestId('products-tab-unpublished'));
    expect(await screen.findByTestId(`product-row-${product.id}-state`)).toHaveTextContent(
      'Not approved',
    );
    expect(screen.getByTestId(`product-row-${product.id}-review`)).toHaveTextContent(NOTE);
  });

  it('a prohibited category is refused with the server’s message', async () => {
    await signInAs('+2348031234567');
    const { api } = require('@/lib/api/client') as typeof import('@/lib/api/client');
    const live = await api.listMyProducts({ state: 'live', limit: 20 });
    await expect(
      api.updateProduct(live.data[0]!.id, { categorySlug: 'betting-tips' }),
    ).rejects.toMatchObject({
      code: 'PROHIBITED_CATEGORY',
      message: expect.stringContaining('Betting tips'),
    });
  });
});
