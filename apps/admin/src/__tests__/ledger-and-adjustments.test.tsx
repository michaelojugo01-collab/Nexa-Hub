import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { session } from '@/lib/session';
import { nairaTextToKobo } from '@/pages/AdjustmentsPage';
import { freshBackend, renderPanel, signInAs } from '@/test/render';

const REASON = 'Goodwill for a payout that was held for a week.';

afterEach(() => vi.restoreAllMocks());

describe('ledger explorer (read only)', () => {
  it.each([
    ['finance', true],
    ['super_admin', true],
    ['support', false],
    ['moderator', false],
  ] as const)('%s sees Ledger and Adjustments: %s', async (as, shown) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-ledger')).toBe(shown);
    expect(!!within(sidebar).queryByTestId('nav-adjustments')).toBe(shown);
  });

  it('shows balanced totals, the server’s balances and postings with their lines', async () => {
    const backend = freshBackend();
    await signInAs('finance');
    const accounts = await adminApi.ledgerAccounts({});
    const { user } = await renderPanel('/ledger', { backend });
    expect(await screen.findByTestId('ledger-totals')).toHaveTextContent(/^Balanced/);
    const clearing = accounts.data.find((a) => a.key === 'payments_clearing')!;
    expect(screen.getByTestId('ledger-balance-payments_clearing')).toHaveTextContent(
      new Intl.NumberFormat('en-NG').format(Math.trunc(clearing.balance.amountKobo / 100)),
    );
    // No way to change anything from here.
    expect(screen.queryByRole('button', { name: /\b(edit|delete|new posting)\b/i })).toBeNull();

    // Filter by one seller's available account: a running balance appears.
    await user.type(screen.getByTestId('ledger-filter-sellerId'), 'usr_adaeze{Enter}');
    await user.click(await screen.findByTestId('ledger-account-seller_available'));
    const table = await screen.findByTestId('ledger-table');
    await waitFor(() => expect(within(table).getByText('Balance after')).toBeInTheDocument());

    // Open one posting: key and lines.
    const first = (
      await adminApi.ledgerEntries({ account: 'seller_available', sellerId: 'usr_adaeze' })
    ).data[0]!;
    await user.click(within(table).getAllByText(first.description)[0]!);
    expect(await screen.findByTestId('posting-detail')).toBeInTheDocument();
    expect(screen.getByTestId('posting-key')).toHaveTextContent(first.idempotencyKey);
  });
});

describe('adjustments (two-person)', () => {
  it('reads naira text as kobo without float maths', () => {
    expect(nairaTextToKobo('2500')).toBe(250_000);
    expect(nairaTextToKobo('2,500.5')).toBe(250_050);
    expect(nairaTextToKobo('0.1')).toBe(10);
    expect(nairaTextToKobo('12.345')).toBeNull();
    expect(nairaTextToKobo('abc')).toBeNull();
  });

  it('Femi proposes; he can’t approve; Ifeoma approves; the posting is linked', async () => {
    const backend = freshBackend();
    await signInAs('finance');
    const { user, router, unmount } = await renderPanel('/adjustments', { backend });
    await user.click(await screen.findByTestId('adjustments-propose'));
    await user.type(await screen.findByTestId('propose-amount'), '2500');
    await user.type(screen.getByTestId('propose-seller'), 'usr_adaeze');
    await user.type(screen.getByTestId('propose-note'), 'Goodwill credit for a late payout');
    await user.click(screen.getByTestId('propose-confirm'));
    expect(await screen.findByTestId('propose-reason-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('propose-reason'), REASON);
    await user.click(screen.getByTestId('propose-confirm'));

    expect(await screen.findByTestId('adjustment-detail')).toBeInTheDocument();
    const id = router.state.location.pathname.split('/').pop()!;
    expect(screen.getByTestId('adjustment-status')).toHaveTextContent('Waiting for approval');
    expect(screen.queryByTestId('adjustment-approve')).toBeNull();
    expect(screen.getByTestId('adjustment-waiting')).toHaveTextContent(/someone else/);
    expect(screen.getByTestId('adjustment-seller-note')).toHaveTextContent('Goodwill credit');

    // The second finance admin approves.
    unmount();
    session.end('signed_out');
    await signInAs('finance2');
    const { user: u2 } = await renderPanel(`/adjustments/${id}`, { backend });
    await u2.click(await screen.findByTestId('adjustment-approve'));
    await u2.type(await screen.findByTestId('adjustment-approve-dialog-reason'), REASON);
    await u2.click(screen.getByTestId('adjustment-approve-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('adjustment-status')).toHaveTextContent('Approved'),
    );
    expect(screen.getByTestId('adjustment-posting')).toBeInTheDocument();
    const postings = await adminApi.ledgerEntries({ adjustmentId: id });
    expect(postings.data).toHaveLength(1);
  });

  it('shows the server’s refusal when an approval would take a seller below zero', async () => {
    const backend = freshBackend();
    await signInAs('finance');
    const a = await adminApi.proposeAdjustment({
      debit: { account: 'seller_available', sellerId: 'usr_adaeze' },
      credit: { account: 'platform_revenue', sellerId: null },
      amountKobo: 40_000_000,
      sellerNote: 'Recovering a duplicate credit',
      reason: REASON,
      idempotencyKey: 'adj-panel-debit-1',
    });
    session.end('signed_out');
    await signInAs('finance2');
    const { user } = await renderPanel(`/adjustments/${a.id}`, { backend });
    await user.click(await screen.findByTestId('adjustment-approve'));
    await user.type(await screen.findByTestId('adjustment-approve-dialog-reason'), REASON);
    await user.click(screen.getByTestId('adjustment-approve-dialog-confirm'));
    expect(await screen.findByTestId('adjustment-approve-dialog-error')).toHaveTextContent(
      /below zero/,
    );
  });
});
