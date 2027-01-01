import '@nexa/mocks/late-december';

import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'Checked the order and the account history.';

function r11Backend() {
  const backend = createMockBackend({ flagOn: () => true, reviewAggregateDelayMs: 0 });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

describe('review moderation (R11)', () => {
  it('a moderator hides a reported review with a reason; it leaves the queue', async () => {
    const backend = r11Backend();
    const { user } = await renderPanel('/reviews', { as: 'moderator', backend });
    const { data } = await adminApi.listReviews({ status: 'open' });
    const row = data.find((r) => r.reports.length)!;
    await user.click(await screen.findByTestId(`review-${row.id}-hide`));
    await user.type(await screen.findByTestId('review-dialog-reason'), REASON);
    await user.click(screen.getByTestId('review-dialog-confirm'));
    await waitFor(() => expect(screen.queryByTestId(`review-${row.id}-status`)).toBeNull());
    const hidden = await adminApi.listReviews({ status: 'hidden' });
    expect(hidden.data.map((r) => r.id)).toContain(row.id);
  });

  it('a bombing alert can be hidden in one go', async () => {
    const backend = r11Backend();
    await backend.reviews.simulateBombing();
    const { user } = await renderPanel('/reviews', { as: 'moderator', backend });
    await user.click(await screen.findByTestId(/^review-alert-.*-hide-all$/));
    await user.type(await screen.findByTestId('review-alert-dialog-reason'), REASON);
    await user.click(screen.getByTestId('review-alert-dialog-confirm'));
    await waitFor(() => expect(screen.queryByText('Possible review bombing')).toBeNull());
  });

  it('support sees the queue without actions; finance has no Reviews section', async () => {
    const backend = r11Backend();
    const view = await renderPanel('/reviews', { as: 'support', backend });
    expect((await screen.findAllByTestId(/^review-.*-status$/)).length).toBeGreaterThan(0);
    expect(screen.queryByTestId(/^review-.*-hide$/)).toBeNull();
    view.unmount();
    await renderPanel('/reviews', { as: 'finance', backend });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });
});

describe('Verified approvals (R11)', () => {
  it('approving awards the badge; a moderator can’t change the criteria', async () => {
    const backend = r11Backend();
    const { user } = await renderPanel('/badges', { as: 'moderator', backend });
    await user.click(await screen.findByTestId(/^badge-.*-approve$/));
    await user.type(await screen.findByTestId('badge-dialog-reason'), REASON);
    await user.click(screen.getByTestId('badge-dialog-confirm'));
    expect(await screen.findByText('Nobody waiting')).toBeInTheDocument();
    expect(await backend.reviews.heldBadges('beatsbytobi')).toContain('verified');
    expect(screen.getByTestId('criteria-verifiedMinSales')).toBeDisabled();
    expect(screen.queryByTestId('criteria-save')).toBeNull();
  });

  it('a super-admin changes a criterion with a reason', async () => {
    const backend = r11Backend();
    const { user } = await renderPanel('/badges', { as: 'super_admin', backend });
    const field = await screen.findByTestId('criteria-verifiedMinSales');
    await user.clear(field);
    await user.type(field, '30');
    await user.click(screen.getByTestId('criteria-save'));
    await user.type(await screen.findByTestId('criteria-dialog-reason'), REASON);
    await user.click(screen.getByTestId('criteria-dialog-confirm'));
    await waitFor(async () =>
      expect((await adminApi.getBadgeCriteria()).verifiedMinSales).toBe(30),
    );
  });
});
