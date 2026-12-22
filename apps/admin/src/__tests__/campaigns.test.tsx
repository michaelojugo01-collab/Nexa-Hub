import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel, signInAs } from '@/test/render';

const REASON = 'Opened the post and compared it with the brief.';
const NOTE = 'The video doesn’t follow the brief.';

/** R14 on, as the owner would switch it on. */
function campaignsOn() {
  const backend = createMockBackend({
    flagOn: (f) => ['campaigns', 'brandAccounts', 'earnerLeaderboards'].includes(f),
  });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

async function confirm(user: Awaited<ReturnType<typeof renderPanel>>['user'], dialog: string) {
  await user.type(await screen.findByTestId(`${dialog}-reason`), REASON);
  await user.click(screen.getByTestId(`${dialog}-confirm`));
}

describe('campaigns (R14)', () => {
  it('shows the money held and every queue; support only looks', async () => {
    const { user } = await renderPanel('/campaigns', { as: 'support', backend: campaignsOn() });
    expect(await screen.findByTestId('escrow-held')).toHaveTextContent(/₦/);
    expect(await screen.findByTestId('campaigns-tab-views')).toHaveTextContent(/\(\d+\)/);
    expect(screen.queryByTestId('campaigns-propose')).toBeNull();
    await user.click(screen.getByTestId('campaigns-tab-decide'));
    const table = await screen.findByTestId('campaign-posts-table');
    await user.click((await within(table).findAllByText(/^@/))[0]!);
    expect(await screen.findByTestId('campaign-post-signals')).toBeInTheDocument();
    expect(screen.queryByTestId('campaign-post-approve')).toBeNull();
    expect(screen.queryByTestId('campaign-post-block')).toBeNull();
  });

  it('only a super-admin changes the monthly limit for Nexa’s own campaigns', async () => {
    const backend = campaignsOn();
    const first = await renderPanel('/campaigns', { as: 'finance', backend });
    expect(await screen.findByTestId('escrow-limit')).toHaveTextContent('₦1,000,000');
    expect(screen.queryByTestId('campaign-limit-open')).toBeNull();
    first.unmount();
    const { user } = await renderPanel('/campaigns', { as: 'super_admin', backend });
    await user.click(await screen.findByTestId('campaign-limit-open'));
    await confirm(user, 'campaign-limit');
    expect(await screen.findByTestId('campaign-limit-error')).toHaveTextContent(/whole naira/);
    await user.type(screen.getByTestId('campaign-limit-amount'), '2,500,000');
    await user.click(screen.getByTestId('campaign-limit-confirm'));
    await waitFor(() => expect(screen.getByTestId('escrow-limit')).toHaveTextContent('₦2,500,000'));
  });

  it('review: changes need words for the owner, and are audited', async () => {
    const backend = campaignsOn();
    await signInAs('moderator');
    const all = (await adminApi.listCampaigns({ state: 'in_review', owner: 'seller' })).data;
    const { user } = await renderPanel(`/campaigns/${all[0]!.id}`, { backend });
    await user.click(await screen.findByTestId('campaign-changes'));
    await confirm(user, 'campaign-action');
    expect(await screen.findByTestId('campaign-action-note-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('campaign-action-note'), 'Please add an example video.');
    await user.click(screen.getByTestId('campaign-action-confirm'));
    await waitFor(() => expect(screen.queryByTestId('campaign-action')).toBeNull());
    await signInAs('super_admin');
    expect((await adminApi.listAuditLog({ limit: 10 })).data).toContainEqual(
      expect.objectContaining({ action: 'campaigns.changes', reason: REASON }),
    );
  });

  it('checking views: the server works out the pay; then it can be cancelled on hold', async () => {
    const backend = campaignsOn();
    await signInAs('finance');
    const post = (await adminApi.listCampaignPosts({ queue: 'views' })).data.find(
      (p) => p.needsViews,
    )!;
    const { user } = await renderPanel(`/campaigns/posts/${post.id}`, { backend });
    await user.click(await screen.findByTestId('campaign-post-check'));
    // No count yet: the server refuses, in the dialog.
    await confirm(user, 'campaign-post-action');
    expect(await screen.findByTestId('campaign-post-action-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('campaign-post-count'), '25,000');
    await user.click(screen.getByTestId('campaign-post-action-confirm'));
    expect(await screen.findByTestId('campaign-post-earned')).toHaveTextContent(/₦/);
    expect(screen.getByTestId('campaign-post-views')).toHaveTextContent('25,000');

    await user.click(screen.getByTestId('campaign-post-void'));
    await user.type(await screen.findByTestId('campaign-post-action-note'), NOTE);
    await confirm(user, 'campaign-post-action');
    await waitFor(() => expect(screen.queryByTestId('campaign-post-void')).toBeNull());
    expect(screen.queryByTestId('campaign-post-check')).toBeNull();
  });

  it('blocks someone from campaigns, and back', async () => {
    const backend = campaignsOn();
    await signInAs('finance');
    const post = (await adminApi.listCampaignPosts({ queue: 'views' })).data[0]!;
    const { user } = await renderPanel(`/campaigns/posts/${post.id}`, { backend });
    await user.click(await screen.findByTestId('campaign-post-block'));
    await confirm(user, 'campaign-post-action');
    await waitFor(() =>
      expect(screen.getByTestId('campaign-post-blocked')).toHaveTextContent('Blocked'),
    );
    expect(screen.getByTestId('campaign-post-block')).toHaveTextContent('Unblock');
  });

  it('accounts: the code, then verified with its followers', async () => {
    const backend = campaignsOn();
    const { user } = await renderPanel('/campaigns?view=accounts', { as: 'moderator', backend });
    const table = await screen.findByTestId('campaign-accounts-table');
    await user.click((await within(table).findAllByText(/^@/))[0]!);
    expect(await screen.findByTestId('account-code')).toHaveTextContent(/\w{4,}/);
    await user.click(screen.getByTestId('account-verify'));
    await user.type(await screen.findByTestId('account-followers'), '2500');
    await confirm(user, 'account-decision');
    await waitFor(() => expect(screen.queryByTestId('account-decision')).toBeNull());
  });

  it('a Nexa campaign: proposed by one admin, approved by another', async () => {
    const backend = campaignsOn();
    const first = await renderPanel('/campaigns', { as: 'finance', backend });
    const { user } = first;
    await user.click(await screen.findByTestId('campaigns-propose'));
    const id = (name: string) => screen.findByTestId(`nexa-campaign-${name}`);
    await user.click(await id('submit'));
    expect(await id('title-error')).toBeInTheDocument();
    await user.selectOptions(await id('type'), 'ugc_fixed');
    await user.type(await id('title'), 'Nexa on campus');
    await user.type(await id('description'), 'Show how you sell to people on your campus.');
    await screen.findByRole('option', { name: 'Business & money' });
    await user.selectOptions(await id('categorySlug'), 'business');
    await user.type(await id('dos'), 'Show your store');
    await user.click(await id('platforms-tiktok'));
    await user.type(await id('rate'), '10000');
    await user.type(await id('budget'), '200000');
    await user.type(await id('reason'), 'Agreed in the weekly plan.');
    await user.click(await id('submit'));
    expect(await screen.findByTestId('campaign-own-proposal')).toBeInTheDocument();
    expect(screen.queryByTestId('campaign-approve')).toBeNull();
    const path = first.router.state.location.pathname;
    first.unmount();

    const second = await renderPanel(path, { as: 'finance2', backend });
    await second.user.click(await screen.findByTestId('campaign-approve'));
    await confirm(second.user, 'campaign-action');
    await waitFor(() => expect(screen.getByTestId('campaign-state')).toHaveTextContent('Live'));
    expect(screen.getByTestId('campaign-budget')).toHaveTextContent('₦200,000');
  });

  it('brands: approving needs a CAC number or a verified contact', async () => {
    const backend = campaignsOn();
    const { user } = await renderPanel('/campaigns?view=brands&brand=pending', {
      as: 'moderator',
      backend,
    });
    await user.click(await screen.findByText('Fresh Pot Foods'));
    await user.click(await screen.findByTestId('brand-reject'));
    await user.type(await screen.findByTestId('brand-decision-note'), 'We need a CAC number.');
    await confirm(user, 'brand-decision');
    await waitFor(() => expect(screen.queryByText('Fresh Pot Foods')).toBeNull());
  });
});
