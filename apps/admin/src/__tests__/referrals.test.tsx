import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel, signInAs } from '@/test/render';

const REASON = 'Checked both accounts and the sign-up details.';

/** With the R8 demo data (as the mock server runs it). */
function seeded() {
  const backend = createMockBackend({ seedReferrals: true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

describe('referral reviews (R8)', () => {
  it.each([
    ['support', true, false],
    ['finance', true, true],
    ['moderator', true, false],
  ] as const)('%s sees reviews: %s, ambassadors: %s', async (as, reviews, ambassadors) => {
    await renderPanel('/', { as, backend: seeded() });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-referrals')).toBe(reviews);
    expect(!!within(sidebar).queryByTestId('nav-ambassadors')).toBe(ambassadors);
  });

  it('shows both people, masked, and support can’t decide', async () => {
    const backend = seeded();
    await signInAs('support');
    const first = (await adminApi.listReferralReviews()).data[0]!;
    await renderPanel(`/referrals/${first.id}`, { backend });
    expect(await screen.findByTestId('review-referrer')).toHaveTextContent(
      first.referrer.displayName,
    );
    expect(screen.getByTestId('review-referred')).toHaveTextContent(first.referred.phoneMasked);
    expect(first.referred.phoneMasked).toMatch(/[•*]/);
    expect(screen.queryByTestId('review-approve')).toBeNull();
  });

  it('rejects with a reason; the decision is kept and audited', async () => {
    const backend = seeded();
    await signInAs('finance');
    const first = (await adminApi.listReferralReviews()).data[0]!;
    const { user } = await renderPanel('/referrals', { backend });
    const table = await screen.findByTestId('reviews-table');
    await user.click((await within(table).findAllByText(first.referred.displayName))[0]!);
    await user.click(await screen.findByTestId('review-reject'));
    await user.type(await screen.findByTestId('review-reject-dialog-reason'), REASON);
    await user.click(screen.getByTestId('review-reject-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('review-status')).toHaveTextContent('Rejected'));
    expect(screen.getByTestId('review-decision')).toHaveTextContent(REASON);
    await signInAs('super_admin');
    const audit = await adminApi.listAuditLog({ limit: 10 });
    expect(audit.data).toContainEqual(
      expect.objectContaining({ action: 'referrals.reject', reason: REASON }),
    );
  });
});

describe('ambassadors (R8)', () => {
  it('a month over the limit needs two different admins', async () => {
    const backend = seeded();
    const first = await renderPanel('/ambassadors?view=pay', { as: 'finance', backend });
    const label = within(await screen.findByTestId('ambassador-month-detail')).getByRole('heading');
    const month = label.textContent!;
    expect(screen.getByTestId('ambassador-month-approvals')).toHaveTextContent(/0 of 2.*₦100,000/);
    const approve = async (user: typeof first.user) => {
      await user.click(await screen.findByTestId('ambassador-month-approve'));
      await user.type(await screen.findByTestId('ambassador-month-dialog-reason'), REASON);
      expect(screen.getByTestId('ambassador-month-dialog-confirm')).toBeDisabled();
      await user.type(screen.getByTestId('ambassador-month-dialog-typed'), month);
      await user.click(screen.getByTestId('ambassador-month-dialog-confirm'));
    };
    await approve(first.user);
    expect(await screen.findByTestId('ambassador-month-needs-other')).toBeInTheDocument();
    expect(screen.getByTestId('ambassador-month-status')).toHaveTextContent('Waiting for approval');
    first.unmount();

    const second = await renderPanel('/ambassadors?view=pay', { as: 'finance2', backend });
    await approve(second.user);
    await waitFor(() =>
      expect(screen.getByTestId('ambassador-month-status')).toHaveTextContent('Approved'),
    );
  });

  it('finds a person by name to add', async () => {
    const { user } = await renderPanel('/ambassadors', { as: 'finance', backend: seeded() });
    await user.click(await screen.findByTestId('ambassador-add'));
    await user.type(await screen.findByTestId('ambassador-search'), 'chidi');
    await user.click(await screen.findByTestId('ambassador-pick-usr_chidi'));
    expect(await screen.findByTestId('ambassador-campus')).toHaveDisplayValue(
      'University of Lagos',
    );
  });

  it('adds an ambassador from their account page and removes them again', async () => {
    const backend = seeded();
    const { user } = await renderPanel('/users/usr_chidi', { as: 'finance', backend });
    await user.click(await screen.findByTestId('user-ambassador'));
    await user.selectOptions(await screen.findByTestId('ambassador-campus'), 'cmp_unilag');
    await user.type(screen.getByTestId('ambassador-campus-dialog-reason'), REASON);
    await user.click(screen.getByTestId('ambassador-campus-dialog-confirm'));
    expect(await screen.findByTestId('ambassador-status-usr_chidi')).toHaveTextContent('Active');
    await waitFor(() => expect(screen.queryByTestId('ambassador-campus-dialog')).toBeNull());
    await user.click(screen.getByTestId('ambassador-remove-usr_chidi'));
    await user.type(await screen.findByTestId('ambassador-remove-dialog-reason'), REASON);
    await user.click(screen.getByTestId('ambassador-remove-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('ambassador-status-usr_chidi')).toHaveTextContent('Removed'),
    );
  });
});
