import { createApiClient } from '@nexa/api-contract';
import { MOCK_OTP_CODE } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel } from '@/test/render';

const REASON = 'Checked the vendor result against the payout account.';
const NOTE = 'Your proof of address is older than 3 months. Please add a newer one.';

async function typeReason(user: Awaited<ReturnType<typeof renderPanel>>['user'], testId: string) {
  await user.type(await screen.findByTestId(`${testId}-reason`), REASON);
}

/** Tunde tries 22200000007: the vendor can't decide, so a person reviews it. */
async function manualReviewCase() {
  const backend = freshBackend();
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'http://mock', fetch });
  const { challengeId } = await anon.requestOtp({ phone: '+2348066660000', channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  const tunde = createApiClient({
    baseUrl: 'http://mock',
    fetch,
    auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
  });
  await tunde.startTier1Verification({
    idType: 'bvn',
    number: '22200000007',
    dateOfBirth: '1990-01-01',
  });
  return { backend, tunde };
}

afterEach(() => vi.restoreAllMocks());

describe('identity checks (KYC)', () => {
  it.each([
    ['finance', true],
    ['super_admin', true],
    ['support', false],
    ['moderator', false],
  ] as const)('%s sees the section: %s', async (as, shown) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-kyc')).toBe(shown);
  });

  it('support cannot open the queue', async () => {
    await renderPanel('/kyc', { as: 'support' });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });

  it('finance approves a manual BVN check after revealing the number (audited, value never logged)', async () => {
    const { backend, tunde } = await manualReviewCase();
    const { user, router } = await renderPanel('/kyc', { as: 'finance', backend });
    const table = await screen.findByTestId('kyc-table');
    await user.click(await within(table).findByText('BVN/NIN manual check'));
    expect(await screen.findByTestId('kyc-detail')).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/kyc\/kyc_/);

    // Masked until revealed with a reason.
    expect(screen.getByTestId('kyc-number')).toHaveTextContent(/•+0007/);
    await user.click(screen.getByTestId('kyc-reveal'));
    await typeReason(user, 'kyc-reveal-dialog');
    await user.click(screen.getByTestId('kyc-reveal-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('kyc-number')).toHaveTextContent('22200000007'));
    const reveals = await adminApi.listAuditLog({ action: 'kyc.reveal' });
    expect(reveals.data[0]).toMatchObject({ reason: REASON });
    expect(JSON.stringify(reveals.data)).not.toContain('22200000007');

    await user.click(screen.getByTestId('kyc-approve'));
    await typeReason(user, 'kyc-approve-dialog');
    await user.click(screen.getByTestId('kyc-approve-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('kyc-status')).toHaveTextContent('Approved'));
    expect(screen.queryByTestId('kyc-approve')).toBeNull();
    expect(screen.getByTestId('kyc-decision')).toHaveTextContent(REASON);
    // The server moved the seller up a tier.
    expect((await tunde.getVerification()).tier).toBe(1);
  });

  it('a Tier 2 case: documents open through an audited link; reject needs a seller note', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { user } = await renderPanel('/kyc?kind=tier2', { as: 'super_admin' });
    const table = await screen.findByTestId('kyc-table');
    await user.click(await within(table).findByText('Adaeze Okafor'));
    const docs = await screen.findByTestId('kyc-documents');
    expect(within(docs).getByText('Government ID')).toBeInTheDocument();

    await user.click(screen.getByTestId('kyc-doc-government_id'));
    await typeReason(user, 'kyc-doc-government_id-dialog');
    await user.click(screen.getByTestId('kyc-doc-government_id-dialog-confirm'));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(String(open.mock.calls[0]![0])).toMatch(/signature=mock/);
    const opens = await adminApi.listAuditLog({ action: 'kyc.document_open' });
    expect(opens.data[0]).toMatchObject({ reason: REASON });

    await user.click(screen.getByTestId('kyc-reject'));
    await typeReason(user, 'kyc-reject-dialog');
    await user.click(screen.getByTestId('kyc-reject-dialog-confirm'));
    expect(await screen.findByTestId('kyc-reject-dialog-note-error')).toBeInTheDocument();
    await user.type(screen.getByTestId('kyc-reject-dialog-note'), NOTE);
    await user.click(screen.getByTestId('kyc-reject-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('kyc-status')).toHaveTextContent('Rejected'));
    expect(screen.getByTestId('kyc-decision')).toHaveTextContent(NOTE);
  });
});

describe('user detail: compliance', () => {
  it('shows the tier, history, accepted documents and consents from the server', async () => {
    await renderPanel('/users/usr_adaeze', { as: 'support' });
    const cards = await screen.findByTestId('user-compliance');
    expect(within(cards).getByTestId('user-tier')).toHaveTextContent('Tier 1');
    expect(within(cards).getByTestId('user-tier-history')).toHaveTextContent(/BVN\/NIN verified/);
    expect(within(cards).getByTestId('user-acceptances')).toHaveTextContent(/v1/);
    expect(within(cards).getByTestId('user-consents')).toHaveTextContent(/Off/);
    expect(within(cards).queryByTestId('user-deletes-at')).toBeNull();
  });
});
