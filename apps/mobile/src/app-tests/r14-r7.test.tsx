import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
const DAYO = '+2348099990000';
const on = (...flags: FlagKey[]) =>
  flags.forEach((f) => useFlagOverrides.getState().setOverride(f, true));
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id, {}, T), text);

describe('campaigns with the student marketplace (R14 + R7)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('an under-18 reads that pay waits, before joining', async () => {
    on('campaigns', 'studentMarketplace');
    await signInAs(DAYO);
    await openApp('/campaigns/cmp_fx_nexa_fixed');
    expect(await screen.findByTestId('campaign-pay-note', {}, T)).toHaveTextContent(/under 18/);
    await press('campaign-join');
    expect(await screen.findByTestId('join-pay-note', {}, T)).toBeOnTheScreen();
  });

  it('an owner picks campuses, and none of it shows while R7 is off', async () => {
    on('campaigns', 'studentMarketplace');
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns/new');
    await press('new-campaign-ugc_fixed');
    await press('new-campaign-next');
    await type('editor-title', 'Show my lettering course');
    await type('editor-description', 'A short video about my new lettering course.');
    await press('editor-category-design');
    await type('editor-dos', 'Under a minute');
    await press('editor-next');
    await press('editor-next');
    await press('editor-platform-tiktok');
    await press('editor-next');
    await type('editor-rate', '5000');
    await type('editor-budget', '100000');
    await elapse(500);
    await press('editor-next');
    await type('editor-campus-search', 'unilag');
    await elapse(500);
    await press('editor-campus-cmp_unilag');
    await waitFor(() => expect(screen.getByLabelText('Remove UNILAG')).toBeOnTheScreen(), T);
    await act(async () => useFlagOverrides.getState().setOverride('studentMarketplace', false));
    expect(screen.queryByTestId('editor-campus-search')).toBeNull();
  });
});
