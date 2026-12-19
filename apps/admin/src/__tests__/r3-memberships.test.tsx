import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'The member asked support to stop it this month.';

function r3Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

describe('memberships (R3)', () => {
  it('support sees a fan’s memberships on the user page and opens one', async () => {
    r3Backend();
    const { user } = await renderPanel('/users/usr_chidi', { as: 'support' });
    const card = await screen.findByTestId('user-memberships');
    const fan = await within(card).findByTestId('user-memberships-fan');
    expect(fan).toHaveTextContent(/Past due/);
    expect(card).not.toHaveTextContent(/\+234|@/);

    await user.click(within(fan).getByTestId('user-memberships-fan-sub_fx_chidi_ad'));
    expect(await screen.findByTestId('subscription-detail')).toBeInTheDocument();
    expect(screen.getByTestId('subscription-status')).toHaveTextContent(/Past due/);
    expect(screen.getByTestId('subscription-invoices')).toHaveTextContent(
      /Retrying|Failed|Pending/,
    );
  });

  it('a creator’s tiers and members show on their page', async () => {
    r3Backend();
    await renderPanel('/users/usr_adaeze', { as: 'finance' });
    const tiers = await screen.findByTestId('user-memberships-tiers');
    expect(tiers).toHaveTextContent(/Supporter/);
    expect(tiers).toHaveTextContent(/VIP/);
    expect(screen.getByTestId('user-memberships-members')).toBeInTheDocument();
  });

  it('cancel at period end takes a reason and is audited', async () => {
    r3Backend();
    const { user } = await renderPanel('/subscriptions/sub_fx_chidi_ss', { as: 'support' });
    await user.click(await screen.findByTestId('subscription-cancel-period_end'));
    await user.type(
      await screen.findByTestId('subscription-cancel-period_end-dialog-reason'),
      REASON,
    );
    await user.click(screen.getByTestId('subscription-cancel-period_end-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('subscription-status')).toHaveTextContent(/Cancelled/),
    );
    const log = await adminApi.listAuditLog({ action: 'subscription.cancel' });
    expect(log.data[0]).toMatchObject({ reason: REASON });
  });

  it('moderators see no Memberships card', async () => {
    r3Backend();
    await renderPanel('/users/usr_chidi', { as: 'moderator' });
    await screen.findByTestId('user-detail');
    expect(screen.queryByTestId('user-memberships')).toBeNull();
  });
});
