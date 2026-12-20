import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R3 Part B: the creator's members. Counts are the server's; names only, never contacts. */
const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('creator members (R3)', () => {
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

  it('flag off: not available', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/members');
    expect(await screen.findByTestId('members-unavailable-empty', {}, T)).toBeTruthy();
  });

  it('shows the server’s counts, filters by status and tier, names only', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/members');
    expect(await screen.findByTestId('members-total', {}, T)).toHaveTextContent(
      '12 members with access',
    );
    expect(screen.getByTestId('member-sub_fx_chidi_ad')).toHaveTextContent(/Chidi/);
    expect(screen.getByTestId('member-sub_fx_chidi_ad')).toHaveTextContent(/Payment needed/);
    expect(screen.getByTestId('members-list')).not.toHaveTextContent(/\+234|@/);

    await fireEvent.press(screen.getByTestId('members-filter-ended'));
    await waitFor(() => expect(screen.queryByTestId('member-sub_fx_chidi_ad')).toBeNull(), T);
    expect(await screen.findByTestId('member-sub_fx_ngozi_ad', {}, T)).toHaveTextContent(/Ngozi/);

    await fireEvent.press(screen.getByTestId('members-filter-all'));
    await fireEvent.press(await screen.findByTestId('members-tier-filter-tier_fx_ad_3', {}, T));
    expect(await screen.findByTestId('member-sub_fx_tunde_ad', {}, T)).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('member-sub_fx_chidi_ad')).toBeNull(), T);
  });
});
