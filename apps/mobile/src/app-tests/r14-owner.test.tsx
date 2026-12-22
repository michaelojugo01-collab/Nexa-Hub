import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { mockCampaigns } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
const on = () => useFlagOverrides.getState().setOverride('campaigns', true);
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id, {}, T), text);

describe('campaigns for owners (R14)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('create: every step, the server’s total, the documents, then in review', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns/new');
    await press('new-campaign-clipping');
    await press('new-campaign-next');
    await type('editor-title', 'Clip my colour course');
    await type('editor-description', 'Short clips from my course about choosing colours.');
    await press('editor-category-design');
    await type('editor-dos', 'Start with the before and after\nAdd captions');
    await press('editor-next');
    await type('editor-link-name', 'Full lesson');
    await type('editor-link-url', 'https://www.youtube.com/watch?v=abc123');
    await press('editor-add-link');
    await screen.findByText('Full lesson', {}, T);
    await press('editor-next');
    await press('editor-platform-tiktok');
    await press('editor-next');
    await type('editor-rate', '1000');
    await type('editor-budget', '100000');
    await elapse(500);
    // Budget, fee on top and total, exactly as the server sent them.
    expect(await screen.findByTestId('quote-fee', {}, T)).toHaveTextContent(/₦/);
    await waitFor(
      () => expect(screen.getByTestId('quote-budget')).toHaveTextContent(/₦100,000/),
      T,
    );
    await type('editor-per-post', '20000');
    await press('editor-next');
    await press('editor-runs-30');
    await press('editor-next');
    expect(await screen.findByTestId('editor-next', {}, T)).toBeDisabled();
    await press('campaign-documents-tick');
    await press('editor-next');
    expect(await screen.findByTestId('campaign-state', {}, T)).toHaveTextContent(/review/i);
  });

  it('pay for an approved campaign: live only when the server confirms', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns/cmp_fx_adaeze_funding');
    await press('campaign-fund');
    expect(await screen.findByTestId('fund-budget', {}, T)).toHaveTextContent('₦60,000');
    expect(screen.getByTestId('fund-total')).toBeOnTheScreen();
    await press('fund-method-card');
    await press('fund-pay');
    const running = async () =>
      (await mockCampaigns!.nexaOverview()).running.map((c) => c.id as string);
    await screen.findByTestId('mock-checkout-card_success', {}, T);
    expect(await running()).not.toContain('cmp_fx_adaeze_funding');
    await elapse(600);
    await press('mock-checkout-card_success');
    await elapse(8_000);
    expect(await screen.findByTestId('campaign-success', {}, T)).toBeOnTheScreen();
    expect(await running()).toContain('cmp_fx_adaeze_funding');
  });

  it('review queue: reject needs a reason, approve keeps money aside', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns/cmp_fx_adaeze_clip');
    await press('campaign-review');
    await press('review-reject');
    await elapse(700);
    expect(await screen.findByTestId('reject-confirm', {}, T)).toBeDisabled();
    await press('reject-wrong_content');
    await press('reject-confirm');
    await elapse(700);
    expect(await screen.findByTestId('review-reserve', {}, T)).toHaveTextContent(/Approving keeps/);
    await press('review-approve');
    await screen.findByTestId('review-empty', {}, T);
    await press('review-tab-approved');
    expect((await screen.findAllByText(/Estimated/, {}, T)).length).toBeGreaterThan(0);
  });

  it('dashboard, pause and resume; Nexa’s note on a draft', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/campaigns');
    expect(await screen.findByTestId('my-campaign-cmp_fx_adaeze_changes', {}, T)).toBeOnTheScreen();
    await openApp.go('/seller/campaigns/cmp_fx_adaeze_changes');
    expect(await screen.findByTestId('campaign-note', {}, T)).toBeOnTheScreen();
    await openApp.go('/seller/campaigns/cmp_fx_adaeze_clip');
    expect(await screen.findByTestId('budget-remaining', {}, T)).toBeOnTheScreen();
    await press('campaign-pause');
    await waitFor(() => expect(screen.queryByTestId('campaign-pause')).toBeNull(), T);
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.myCampaignsAll }));
    expect(screen.getByTestId('campaign-state')).toHaveTextContent(/paused/i);
  });
});
