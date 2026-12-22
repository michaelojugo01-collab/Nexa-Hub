import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { hrefFor } from '@/features/notifications/targets';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
const CHIDI = '+2348055550000';
const NGOZI = '+2348044440000';
const on = (...flags: FlagKey[]) =>
  flags.forEach((f) => useFlagOverrides.getState().setOverride(f, true));
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id, {}, T), text);

describe('owners and brands (R14 Part B)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('ends a campaign early after showing what comes back', async () => {
    on('campaigns');
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns/cmp_fx_adaeze_clip');
    await press('campaign-end');
    await elapse(700);
    expect(await screen.findByTestId('end-refund', {}, T)).toHaveTextContent(/₦/);
    await press('campaign-end-confirm');
    await waitFor(() => expect(screen.queryByTestId('campaign-end')).toBeNull(), T);
    expect(await screen.findByTestId('campaign-refund', {}, T)).toBeOnTheScreen();
  });

  it('a settled campaign: the refund that went out, and its statement', async () => {
    on('campaigns');
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns/cmp_fx_adaeze_settled');
    expect(await screen.findByText('Sent back to you', {}, T)).toBeOnTheScreen();
    await press('campaign-statement');
    expect(await screen.findByTestId('statement-status', {}, T)).toHaveTextContent('Final');
    expect(screen.getByTestId('statement-held')).toHaveTextContent('₦0');
    expect(screen.getByTestId('statement-line-funded')).toBeOnTheScreen();
  });

  it('a company without a store: sends its details, then may write campaigns', async () => {
    on('campaigns', 'brandAccounts');
    await signInAs(CHIDI);
    await openApp('/campaigns');
    await press('campaigns-brand');
    expect(await screen.findByTestId('brand-send', {}, T)).toBeDisabled();
    await type('brand-name', 'Bright Kitchen');
    await type('brand-about', 'We make spice mixes for busy cooks.');
    await type('brand-contactName', 'Chidi Okafor');
    await type('brand-contactRole', 'Founder');
    await type('brand-cacNumber', '12');
    await press('brand-send');
    expect(await screen.findByTestId('brand-error', {}, T)).toHaveTextContent(/CAC number/);
    await type('brand-cacNumber', '');
    await press('brand-send');
    // No CAC number: the contact verifies instead.
    expect(await screen.findByTestId('brand-verify', {}, T)).toBeOnTheScreen();
    await press('brand-campaigns');
    expect(await screen.findByTestId('my-campaigns-empty', {}, T)).toBeOnTheScreen();
  });

  it('an approved brand sees its own campaigns, and none of it without the flag', async () => {
    on('campaigns', 'brandAccounts');
    await signInAs(NGOZI);
    await openApp(hrefFor({ type: 'brand', id: null }) as string);
    expect(await screen.findByTestId('brand-state', {}, T)).toHaveTextContent(/approved/i);
    await press('brand-campaigns');
    expect(await screen.findByTestId('my-campaign-cmp_fx_brand_x', {}, T)).toBeOnTheScreen();
    await act(async () => useFlagOverrides.getState().setOverride('brandAccounts', false));
    await openApp.go('/campaigns/brand');
    await waitFor(() => expect(screen.queryByTestId('brand-screen')).toBeNull(), T);
  });
});
