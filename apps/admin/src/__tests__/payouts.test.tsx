import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel, signInAs } from '@/test/render';

const REASON = 'The seller asked us to check the bank details first.';

afterEach(() => vi.restoreAllMocks());

describe('payouts (Part C)', () => {
  it.each([
    ['support', true],
    ['finance', true],
    ['super_admin', true],
    ['moderator', false],
  ] as const)('%s sees the section: %s', async (as, shown) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-payouts')).toBe(shown);
  });

  it('support sees a payout but gets no action buttons', async () => {
    const backend = freshBackend();
    await signInAs('support');
    const first = (await adminApi.listPayouts({ status: 'scheduled' })).data[0]!;
    const { user } = await renderPanel('/payouts?status=scheduled', { backend });
    const table = await screen.findByTestId('payouts-table');
    await user.click(await within(table).findByText(first.reference));
    expect(await screen.findByTestId('payout-detail')).toBeInTheDocument();
    for (const a of ['pause', 'resume', 'retry', 'freeze', 'unfreeze']) {
      expect(screen.queryByTestId(`payout-${a}`)).toBeNull();
    }
    expect(screen.getByTestId('payout-account')).toHaveTextContent(/•+ ?\d{4}/);
  });

  it('the Needs attention view lists only failed, retrying and frozen payouts', async () => {
    await renderPanel('/payouts?view=attention', { as: 'finance' });
    const table = await screen.findByTestId('payouts-table');
    await waitFor(() =>
      expect(within(table).getAllByTestId('payout-status').length).toBeGreaterThan(0),
    );
    for (const cell of within(table).getAllByTestId('payout-status')) {
      expect(cell.textContent).toMatch(/Failed|Retrying|Frozen/);
    }
  });

  it('finance freezes a payout (typing the seller’s name) and unfreezes it; both audited', async () => {
    const backend = freshBackend();
    await signInAs('finance');
    const first = (await adminApi.listPayouts({ status: 'scheduled' })).data[0]!;
    const seller = first.seller.name;
    const { user: u2 } = await renderPanel(`/payouts/${first.id}`, { backend });
    await u2.click(await screen.findByTestId('payout-freeze'));
    await u2.type(await screen.findByTestId('payout-freeze-dialog-reason'), REASON);
    expect(screen.getByTestId('payout-freeze-dialog-confirm')).toBeDisabled();
    await u2.type(screen.getByTestId('payout-freeze-dialog-typed'), seller);
    await u2.click(screen.getByTestId('payout-freeze-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('payout-status')).toHaveTextContent(/Frozen/));
    expect(screen.getByTestId('payout-notice')).toBeInTheDocument();

    await u2.click(screen.getByTestId('payout-unfreeze'));
    await u2.type(await screen.findByTestId('payout-unfreeze-dialog-reason'), REASON);
    await u2.click(screen.getByTestId('payout-unfreeze-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('payout-status')).toHaveTextContent(/Scheduled/));
    expect(screen.getByTestId('payout-history')).toHaveTextContent(/Frozen.*Unfrozen/s);
    const log = await adminApi.listAuditLog({ targetType: 'payout' } as never);
    expect(log.data.map((e) => e.action)).toEqual(
      expect.arrayContaining(['payouts.freeze', 'payouts.unfreeze']),
    );
  });

  it('retry is refused with the server’s message while payouts are switched off', async () => {
    const backend = freshBackend();
    await signInAs('finance');
    const failed = (await adminApi.listPayouts({ status: 'failed' })).data[0]!;
    await backend.earnings.setPayoutsDisabled(true);
    const { user } = await renderPanel(`/payouts/${failed.id}`, { backend });
    await user.click(await screen.findByTestId('payout-retry'));
    await user.type(await screen.findByTestId('payout-retry-dialog-reason'), REASON);
    await user.click(screen.getByTestId('payout-retry-dialog-confirm'));
    expect(await screen.findByTestId('payout-retry-dialog-error')).toHaveTextContent(/kill switch/);
  });
});
