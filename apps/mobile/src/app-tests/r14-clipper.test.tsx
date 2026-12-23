import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { mockCampaigns } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const NEXA = 'cmp_fx_nexa_fixed';
const on = () => useFlagOverrides.getState().setOverride('campaigns', true);
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));

describe('campaigns for people who post (R14)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('find a campaign, accept the documents, join and submit a post', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/campaigns');
    expect(await screen.findByTestId(`campaign-${NEXA}-pay`, {}, T)).toHaveTextContent(
      '₦10,000 per approved video',
    );
    await press('campaign-cmp_fx_kemi_ugc');
    expect(await screen.findByTestId('campaign-pay-label', {}, T)).toHaveTextContent(
      '₦1,200 per 1,000 views',
    );
    // Chidi joined before; the server says the documents must be accepted first.
    await press('campaign-join');
    const join = await screen.findByTestId('join-confirm', {}, T);
    expect(join).toBeDisabled();
    // One state everywhere (U-06): joined is joined, only the documents are left.
    expect(join).toHaveTextContent('Accept and carry on');
    expect(screen.queryByText('Before you join')).toBeNull();
    expect(screen.getByTestId('campaign-documents-draft')).toBeOnTheScreen();
    await press('campaign-documents-tick');
    await press('join-confirm');
    await press('campaign-submit');
    expect(await screen.findByTestId('submit-send', {}, T)).toBeDisabled();
    await press('submit-account-soc_fx_chidi_tt');
    fireEvent.changeText(
      screen.getByTestId('submit-url'),
      'https://www.tiktok.com/@someone.else/video/7300000000000055555',
    );
    await press('submit-ago-0');
    await press('submit-tick');
    await press('submit-send');
    // The server's words, and nothing typed is lost.
    expect(await screen.findByTestId('submit-error', {}, T)).toHaveTextContent(
      /isn’t from @chidi.cuts/,
    );
    fireEvent.changeText(
      screen.getByTestId('submit-url'),
      'https://www.tiktok.com/@chidi.cuts/video/7300000000000055555',
    );
    await press('submit-send');
    expect(await screen.findByTestId('post-state', {}, T)).toBeOnTheScreen();
    expect(screen.getByTestId('post-state-line')).toHaveTextContent(/The owner decides by/);
    expect(screen.queryByTestId('post-views')).toBeNull();
  });

  it('my posts: estimated views while tracking, the reason when rejected', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/campaigns/posts');
    expect(await screen.findByTestId('post-sub_fx_chidi_live-views', {}, T)).toHaveTextContent(
      /views · Estimated/,
    );
    await press('post-sub_fx_chidi_live');
    expect(await screen.findByTestId('post-views-estimated', {}, T)).toBeOnTheScreen();
    expect(screen.getByTestId('post-max')).toHaveTextContent('₦20,000');
    await openApp.go('/campaigns/posts/sub_fx_chidi_no');
    expect(await screen.findByTestId('post-rejection', {}, T)).toHaveTextContent(
      /your own first sale story/,
    );
    await openApp.go('/campaigns/posts/sub_fx_chidi_wait');
    await press('post-withdraw');
    await elapse(700);
    await press('withdraw-confirm');
    await waitFor(() => expect(screen.queryByTestId('post-withdraw')).toBeNull(), T);
  });

  it('accounts: add one, put the code in the bio, Nexa checks it', async () => {
    on();
    await signInAs(CHIDI);
    await openApp('/campaigns/accounts');
    await press('accounts-add');
    await elapse(700);
    await press('add-account-x');
    fireEvent.changeText(screen.getByTestId('add-account-handle'), '@chidi_new');
    await press('add-account-confirm');
    const code = await screen.findByTestId(/^code-soc_[^c]/, {}, T);
    expect(code).toHaveTextContent(/^NEXA-/);
    const id = String(code.props.testID).replace('code-', '');
    await press(`account-${id}-check`);
    await waitFor(
      () => expect(screen.getByTestId(`account-${id}-status`)).toHaveTextContent(/Checking/i),
      T,
    );
    await act(async () => {
      await mockCampaigns!.nexaCheckAccount(id, true, 3_100);
    });
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.socialAccounts }));
    await waitFor(
      () => expect(screen.getByTestId(`account-${id}-status`)).toHaveTextContent(/Verified/i),
      T,
    );
    expect(screen.queryByTestId(`code-${id}`)).toBeNull();
  });
});
