import { createApiClient } from '@nexa/api-contract';
import { MOCK_OTP_CODE } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel } from '@/test/render';

const REASON = 'Checked the listing against the rules.';
const NOTE = 'Exam questions and answers can’t be sold on Nexa Hub.';

async function typeReason(user: Awaited<ReturnType<typeof renderPanel>>['user'], testId: string) {
  await user.type(await screen.findByTestId(`${testId}-reason`), REASON);
}

describe('sections (Part B)', () => {
  it.each([
    ['support', ['reports', 'lists', 'disputes'], ['moderation']],
    ['moderator', ['moderation', 'reports', 'lists', 'disputes'], []],
    ['finance', ['disputes'], ['moderation', 'reports', 'lists']],
  ] as const)('%s sees the sections the server allows', async (as, shown, hidden) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    for (const key of shown) expect(within(sidebar).getByTestId(`nav-${key}`)).toBeInTheDocument();
    for (const key of hidden) expect(within(sidebar).queryByTestId(`nav-${key}`)).toBeNull();
  });
});

describe('moderation queue', () => {
  it('a moderator rejects a held listing with a note for the seller', async () => {
    const { user, router } = await renderPanel('/moderation', { as: 'moderator' });
    const table = await screen.findByTestId('moderation-table');
    await user.click(await within(table).findByText(/WAEC 2026/));
    expect(await screen.findByTestId('moderation-item')).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/moderation\/mod_/);
    // The screening words are highlighted.
    expect(within(screen.getByTestId('moderation-text')).getAllByText(/leaked/i)[0]!.tagName).toBe(
      'MARK',
    );

    await user.click(screen.getByTestId('moderation-reject'));
    await typeReason(user, 'moderation-reject-dialog');
    await user.click(screen.getByTestId('moderation-reject-dialog-confirm'));
    // The seller's note is required too.
    expect(await screen.findByTestId('moderation-reject-dialog-note-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('moderation-reject-dialog-note'), NOTE);
    await user.click(screen.getByTestId('moderation-reject-dialog-confirm'));

    await waitFor(() =>
      expect(screen.getByTestId('moderation-item-status')).toHaveTextContent('Rejected'),
    );
    expect(screen.getByTestId('moderation-decision')).toHaveTextContent(NOTE);
    expect(screen.queryByTestId('moderation-reject')).toBeNull();
    const log = await adminApi.listAuditLog({ action: 'moderation.reject' });
    expect(log.data[0]).toMatchObject({ reason: REASON });
  });

  it('support cannot open the queue', async () => {
    await renderPanel('/moderation', { as: 'support' });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });
});

describe('reports', () => {
  it('support sends a reported listing to moderation; the moderator sees it', async () => {
    const backend = freshBackend();
    const listing = (await backend.products.allRecords()).find(
      (p) => p.storeSlug === 'adaezeprints' && p.state === 'live',
    )!;
    const fetch = backend.fetch({ delayMs: 0 });
    const anon = createApiClient({ baseUrl: 'http://mock', fetch });
    const { challengeId } = await anon.requestOtp({ phone: '+2348055550000', channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    const chidi = createApiClient({
      baseUrl: 'http://mock',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    const report = await chidi.createReport({
      productId: listing.id,
      reason: 'copied',
      detail: 'Copied. Call me on 0803 111 2222.',
    });

    const { user } = await renderPanel(`/reports/${report.id}`, { as: 'support', backend });
    expect(await screen.findByTestId('report-detail-text')).not.toHaveTextContent('0803');
    // Support can triage, not take action.
    expect(screen.queryByTestId('report-unpublish_product')).toBeNull();
    await user.click(screen.getByTestId('report-send_to_moderation'));
    await typeReason(user, 'report-send_to_moderation-dialog');
    await user.click(screen.getByTestId('report-send_to_moderation-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('report-status')).toHaveTextContent('In moderation'),
    );
  });
});

describe('lists', () => {
  it('shows the placeholder lists as needing the owner’s approval; support can only read', async () => {
    await renderPanel('/lists', { as: 'support' });
    const list = await screen.findByTestId('categories-list');
    expect(within(list).getByTestId('category-food-items')).toHaveTextContent(
      'Needs owner approval',
    );
    expect(screen.queryByTestId('category-add')).toBeNull();
    expect(screen.queryByTestId('category-food-items-toggle')).toBeNull();
  });

  it('a moderator adds a screening word', async () => {
    const { user } = await renderPanel('/lists?tab=keywords', { as: 'moderator' });
    await user.type(await screen.findByTestId('keyword-add-term'), 'past questions');
    await user.click(screen.getByTestId('keyword-add-submit'));
    await typeReason(user, 'keyword-add-dialog');
    await user.click(screen.getByTestId('keyword-add-dialog-confirm'));
    expect(
      await within(screen.getByTestId('keywords-list')).findByText('past questions'),
    ).toBeInTheDocument();
  });

  it('the admin who filed a claim can’t decide it', async () => {
    const { user } = await renderPanel('/lists?tab=claims', { as: 'super_admin' });
    await user.type(await screen.findByTestId('claim-file-name'), 'nexa');
    await user.type(screen.getByTestId('claim-file-user'), 'usr_tunde');
    await user.type(screen.getByTestId('claim-file-evidence'), 'Checked the ID and contract.');
    await user.click(screen.getByTestId('claim-file-submit'));
    await typeReason(user, 'claim-file-dialog');
    await user.click(screen.getByTestId('claim-file-dialog-confirm'));
    const list = await screen.findByTestId('claims-list');
    expect(within(list).getByText('Waiting')).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('disputes console', () => {
  it('support refunds an escalated case after typing the order id', async () => {
    const { user } = await renderPanel('/disputes', { as: 'support' });
    const table = await screen.findByTestId('disputes-table');
    await user.click(await within(table).findByText('ord_fx_c_review', { exact: false }));
    expect(await screen.findByTestId('dispute-detail')).toBeInTheDocument();

    await user.type(screen.getByTestId('dispute-note'), 'Asked the seller for a recording.');
    await user.click(screen.getByTestId('dispute-note-submit'));
    expect(await screen.findByTestId('dispute-internal-notes')).toHaveTextContent(
      'Asked the seller for a recording.',
    );

    await user.click(screen.getByTestId('dispute-refund'));
    await typeReason(user, 'dispute-refund-dialog');
    await user.type(
      screen.getByTestId('dispute-refund-dialog-note'),
      'The videos fail on two phones.',
    );
    expect(screen.getByTestId('dispute-refund-dialog-confirm')).toBeDisabled();
    await user.type(screen.getByTestId('dispute-refund-dialog-typed'), 'ord_fx_c_review');
    await user.click(screen.getByTestId('dispute-refund-dialog-confirm'));
    await waitFor(() => expect(screen.queryByTestId('dispute-refund')).toBeNull());
    expect(screen.getByTestId('dispute-decision-note')).toHaveTextContent(
      'The videos fail on two phones.',
    );
  });

  it('finance can read a case but not note or decide', async () => {
    await renderPanel('/disputes/dsp_fx_review', { as: 'finance' });
    expect(await screen.findByTestId('dispute-detail')).toBeInTheDocument();
    expect(screen.queryByTestId('dispute-refund')).toBeNull();
    expect(screen.queryByTestId('dispute-note-form')).toBeNull();
  });
});

describe('global search (Part B)', () => {
  it('opens a held product in the moderation queue', async () => {
    const { user, router } = await renderPanel('/', { as: 'moderator' });
    await user.type(await screen.findByTestId('global-search'), 'WAEC 2026');
    await user.click(await screen.findByTestId(/^global-search-product-/));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/moderation\/mod_/));
  });
});
