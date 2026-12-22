import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { session } from '@/lib/session';
import { koboToNairaText, nairaTextToKobo } from '@/lib/naira';
import { renderPanel, signInAs } from '@/test/render';

const REASON = 'Agreed with the marketing team this week.';
let backend: ReturnType<typeof createMockBackend>;

/** The flags as a super-admin turns them on: publishing and proposing check them. */
beforeEach(async () => {
  backend = createMockBackend();
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  await signInAs('super_admin');
  const { data } = await adminApi.listFlags();
  for (const key of ['earnerLevels', 'earnerLeaderboards', 'challenges', 'rewards', 'airdrops']) {
    const flag = data.find((f) => f.key === key)!;
    await adminApi.updateFlag(key, {
      enabled: true,
      reason: REASON,
      expectedVersion: flag.version,
    });
  }
  session.end('signed_out');
});

describe('challenges (R12 Part B)', () => {
  it('build a draft, publish it with a reason, then end it early', async () => {
    const { user } = await renderPanel('/challenges', { as: 'moderator', backend });
    await user.click(await screen.findByTestId('challenges-new'));
    await user.click(await screen.findByTestId('challenge-save'));
    expect(await screen.findByTestId('challenge-name-error')).toBeInTheDocument();
    expect(screen.getByTestId('challenge-target-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('challenge-name'), 'Detty December');
    await user.type(screen.getByTestId('challenge-description'), 'Sell the most this December.');
    await user.selectOptions(screen.getByTestId('challenge-metric'), 'sales_volume');
    await user.type(screen.getByTestId('challenge-target'), '150,000');
    await user.type(screen.getByTestId('challenge-start'), '2020-01-01T09:00');
    await user.type(screen.getByTestId('challenge-end'), '2099-01-01T09:00');
    await user.click(await screen.findByTestId('challenge-category-fashion'));
    await user.click(screen.getByTestId('challenge-level-gold'));
    await user.type(screen.getByTestId('challenge-reward-title'), 'December star');
    await user.click(screen.getByTestId('challenge-save'));

    expect(await screen.findByTestId('challenge-state')).toHaveTextContent('Draft');
    expect(screen.getByText('Complete ₦150,000 in sales')).toBeInTheDocument();
    await user.click(screen.getByTestId('challenge-publish'));
    await user.type(await screen.findByTestId('challenge-publish-dialog-reason'), REASON);
    await user.click(screen.getByTestId('challenge-publish-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('challenge-state')).toHaveTextContent('Running'));
    expect(screen.queryByTestId('challenge-edit')).toBeNull();

    await user.click(screen.getByTestId('challenge-end'));
    await user.type(await screen.findByTestId('challenge-end-dialog-reason'), REASON);
    await user.type(screen.getByTestId('challenge-end-dialog-typed'), 'Detty December');
    await user.click(screen.getByTestId('challenge-end-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('challenge-state')).toHaveTextContent('Ended early'),
    );
    expect(backend.admin.auditEntries()[0]).toMatchObject({ action: 'challenges.end' });
  });

  it('support can look but not change', async () => {
    const { user } = await renderPanel('/challenges', { as: 'support', backend });
    const table = await screen.findByTestId('challenges-table');
    await user.click(await within(table).findByText('Valentine week'));
    await screen.findByTestId('challenge-detail');
    expect(screen.queryByTestId('challenge-publish')).toBeNull();
    expect(screen.queryByTestId('challenge-edit')).toBeNull();
  });
});

describe('reward claims (R12 Part B)', () => {
  it('address, tracking note, delivered; stock per size', async () => {
    const { user } = await renderPanel('/reward-claims', { as: 'support', backend });
    const id = 'rwd_chl_fx_closers_usr_tobi';
    await user.click(await screen.findByTestId(`claim-confirm-address-${id}`));
    await user.type(await screen.findByTestId('claim-confirm-address-dialog-reason'), REASON);
    await user.click(screen.getByTestId('claim-confirm-address-dialog-confirm'));
    await user.click(await screen.findByTestId(`claim-ship-${id}`));
    await user.type(await screen.findByTestId('claim-ship-dialog-reason'), REASON);
    await user.click(screen.getByTestId('claim-ship-dialog-confirm'));
    expect(await screen.findByTestId('claim-ship-dialog-note-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('claim-ship-dialog-note'), 'GIG-0048');
    await user.click(screen.getByTestId('claim-ship-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId(`claim-status-${id}`)).toHaveTextContent('Shipped'),
    );
    expect(await screen.findByTestId(`claim-deliver-${id}`)).toBeInTheDocument();

    await user.click(screen.getByTestId('stock-edit'));
    await user.clear(await screen.findByTestId('stock-input-XXL'));
    await user.type(screen.getByTestId('stock-input-XXL'), '6');
    await user.type(screen.getByTestId('stock-dialog-reason'), REASON);
    await user.click(screen.getByTestId('stock-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('stock-XXL')).toHaveTextContent('6'));
  });
});

describe('airdrops (R12 Part B)', () => {
  it('one admin proposes within the caps, a different one approves', async () => {
    const first = await renderPanel('/airdrops', { as: 'finance', backend });
    const { user } = first;
    expect(await screen.findByTestId('budget-remaining')).toHaveTextContent('₦');
    await user.click(screen.getByTestId('airdrops-propose'));
    await user.type(await screen.findByTestId('airdrop-sellers'), 'usr_amaka');
    await user.type(screen.getByTestId('airdrop-amount'), '60000');
    await user.type(screen.getByTestId('airdrop-for'), 'a great first month');
    await user.type(screen.getByTestId('airdrop-reason'), REASON);
    await user.click(screen.getByTestId('airdrop-submit'));
    expect(await screen.findByTestId('airdrop-error')).toHaveTextContent('₦50,000 limit');
    await user.clear(screen.getByTestId('airdrop-amount'));
    await user.type(screen.getByTestId('airdrop-amount'), '15000');
    await user.click(screen.getByTestId('airdrop-submit'));
    // The proposer can't approve their own.
    expect(await screen.findByTestId('airdrop-waiting')).toHaveTextContent('someone else');
    expect(screen.queryByTestId('airdrop-approve')).toBeNull();
    const path = first.router.state.location.pathname;
    first.unmount();
    session.end('signed_out');

    const second = await renderPanel(path, { as: 'finance2', backend });
    await second.user.click(await screen.findByTestId('airdrop-approve'));
    await second.user.type(await screen.findByTestId('airdrop-approve-dialog-reason'), REASON);
    await second.user.click(screen.getByTestId('airdrop-approve-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('airdrop-status')).toHaveTextContent('Sent'));
    expect(within(screen.getByTestId('airdrop-recipients')).getByRole('link')).toBeInTheDocument();
  });
});

describe('leaderboard exclusions (R12 Part B)', () => {
  it('leave a seller out and let them back in', async () => {
    const { user } = await renderPanel('/leaderboards', { as: 'moderator', backend });
    await user.click(await screen.findByTestId('exclusions-add'));
    await user.type(await screen.findByTestId('exclusion-user'), 'usr_kola');
    await user.type(screen.getByTestId('exclusion-dialog-reason'), REASON);
    await user.click(screen.getByTestId('exclusion-dialog-confirm'));
    await user.click(await screen.findByTestId('exclusion-remove-usr_kola'));
    await user.type(await screen.findByTestId('exclusion-remove-dialog-reason'), REASON);
    await user.click(screen.getByTestId('exclusion-remove-dialog-confirm'));
    expect(await screen.findByTestId('exclusions-table-empty')).toBeInTheDocument();
  });
});

it('naira text and kobo go both ways', () => {
  for (const kobo of [1, 50, 100, 250_050, 15_000_000]) {
    expect(nairaTextToKobo(koboToNairaText(kobo))).toBe(kobo);
  }
});
